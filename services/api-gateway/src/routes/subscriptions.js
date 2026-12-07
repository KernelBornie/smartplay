const express = require('express');
const jwt = require('jsonwebtoken');
const Stripe = require('stripe');
const { AppError, logger, isDBConnected } = require('@smartplay/shared');
const User = require('../../../../database/models/User');
const Plan = require('../../../../database/models/Plan');
const ActivityLog = require('../../../../database/models/ActivityLog');
const SubscriptionTransaction = require('../../../../database/models/SubscriptionTransaction');
const mockStore = require('../../../../database/mockStore');

const router = express.Router();

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

function getStripeClient() {
  const secret = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secret) return null;
  return new Stripe(secret);
}

function isStripeConfigured() {
  return Boolean((process.env.STRIPE_SECRET_KEY || '').trim());
}

function isWebhookConfigured() {
  return Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim());
}

function verifyRequestToken(req) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) throw AppError.unauthorized('Login required');
  try {
    return jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
  } catch {
    throw AppError.unauthorized('Invalid or expired session. Please log in again.');
  }
}

function authMiddleware(req, res, next) {
  try {
    req.user = verifyRequestToken(req);
    next();
  } catch (err) {
    next(err);
  }
}

function adminAuth(req, res, next) {
  try {
    const decoded = verifyRequestToken(req);
    if (decoded.role !== 'admin') throw AppError.forbidden('Admin only');
    req.user = decoded;
    next();
  } catch (err) {
    next(err);
  }
}

function resolveSafeOrigin(req) {
  const candidates = [];
  if (typeof req.headers.origin === 'string' && req.headers.origin) {
    candidates.push(req.headers.origin);
  }
  const forwardedHost = req.get('x-forwarded-host');
  const forwardedProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  const host = (forwardedHost || req.get('host') || '').split(',')[0].trim();
  if (host) {
    const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';
    candidates.push(`${proto}://${host}`);
  }
  for (const raw of candidates) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {}
  }
  return 'http://127.0.0.1:3000';
}

async function ensureDbPlansSeeded() {
  if (!isDBConnected()) return mockStore.plans;
  let plans = await Plan.find().sort({ price: 1 }).lean();
  if (plans.length === 0) {
    for (const p of mockStore.plans) {
      await Plan.create({
        name: p.name,
        displayName: p.displayName,
        description: p.description,
        price: p.price,
        annualPrice: p.annualPrice,
        features: p.features
      }).catch(() => {});
    }
    plans = await Plan.find().sort({ price: 1 }).lean();
  }
  return plans;
}

function resolveConfiguredStripePriceId(planName, billingCycle) {
  if (planName === 'premium') {
    return billingCycle === 'annual'
      ? (process.env.STRIPE_PREMIUM_ANNUAL_PRICE_ID || '').trim()
      : (process.env.STRIPE_PREMIUM_MONTHLY_PRICE_ID || '').trim();
  }
  if (planName === 'pro_artist') {
    return billingCycle === 'annual'
      ? (process.env.STRIPE_PRO_ANNUAL_PRICE_ID || '').trim()
      : (process.env.STRIPE_PRO_MONTHLY_PRICE_ID || '').trim();
  }
  return '';
}

async function recordSubActivity({ action, targetId, targetTitle, actor, details }) {
  try {
    if (!isDBConnected()) {
      return mockStore.recordActivityLog({
        action,
        category: 'billing',
        targetType: 'subscription',
        targetId,
        targetTitle,
        actor,
        details
      });
    }
    return await ActivityLog.create({
      action,
      category: 'billing',
      targetType: 'subscription',
      targetId: String(targetId || ''),
      targetTitle: String(targetTitle || ''),
      actorId: String(actor?.id || actor?._id || ''),
      actorEmail: actor?.email || '',
      actorName: actor?.username || (actor?.email ? actor.email.split('@')[0] : 'Subscriber'),
      details
    });
  } catch (err) {
    logger.warn('Failed to write subscription activity log', { error: err.message });
    return null;
  }
}

async function activateSubscriptionFromPayment({
  userId,
  planId,
  planName,
  billingCycle = 'monthly',
  stripeCustomerId = '',
  stripeSubscriptionId = '',
  stripeSessionId = '',
  stripeInvoiceId = '',
  amountPaid = 0,
  currency = 'zmw',
  periodEnd = null,
  status = 'active'
}) {
  const cycle = billingCycle === 'annual' ? 'annual' : 'monthly';
  const durationMs = cycle === 'annual'
    ? 365 * 24 * 60 * 60 * 1000
    : 30 * 24 * 60 * 60 * 1000;
  const expiresAt = periodEnd ? new Date(periodEnd) : new Date(Date.now() + durationMs);

  if (!isDBConnected()) {
    const user = mockStore.users.find(
      (u) => u._id === userId || (stripeCustomerId && u.stripeCustomerId === stripeCustomerId)
    );
    if (!user) return { user: null, transaction: null };

    const plan =
      mockStore.plans.find((p) => p._id === planId) ||
      mockStore.plans.find((p) => p.name === planName) ||
      mockStore.plans.find((p) => p.name === 'premium') ||
      mockStore.plans[0];

    user.plan = plan._id;
    user.planExpiresAt = expiresAt;
    if (stripeCustomerId) user.stripeCustomerId = stripeCustomerId;
    if (stripeSubscriptionId) user.stripeSubscriptionId = stripeSubscriptionId;
    user.subscriptionStatus = status;
    user.billingCycle = cycle;
    user.cancelAtPeriodEnd = false;
    mockStore.saveStore();

    const expectedAmount = cycle === 'annual'
      ? Number(plan.annualPrice || (plan.price * 12 * 0.8).toFixed(2))
      : Number(plan.price || 0);
    const amount = Number(amountPaid > 0 ? amountPaid : expectedAmount);

    let transaction = null;
    if (amount > 0) {
      transaction = mockStore.recordSubscriptionTransaction({
        user: user._id,
        userEmail: user.email,
        username: user.username,
        plan: plan._id,
        planName: plan.name,
        billingCycle: cycle,
        amount,
        currency,
        status: 'paid',
        stripeSessionId,
        stripeInvoiceId,
        stripeSubscriptionId
      });
    }

    await recordSubActivity({
      action: stripeInvoiceId ? 'subscription_renewed' : 'subscription_activated',
      targetId: user._id,
      targetTitle: `${plan.displayName || plan.name} (${cycle})`,
      actor: user,
      details: `${user.username || user.email} paid ZMW ${amount.toFixed(2)} for ${plan.displayName || plan.name} (${cycle})`
    });

    return { user: mockStore.sanitizeUser(user, true), transaction };
  }

  let user = userId ? await User.findById(userId) : null;
  if (!user && stripeCustomerId) {
    user = await User.findOne({ stripeCustomerId });
  }
  if (!user) return { user: null, transaction: null };

  const plans = await ensureDbPlansSeeded();
  const plan =
    plans.find((p) => String(p._id) === String(planId)) ||
    plans.find((p) => p.name === planName) ||
    plans.find((p) => p.name === 'premium') ||
    plans[0];

  user.plan = plan._id;
  user.planExpiresAt = expiresAt;
  if (stripeCustomerId) user.stripeCustomerId = stripeCustomerId;
  if (stripeSubscriptionId) user.stripeSubscriptionId = stripeSubscriptionId;
  user.subscriptionStatus = status;
  user.billingCycle = cycle;
  user.cancelAtPeriodEnd = false;
  await user.save();

  const expectedAmount = cycle === 'annual'
    ? Number(plan.annualPrice || (plan.price * 12 * 0.8).toFixed(2))
    : Number(plan.price || 0);
  const amount = Number(amountPaid > 0 ? amountPaid : expectedAmount);

  let transaction = null;
  if (amount > 0) {
    if (stripeSessionId) {
      transaction = await SubscriptionTransaction.findOne({ stripeSessionId });
    }
    if (!transaction && stripeInvoiceId) {
      transaction = await SubscriptionTransaction.findOne({ stripeInvoiceId });
    }
    if (!transaction) {
      transaction = await SubscriptionTransaction.create({
        user: user._id,
        userEmail: user.email,
        username: user.username,
        plan: plan._id,
        planName: plan.name,
        billingCycle: cycle,
        amount,
        currency,
        status: 'paid',
        stripeSessionId,
        stripeInvoiceId,
        stripeSubscriptionId
      });
    }
  }

  await recordSubActivity({
    action: stripeInvoiceId ? 'subscription_renewed' : 'subscription_activated',
    targetId: user._id,
    targetTitle: `${plan.displayName || plan.name} (${cycle})`,
    actor: user,
    details: `${user.username || user.email} paid ZMW ${amount.toFixed(2)} for ${plan.displayName || plan.name} (${cycle})`
  });

  const populated = await User.findById(user._id).select('-password').populate('plan');
  return { user: populated, transaction };
}

// ─── Public Subscription Config & Plans ───
router.get('/config', async (req, res, next) => {
  try {
    const plans = await ensureDbPlansSeeded();
    res.json({
      success: true,
      data: {
        stripeConfigured: isStripeConfigured(),
        webhookConfigured: isWebhookConfigured(),
        currency: 'zmw',
        plans
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// ─── Create Stripe Checkout Session ───
router.post('/checkout', authMiddleware, async (req, res, next) => {
  try {
    const rawPlanId = req.body?.planId;
    const rawPlanName = req.body?.planName;
    const billingCycle = req.body?.billingCycle === 'annual' ? 'annual' : 'monthly';

    if ((rawPlanId !== undefined && typeof rawPlanId !== 'string') ||
        (rawPlanName !== undefined && typeof rawPlanName !== 'string')) {
      throw AppError.badRequest('Invalid plan selection');
    }

    const plans = await ensureDbPlansSeeded();
    const plan =
      (rawPlanId && plans.find((p) => String(p._id) === rawPlanId.trim())) ||
      (rawPlanName && plans.find((p) => p.name === rawPlanName.trim())) ||
      null;

    if (!plan) throw AppError.notFound('Subscription plan not found');
    if (Number(plan.price || 0) <= 0) {
      throw AppError.badRequest('Free plan does not require payment checkout.');
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        error: {
          code: 'STRIPE_NOT_CONFIGURED',
          message: 'Live billing is not configured yet. Add STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in your server environment secrets to accept subscription payments.'
        },
        requestId: req.requestId
      });
    }

    let user = !isDBConnected()
      ? mockStore.users.find((u) => u._id === req.user.id)
      : await User.findById(req.user.id).select('-password');
    if (!user) throw AppError.notFound('User not found');

    let customerId = user.stripeCustomerId || '';
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.username,
        metadata: { userId: String(user._id) }
      });
      customerId = customer.id;
      user.stripeCustomerId = customerId;
      if (!isDBConnected()) {
        mockStore.saveStore();
      } else {
        await user.save();
      }
    }

    const origin = resolveSafeOrigin(req);
    const configuredPriceId =
      resolveConfiguredStripePriceId(plan.name, billingCycle) ||
      (billingCycle === 'annual' ? plan.stripeAnnualPriceId : plan.stripeMonthlyPriceId);

    const amountZmw = billingCycle === 'annual'
      ? Number(plan.annualPrice || (plan.price * 12 * 0.8).toFixed(2))
      : Number(plan.price);

    const lineItem = configuredPriceId
      ? { price: configuredPriceId, quantity: 1 }
      : {
          price_data: {
            currency: 'zmw',
            unit_amount: Math.round(amountZmw * 100),
            recurring: { interval: billingCycle === 'annual' ? 'year' : 'month' },
            product_data: {
              name: `SmartPlay ${plan.displayName || plan.name}`,
              description: plan.description || 'SmartPlay music streaming subscription'
            }
          },
          quantity: 1
        };

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: String(user._id),
      line_items: [lineItem],
      allow_promotion_codes: true,
      success_url: `${origin}/pricing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?checkout=canceled`,
      metadata: {
        userId: String(user._id),
        planId: String(plan._id),
        planName: plan.name,
        billingCycle
      },
      subscription_data: {
        metadata: {
          userId: String(user._id),
          planId: String(plan._id),
          planName: plan.name,
          billingCycle
        }
      }
    });

    res.json({
      success: true,
      data: {
        sessionId: session.id,
        url: session.url
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// ─── Verify Completed Stripe Checkout Session ───
router.get('/verify-session', authMiddleware, async (req, res, next) => {
  try {
    const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';
    if (!sessionId || !/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
      throw AppError.badRequest('Invalid Stripe session ID');
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        error: { code: 'STRIPE_NOT_CONFIGURED', message: 'Stripe billing is not configured.' },
        requestId: req.requestId
      });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['subscription']
    });

    const ownerUserId = session.metadata?.userId || session.client_reference_id;
    if (String(ownerUserId) !== String(req.user.id)) {
      throw AppError.forbidden('You are not authorized to verify this payment session');
    }

    if (session.payment_status !== 'paid' && session.status !== 'complete') {
      return res.status(402).json({
        success: false,
        error: { message: 'Checkout payment has not completed yet.' },
        requestId: req.requestId
      });
    }

    const subObj = typeof session.subscription === 'object' ? session.subscription : null;
    const subId = subObj ? subObj.id : (typeof session.subscription === 'string' ? session.subscription : '');
    const periodEnd = subObj?.current_period_end
      ? new Date(subObj.current_period_end * 1000)
      : null;

    const { user, transaction } = await activateSubscriptionFromPayment({
      userId: String(req.user.id),
      planId: session.metadata?.planId,
      planName: session.metadata?.planName || 'premium',
      billingCycle: session.metadata?.billingCycle || 'monthly',
      stripeCustomerId: typeof session.customer === 'string' ? session.customer : session.customer?.id || '',
      stripeSubscriptionId: subId,
      stripeSessionId: session.id,
      stripeInvoiceId: typeof session.invoice === 'string' ? session.invoice : '',
      amountPaid: Number(session.amount_total || 0) / 100,
      currency: session.currency || 'zmw',
      periodEnd,
      status: subObj?.status === 'trialing' ? 'trialing' : 'active'
    });

    res.json({
      success: true,
      data: {
        user,
        transaction
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// ─── Stripe Customer Billing Portal ───
router.post('/portal', authMiddleware, async (req, res, next) => {
  try {
    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        error: { code: 'STRIPE_NOT_CONFIGURED', message: 'Stripe billing portal is unavailable until Stripe is configured.' },
        requestId: req.requestId
      });
    }

    const user = !isDBConnected()
      ? mockStore.users.find((u) => u._id === req.user.id)
      : await User.findById(req.user.id);
    if (!user) throw AppError.notFound('User not found');
    if (!user.stripeCustomerId) {
      throw AppError.badRequest('No billing customer record found yet. Subscribe to a plan first.');
    }

    const origin = resolveSafeOrigin(req);
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${origin}/pricing`
    });

    res.json({
      success: true,
      data: { url: portalSession.url },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// ─── Cancel Subscription at Period End ───
router.post('/cancel', authMiddleware, async (req, res, next) => {
  try {
    const stripe = getStripeClient();
    const user = !isDBConnected()
      ? mockStore.users.find((u) => u._id === req.user.id)
      : await User.findById(req.user.id);
    if (!user) throw AppError.notFound('User not found');

    if (user.stripeSubscriptionId && stripe) {
      await stripe.subscriptions.update(user.stripeSubscriptionId, {
        cancel_at_period_end: true
      });
    }

    user.cancelAtPeriodEnd = true;
    if (!user.stripeSubscriptionId) {
      const plans = await ensureDbPlansSeeded();
      const freePlan = plans.find((p) => p.name === 'free');
      if (freePlan) user.plan = freePlan._id;
      user.subscriptionStatus = 'canceled';
      user.planExpiresAt = null;
    }

    if (!isDBConnected()) {
      mockStore.saveStore();
      await recordSubActivity({
        action: 'subscription_canceled',
        targetId: user._id,
        targetTitle: 'Subscription cancellation requested',
        actor: user,
        details: `${user.username || user.email} scheduled subscription cancellation at period end`
      });
      return res.json({ success: true, data: mockStore.sanitizeUser(user, true), requestId: req.requestId });
    }

    await user.save();
    await recordSubActivity({
      action: 'subscription_canceled',
      targetId: user._id,
      targetTitle: 'Subscription cancellation requested',
      actor: user,
      details: `${user.username || user.email} scheduled subscription cancellation at period end`
    });
    const populated = await User.findById(user._id).select('-password').populate('plan');
    res.json({ success: true, data: populated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// ─── Resume Subscription Before Period End ───
router.post('/resume', authMiddleware, async (req, res, next) => {
  try {
    const stripe = getStripeClient();
    const user = !isDBConnected()
      ? mockStore.users.find((u) => u._id === req.user.id)
      : await User.findById(req.user.id);
    if (!user) throw AppError.notFound('User not found');
    if (!user.stripeSubscriptionId) {
      throw AppError.badRequest('No active Stripe subscription to resume.');
    }
    if (!stripe) {
      throw new AppError('Stripe billing is not configured', 503);
    }

    await stripe.subscriptions.update(user.stripeSubscriptionId, {
      cancel_at_period_end: false
    });

    user.cancelAtPeriodEnd = false;
    user.subscriptionStatus = 'active';

    if (!isDBConnected()) {
      mockStore.saveStore();
      return res.json({ success: true, data: mockStore.sanitizeUser(user, true), requestId: req.requestId });
    }

    await user.save();
    const populated = await User.findById(user._id).select('-password').populate('plan');
    res.json({ success: true, data: populated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// ─── Current User Subscription History ───
router.get('/history', authMiddleware, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const list = mockStore.subscriptionTransactions.filter(
        (t) => String(t.user) === String(req.user.id)
      );
      return res.json({ success: true, data: list, requestId: req.requestId });
    }
    const list = await SubscriptionTransaction.find({ user: req.user.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, data: list, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// ─── Admin Subscription Revenue Summary ───
router.get('/admin/summary', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const plansById = new Map(mockStore.plans.map((p) => [String(p._id), p]));
      const activePaidUsers = mockStore.users.filter((u) => {
        const plan = plansById.get(String(u.plan));
        return plan && Number(plan.price) > 0 && u.subscriptionStatus !== 'canceled';
      });
      const mrr = activePaidUsers.reduce((sum, u) => {
        const plan = plansById.get(String(u.plan));
        if (!plan) return sum;
        if (u.billingCycle === 'annual') {
          return sum + Number(plan.annualPrice || plan.price * 12 * 0.8) / 12;
        }
        return sum + Number(plan.price || 0);
      }, 0);
      const totalSubscriptionRevenue = mockStore.subscriptionTransactions
        .filter((t) => t.status === 'paid')
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

      return res.json({
        success: true,
        data: {
          stripeConfigured: isStripeConfigured(),
          webhookConfigured: isWebhookConfigured(),
          totalSubscriptionRevenue: Number(totalSubscriptionRevenue.toFixed(2)),
          mrr: Number(mrr.toFixed(2)),
          activeSubscribers: activePaidUsers.length,
          pastDueCount: mockStore.users.filter((u) => u.subscriptionStatus === 'past_due').length,
          cancelingCount: mockStore.users.filter((u) => u.cancelAtPeriodEnd).length,
          recentTransactions: mockStore.subscriptionTransactions.slice(0, 50)
        },
        requestId: req.requestId
      });
    }

    const paidPlans = await Plan.find({ price: { $gt: 0 } }).lean();
    const paidPlanIds = paidPlans.map((p) => p._id);
    const plansById = new Map(paidPlans.map((p) => [String(p._id), p]));

    const [activeUsers, pastDueCount, cancelingCount, txList, revenueAgg] = await Promise.all([
      User.find({ plan: { $in: paidPlanIds }, subscriptionStatus: { $ne: 'canceled' } })
        .select('plan billingCycle')
        .lean(),
      User.countDocuments({ subscriptionStatus: 'past_due' }),
      User.countDocuments({ cancelAtPeriodEnd: true }),
      SubscriptionTransaction.find().sort({ createdAt: -1 }).limit(50).lean(),
      SubscriptionTransaction.aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ])
    ]);

    const mrr = activeUsers.reduce((sum, u) => {
      const plan = plansById.get(String(u.plan));
      if (!plan) return sum;
      if (u.billingCycle === 'annual') {
        return sum + Number(plan.annualPrice || plan.price * 12 * 0.8) / 12;
      }
      return sum + Number(plan.price || 0);
    }, 0);

    res.json({
      success: true,
      data: {
        stripeConfigured: isStripeConfigured(),
        webhookConfigured: isWebhookConfigured(),
        totalSubscriptionRevenue: Number((revenueAgg[0]?.total || 0).toFixed(2)),
        mrr: Number(mrr.toFixed(2)),
        activeSubscribers: activeUsers.length,
        pastDueCount,
        cancelingCount,
        recentTransactions: txList
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// ─── Verified Stripe Webhook Handler (expects raw Buffer body) ───
async function handleStripeWebhook(req, res) {
  const stripe = getStripeClient();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!stripe || !webhookSecret) {
    return res.status(503).json({ success: false, message: 'Stripe webhook is not configured' });
  }

  const sig = req.headers['stripe-signature'];
  if (!sig) {
    return res.status(400).json({ success: false, message: 'Missing stripe-signature header' });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    logger.warn('Stripe webhook signature verification failed', { error: err.message });
    return res.status(400).json({ success: false, message: `Webhook Error: ${err.message}` });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        if (session.mode === 'subscription' && (session.payment_status === 'paid' || session.status === 'complete')) {
          await activateSubscriptionFromPayment({
            userId: session.metadata?.userId || session.client_reference_id,
            planId: session.metadata?.planId,
            planName: session.metadata?.planName || 'premium',
            billingCycle: session.metadata?.billingCycle || 'monthly',
            stripeCustomerId: typeof session.customer === 'string' ? session.customer : '',
            stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : '',
            stripeSessionId: session.id,
            stripeInvoiceId: typeof session.invoice === 'string' ? session.invoice : '',
            amountPaid: Number(session.amount_total || 0) / 100,
            currency: session.currency || 'zmw',
            status: 'active'
          });
        }
        break;
      }
      case 'invoice.paid':
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object;
        const subId = typeof invoice.subscription === 'string' ? invoice.subscription : '';
        const customerId = typeof invoice.customer === 'string' ? invoice.customer : '';
        let meta = invoice.subscription_details?.metadata || invoice.metadata || {};
        let periodEnd = null;
        if (subId) {
          try {
            const sub = await stripe.subscriptions.retrieve(subId);
            meta = { ...meta, ...(sub.metadata || {}) };
            if (sub.current_period_end) periodEnd = new Date(sub.current_period_end * 1000);
          } catch {}
        }
        await activateSubscriptionFromPayment({
          userId: meta.userId || '',
          planId: meta.planId || '',
          planName: meta.planName || 'premium',
          billingCycle: meta.billingCycle || 'monthly',
          stripeCustomerId: customerId,
          stripeSubscriptionId: subId,
          stripeInvoiceId: invoice.id,
          amountPaid: Number(invoice.amount_paid || 0) / 100,
          currency: invoice.currency || 'zmw',
          periodEnd,
          status: 'active'
        });
        break;
      }
      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        const customerId = typeof invoice.customer === 'string' ? invoice.customer : '';
        if (customerId) {
          if (!isDBConnected()) {
            const u = mockStore.users.find((usr) => usr.stripeCustomerId === customerId);
            if (u) {
              u.subscriptionStatus = 'past_due';
              mockStore.saveStore();
            }
          } else {
            await User.findOneAndUpdate({ stripeCustomerId: customerId }, { subscriptionStatus: 'past_due' });
          }
        }
        break;
      }
      case 'customer.subscription.updated': {
        const sub = event.data.object;
        const customerId = typeof sub.customer === 'string' ? sub.customer : '';
        const update = {
          subscriptionStatus: sub.status === 'trialing' ? 'trialing' : sub.status === 'past_due' ? 'past_due' : sub.status === 'canceled' ? 'canceled' : 'active',
          cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
          ...(sub.current_period_end ? { planExpiresAt: new Date(sub.current_period_end * 1000) } : {})
        };
        if (!isDBConnected()) {
          const u = mockStore.users.find((usr) => usr.stripeSubscriptionId === sub.id || (customerId && usr.stripeCustomerId === customerId));
          if (u) {
            Object.assign(u, update);
            mockStore.saveStore();
          }
        } else {
          await User.findOneAndUpdate(
            { $or: [{ stripeSubscriptionId: sub.id }, ...(customerId ? [{ stripeCustomerId: customerId }] : [])] },
            update
          );
        }
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        const customerId = typeof sub.customer === 'string' ? sub.customer : '';
        const plans = await ensureDbPlansSeeded();
        const freePlan = plans.find((p) => p.name === 'free');
        if (!isDBConnected()) {
          const u = mockStore.users.find((usr) => usr.stripeSubscriptionId === sub.id || (customerId && usr.stripeCustomerId === customerId));
          if (u) {
            if (freePlan) u.plan = freePlan._id;
            u.subscriptionStatus = 'canceled';
            u.cancelAtPeriodEnd = false;
            u.planExpiresAt = null;
            u.stripeSubscriptionId = '';
            mockStore.saveStore();
          }
        } else {
          await User.findOneAndUpdate(
            { $or: [{ stripeSubscriptionId: sub.id }, ...(customerId ? [{ stripeCustomerId: customerId }] : [])] },
            {
              ...(freePlan ? { plan: freePlan._id } : {}),
              subscriptionStatus: 'canceled',
              cancelAtPeriodEnd: false,
              planExpiresAt: null,
              stripeSubscriptionId: ''
            }
          );
        }
        break;
      }
      default:
        break;
    }
    res.json({ received: true });
  } catch (err) {
    logger.error('Stripe webhook processing error', { error: err.message, type: event.type });
    res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
}

router.handleStripeWebhook = handleStripeWebhook;
module.exports = router;
