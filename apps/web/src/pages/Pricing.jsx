import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

const PLAN_HIGHLIGHTS = {
  free: [
    '128kbps standard audio streaming',
    'Up to 5 artist track uploads',
    'Custom playlists & local device playback',
    'Ad-supported catalog listening'
  ],
  premium: [
    '320kbps HD studio audio quality',
    '100% ad-free listening across catalog',
    'Unlimited offline song downloads & lock-screen controls',
    'Up to 100 track uploads'
  ],
  pro_artist: [
    'Everything in Premium Listener included',
    'Up to 1,000 track uploads & priority review',
    'Full creator revenue & stream analytics',
    'Earn ZMW payouts per stream & download'
  ]
};

function formatZMW(value) {
  return `ZMW ${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function Pricing() {
  const { user, updateSessionUser } = useAuth();
  const isOnline = useOnlineStatus();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [plans, setPlans] = useState([]);
  const [stripeConfigured, setStripeConfigured] = useState(true);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [profile, setProfile] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyPlanId, setBusyPlanId] = useState(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadSubscriptionData = useCallback(async () => {
    setLoading(true);
    try {
      const cfgRes = await api.get('/api/subscriptions/config');
      const cfg = cfgRes.data?.data || {};
      setPlans(Array.isArray(cfg.plans) ? cfg.plans : []);
      setStripeConfigured(Boolean(cfg.stripeConfigured));
    } catch {
      try {
        const fallbackPlans = await api.get('/auth/plans');
        setPlans(fallbackPlans.data?.data || []);
        setStripeConfigured(false);
      } catch {
        setPlans([]);
      }
    }

    if (user) {
      try {
        const [profRes, histRes] = await Promise.all([
          api.get('/auth/profile'),
          api.get('/api/subscriptions/history').catch(() => ({ data: { data: [] } }))
        ]);
        if (profRes.data?.data) setProfile(profRes.data.data);
        setHistory(Array.isArray(histRes.data?.data) ? histRes.data.data : []);
      } catch {}
    } else {
      setProfile(null);
      setHistory([]);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadSubscriptionData();
  }, [loadSubscriptionData]);

  const verifyCheckoutSession = useCallback(async (sessionId) => {
    if (!sessionId || !user) return;
    setError('');
    try {
      const res = await api.get(`/api/subscriptions/verify-session?session_id=${encodeURIComponent(sessionId)}`);
      const verifiedUser = res.data?.data?.user;
      if (verifiedUser) {
        setProfile(verifiedUser);
        updateSessionUser(verifiedUser);
      }
      setCheckoutPending(null);
      setNotice('Payment verified! Your SmartPlay subscription is now active.');
      await loadSubscriptionData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not verify payment session yet.');
    }
  }, [user, updateSessionUser, loadSubscriptionData]);

  useEffect(() => {
    const status = searchParams.get('checkout');
    const sessionId = searchParams.get('session_id');
    if (status === 'canceled') {
      setNotice('Checkout was canceled. No charges were made.');
      navigate('/pricing', { replace: true });
    } else if (status === 'success' && sessionId && user) {
      verifyCheckoutSession(sessionId).finally(() => {
        navigate('/pricing', { replace: true });
      });
    }
  }, [searchParams, user, verifyCheckoutSession, navigate]);

  const handleSubscribe = async (plan) => {
    if (!user) {
      navigate('/login');
      return;
    }
    setError('');
    setNotice('');
    setBusyPlanId(plan._id);

    try {
      if (Number(plan.price || 0) === 0) {
        if (profile?.stripeSubscriptionId) {
          const res = await api.post('/api/subscriptions/cancel');
          if (res.data?.data) {
            setProfile(res.data.data);
            updateSessionUser(res.data.data);
          }
          setNotice('Your paid plan will downgrade to Free at the end of your current billing period.');
        } else {
          const res = await api.post('/auth/subscribe', { planId: plan._id });
          if (res.data?.data) {
            setProfile(res.data.data);
            updateSessionUser(res.data.data);
          }
          setNotice('Switched to Free plan.');
        }
        await loadSubscriptionData();
        return;
      }

      const res = await api.post('/api/subscriptions/checkout', {
        planId: plan._id,
        billingCycle
      });
      const { url, sessionId } = res.data?.data || {};
      if (!url) throw new Error('Failed to create checkout URL');

      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (isInIframe) {
        setCheckoutPending({ url, sessionId, planName: plan.displayName || plan.name });
      } else {
        window.location.assign(url);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Could not start checkout');
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleOpenPortal = async () => {
    setPortalBusy(true);
    setError('');
    try {
      const res = await api.post('/api/subscriptions/portal');
      const url = res.data?.data?.url;
      if (!url) throw new Error('Billing portal unavailable');
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (isInIframe) {
        setCheckoutPending({ url, sessionId: '', planName: 'Stripe Billing Portal', isPortal: true });
      } else {
        window.location.assign(url);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not open Stripe billing portal');
    } finally {
      setPortalBusy(false);
    }
  };

  const handleCancelOrResume = async () => {
    setPortalBusy(true);
    setError('');
    setNotice('');
    try {
      const endpoint = profile?.cancelAtPeriodEnd
        ? '/api/subscriptions/resume'
        : '/api/subscriptions/cancel';
      const res = await api.post(endpoint);
      if (res.data?.data) {
        setProfile(res.data.data);
        updateSessionUser(res.data.data);
      }
      setNotice(
        profile?.cancelAtPeriodEnd
          ? 'Subscription auto-renewal resumed!'
          : 'Subscription set to cancel at the end of your current billing period.'
      );
      await loadSubscriptionData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update subscription status');
    } finally {
      setPortalBusy(false);
    }
  };

  const currentPlanName = profile?.plan?.name || 'free';
  const currentPlanLabel = profile?.plan?.displayName || currentPlanName;

  return (
    <div style={{ maxWidth: '1060px', margin: '0 auto', color: '#fff' }}>
      <div style={{ textAlign: 'center', marginBottom: '28px' }}>
        <h1 style={{ fontSize: '34px', margin: '0 0 8px' }}>SmartPlay Plans & Subscriptions</h1>
        <p style={{ color: '#aaa', fontSize: '15px', margin: '0 auto', maxWidth: '620px' }}>
          Unlock ad-free 320kbps HD audio, unlimited offline downloads, and creator monetization tools.
        </p>

        {/* Billing Cycle Switcher */}
        <div style={{ display: 'inline-flex', gap: '8px', marginTop: '20px', background: '#141414', padding: '6px', borderRadius: '14px', border: '1px solid #292929' }}>
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            style={{
              padding: '8px 18px',
              borderRadius: '10px',
              border: 'none',
              background: billingCycle === 'monthly' ? '#1db954' : 'transparent',
              color: billingCycle === 'monthly' ? '#000' : '#ccc',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('annual')}
            style={{
              padding: '8px 18px',
              borderRadius: '10px',
              border: 'none',
              background: billingCycle === 'annual' ? '#1db954' : 'transparent',
              color: billingCycle === 'annual' ? '#000' : '#ccc',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            Annual <span style={{ fontSize: '11px', opacity: 0.85 }}>· Save 20%</span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div style={{
          background: '#f39c1218',
          border: '1px solid #f39c1255',
          color: '#f7c568',
          padding: '14px 18px',
          borderRadius: '12px',
          marginBottom: '20px',
          fontSize: '13px',
          lineHeight: 1.5
        }}>
          <strong>Offline Mode:</strong> Cached plan details are available below. You can switch to the Free plan offline anytime; paid Stripe checkouts require an internet connection.
        </div>
      )}

      {isOnline && !stripeConfigured && (
        <div style={{
          background: '#f39c1218',
          border: '1px solid #f39c1255',
          color: '#f7c568',
          padding: '14px 18px',
          borderRadius: '12px',
          marginBottom: '20px',
          fontSize: '13px',
          lineHeight: 1.5
        }}>
          <strong>Stripe Checkout Setup Needed:</strong> Add <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> in your server environment secrets to process live card subscriptions.
        </div>
      )}

      {notice && (
        <div style={{ background: '#1db95422', border: '1px solid #1db95455', color: '#1db954', padding: '12px 16px', borderRadius: '10px', marginBottom: '18px', fontSize: '14px' }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c55', color: '#ff7b6b', padding: '12px 16px', borderRadius: '10px', marginBottom: '18px', fontSize: '14px' }}>
          {error}
        </div>
      )}

      {checkoutPending && (
        <div style={{
          background: '#111b14',
          border: '1px solid #1db954',
          borderRadius: '14px',
          padding: '18px 20px',
          marginBottom: '22px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px'
        }}>
          <div>
            <div style={{ fontWeight: 'bold', fontSize: '16px', color: '#1db954' }}>
              Ready for {checkoutPending.planName}
            </div>
            <div style={{ color: '#ccc', fontSize: '13px', marginTop: '4px' }}>
              Stripe opens in a secure new browser tab. After completing payment, click Verify below.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <a
              href={checkoutPending.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                padding: '10px 18px',
                background: '#1db954',
                color: '#000',
                borderRadius: '10px',
                fontWeight: 'bold',
                fontSize: '13px',
                textDecoration: 'none'
              }}
            >
              ↗ Open Secure Stripe Checkout
            </a>
            {checkoutPending.sessionId && (
              <button
                type="button"
                onClick={() => verifyCheckoutSession(checkoutPending.sessionId)}
                style={{
                  padding: '10px 16px',
                  background: '#222',
                  color: '#fff',
                  border: '1px solid #444',
                  borderRadius: '10px',
                  fontWeight: 'bold',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                ✓ Verify Payment
              </button>
            )}
            <button
              type="button"
              onClick={() => setCheckoutPending(null)}
              style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '14px' }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Current Subscription Summary Banner */}
      {user && profile && (
        <div style={{
          background: '#141414',
          border: '1px solid #282828',
          borderRadius: '14px',
          padding: '16px 20px',
          marginBottom: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <div style={{ fontSize: '12px', color: '#888', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Current Plan
            </div>
            <div style={{ fontSize: '18px', fontWeight: 'bold', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ color: currentPlanName === 'free' ? '#fff' : '#1db954', textTransform: 'capitalize' }}>
                {currentPlanLabel}
              </span>
              {profile.subscriptionStatus && profile.subscriptionStatus !== 'none' && (
                <span style={{
                  fontSize: '11px',
                  padding: '2px 8px',
                  borderRadius: '8px',
                  background: profile.subscriptionStatus === 'past_due' ? '#e74c3c22' : '#1db95422',
                  color: profile.subscriptionStatus === 'past_due' ? '#e74c3c' : '#1db954',
                  border: '1px solid currentColor'
                }}>
                  {profile.cancelAtPeriodEnd ? 'Cancels at period end' : profile.subscriptionStatus}
                </span>
              )}
            </div>
            {profile.planExpiresAt && (
              <div style={{ fontSize: '12px', color: '#999', marginTop: '4px' }}>
                {profile.cancelAtPeriodEnd ? 'Access ends on ' : 'Next billing / renewal: '}
                {new Date(profile.planExpiresAt).toLocaleDateString()}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {profile.stripeCustomerId && (
              <button
                type="button"
                onClick={handleOpenPortal}
                disabled={portalBusy}
                style={{
                  padding: '9px 16px',
                  background: '#222',
                  color: '#fff',
                  border: '1px solid #383838',
                  borderRadius: '10px',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                {portalBusy ? 'Opening...' : '💳 Manage Billing & Invoices'}
              </button>
            )}
            {currentPlanName !== 'free' && profile.stripeSubscriptionId && (
              <button
                type="button"
                onClick={handleCancelOrResume}
                disabled={portalBusy}
                style={{
                  padding: '9px 16px',
                  background: profile.cancelAtPeriodEnd ? '#1db954' : '#e74c3c22',
                  color: profile.cancelAtPeriodEnd ? '#000' : '#e74c3c',
                  border: profile.cancelAtPeriodEnd ? 'none' : '1px solid #e74c3c55',
                  borderRadius: '10px',
                  fontSize: '13px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                {profile.cancelAtPeriodEnd ? '↻ Resume Auto-Renewal' : 'Cancel Subscription'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pricing Cards */}
      {loading ? (
        <div style={{ textAlign: 'center', color: '#888', padding: '40px' }}>Loading subscription plans...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '18px' }}>
          {plans.map((plan) => {
            const isPopular = plan.name === 'premium';
            const isCurrent = user && currentPlanName === plan.name;
            const monthlyPrice = Number(plan.price || 0);
            const annualPrice = Number(plan.annualPrice || (monthlyPrice * 12 * 0.8).toFixed(2));
            const displayPrice = billingCycle === 'annual' && monthlyPrice > 0 ? annualPrice : monthlyPrice;
            const highlights = PLAN_HIGHLIGHTS[plan.name] || [];

            return (
              <div
                key={plan._id}
                style={{
                  background: isPopular ? 'linear-gradient(180deg, #17231a, #121212)' : '#121212',
                  border: isCurrent
                    ? '2px solid #1db954'
                    : isPopular
                      ? '1px solid #1db95488'
                      : '1px solid #262626',
                  borderRadius: '16px',
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '18px'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '20px', textTransform: 'capitalize' }}>
                      {plan.displayName || plan.name.replace('_', ' ')}
                    </h3>
                    {isCurrent ? (
                      <span style={{ padding: '3px 10px', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', background: '#1db954', color: '#000' }}>
                        Current
                      </span>
                    ) : isPopular ? (
                      <span style={{ padding: '3px 10px', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244' }}>
                        Popular
                      </span>
                    ) : null}
                  </div>
                  <p style={{ color: '#999', fontSize: '13px', minHeight: '38px', margin: '0 0 14px' }}>
                    {plan.description || ''}
                  </p>
                  <div style={{ marginBottom: '16px' }}>
                    <span style={{ fontSize: '32px', fontWeight: 'bold', color: '#fff' }}>
                      {formatZMW(displayPrice)}
                    </span>
                    <span style={{ color: '#888', fontSize: '13px', marginLeft: '6px' }}>
                      {monthlyPrice === 0 ? 'forever' : billingCycle === 'annual' ? '/ year' : '/ month'}
                    </span>
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '9px' }}>
                    {highlights.map((feat) => (
                      <li key={feat} style={{ fontSize: '13px', color: '#ddd', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                        <span style={{ color: '#1db954', fontWeight: 'bold' }}>✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleSubscribe(plan)}
                  disabled={isCurrent || busyPlanId === plan._id}
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '10px',
                    border: isCurrent ? '1px solid #333' : 'none',
                    background: isCurrent
                      ? '#1f1f1f'
                      : monthlyPrice === 0
                        ? '#2a2a2a'
                        : isPopular
                          ? '#1db954'
                          : '#f39c12',
                    color: isCurrent ? '#888' : monthlyPrice === 0 ? '#fff' : '#000',
                    fontWeight: 'bold',
                    fontSize: '14px',
                    cursor: isCurrent || busyPlanId === plan._id ? 'not-allowed' : 'pointer'
                  }}
                >
                  {busyPlanId === plan._id
                    ? 'Starting Checkout...'
                    : isCurrent
                      ? 'Active Plan'
                      : !user
                        ? 'Sign In to Subscribe'
                        : monthlyPrice === 0
                          ? 'Switch to Free'
                          : `Subscribe — ${formatZMW(displayPrice)}${billingCycle === 'annual' ? '/yr' : '/mo'}`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Personal Billing History */}
      {user && history.length > 0 && (
        <div style={{ marginTop: '32px', background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '17px' }}>Billing & Payment History</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {history.map((tx) => (
              <div
                key={tx._id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '10px 12px',
                  background: '#181818',
                  borderRadius: '8px',
                  fontSize: '13px'
                }}
              >
                <div>
                  <strong style={{ textTransform: 'capitalize' }}>{tx.planName.replace('_', ' ')}</strong>
                  <span style={{ color: '#888', marginLeft: '8px' }}>({tx.billingCycle})</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <span style={{ color: '#1db954', fontWeight: 'bold' }}>
                    {(tx.currency || 'zmw').toUpperCase()} {Number(tx.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span style={{ color: '#888', fontSize: '12px' }}>
                    {new Date(tx.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!user && (
        <div style={{ textAlign: 'center', marginTop: '24px', color: '#aaa', fontSize: '14px' }}>
          Already have an account? <Link to="/login" style={{ color: '#1db954', fontWeight: 'bold' }}>Log in</Link> to manage your subscription.
        </div>
      )}
    </div>
  );
}
