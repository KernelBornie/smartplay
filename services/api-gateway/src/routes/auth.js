const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { logger, isDBConnected } = require('@smartplay/shared');
const User = require('../../../../database/models/User');
const Plan = require('../../../../database/models/Plan');
const ActivityLog = require('../../../../database/models/ActivityLog');
const AppSetting = require('../../../../database/models/AppSetting');
const mockStore = require('../../../../database/mockStore');

const profilesDir = process.env.VERCEL
  ? '/tmp/smartplay-uploads/profiles'
  : path.resolve(__dirname, '../../../../uploads/profiles');
try {
  if (!fs.existsSync(profilesDir)) {
    fs.mkdirSync(profilesDir, { recursive: true });
  }
} catch {}

// Multer for profile pictures
const storage = multer.diskStorage({
  destination: profilesDir,
  filename: (req, file, cb) => {
    cb(null, `profile-${Date.now()}${path.extname(file.originalname)}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// ─── Register ───
router.post('/register', async (req, res, next) => {
  try {
    const settings = !isDBConnected()
      ? mockStore.appSettings
      : (await AppSetting.findOne({ key: 'global' }).lean()) || mockStore.appSettings;
    if (settings.allowRegistration === false) {
      return res.status(403).json({ success: false, error: { message: 'New registrations are currently disabled by an administrator.' } });
    }

    const { username, email, password, role } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ success: false, error: { message: 'Username, email, and password are required' } });
    }

    if (!isDBConnected()) {
      const normalizedEmail = email.trim().toLowerCase();
      const existing = mockStore.users.find(u => u.email.toLowerCase() === normalizedEmail);
      if (existing) return res.status(409).json({ success: false, error: { message: 'Email already registered' } });

      const hashedPassword = await bcrypt.hash(password, 10);
      const freePlan = mockStore.plans.find(p => p.name === 'free');
      const user = {
        _id: mockStore.genId(),
        username: username.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: role || 'listener',
        profilePicture: '',
        bio: '',
        plan: freePlan?._id || null,
        totalStreams: 0,
        totalDownloads: 0,
        totalEarnings: 0,
        frozen: false,
        createdAt: new Date()
      };
      mockStore.users.push(user);
      mockStore.recordActivityLog({
        action: 'user_registered',
        category: 'users',
        targetType: 'user',
        targetId: user._id,
        targetTitle: user.username,
        actor: { id: user._id, email: user.email, username: user.username },
        details: `New ${user.role} account registered: ${user.username} (${user.email})`
      });
      mockStore.saveStore();
      const token = jwt.sign({ id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
      logger.info('User registered (in-memory)', { userId: user._id });
      return res.status(201).json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner } } });
    }

    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ success: false, error: { message: 'Email already registered' } });
    const user = await User.create({ username, email, password, role: role || 'listener' });
    await ActivityLog.create({
      action: 'user_registered',
      category: 'users',
      targetType: 'user',
      targetId: String(user._id),
      targetTitle: user.username,
      actorId: String(user._id),
      actorEmail: user.email,
      actorName: user.username,
      details: `New ${user.role} account registered: ${user.username} (${user.email})`
    }).catch(() => {});
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
    logger.info('User registered', { userId: user._id });
    res.status(201).json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner } } });
  } catch (err) {
    next(err);
  }
});

// ─── Login ───
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: { message: 'Email and password are required' } });
    }

    if (!isDBConnected()) {
      const normalizedEmail = email.trim().toLowerCase();
      const user = mockStore.users.find(u => u.email.toLowerCase() === normalizedEmail);
      if (!user) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
      const token = jwt.sign({ id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
      logger.info('User logged in (in-memory)', { userId: user._id });
      return res.json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner } } });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
    logger.info('User logged in', { userId: user._id });
    res.json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner } } });
  } catch (err) {
    next(err);
  }
});

// ─── Forgot Password ───
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, error: { message: 'Email is required' } });
    }

    const user = !isDBConnected()
      ? mockStore.users.find(u => u.email.toLowerCase() === email.toLowerCase())
      : await User.findOne({ email });

    if (!user) {
      return res.json({ success: true, message: 'If that email exists, a reset token has been generated. Check the server logs or API response.' });
    }

    const resetToken = jwt.sign(
      { email: user.email, purpose: 'password-reset' },
      process.env.JWT_SECRET || 'dev-secret',
      { expiresIn: '15m' }
    );

    logger.info(`Password reset token generated for ${user.email}: ${resetToken}`);

    res.json({
      success: true,
      message: 'Password reset token generated. Use it to reset your password.',
      resetToken
    });
  } catch (err) {
    next(err);
  }
});

// ─── Reset Password ───
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ success: false, error: { message: 'Token and new password are required' } });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    } catch (err) {
      return res.status(400).json({ success: false, error: { message: 'Invalid or expired token' } });
    }

    if (decoded.purpose !== 'password-reset') {
      return res.status(400).json({ success: false, error: { message: 'Invalid token purpose' } });
    }

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u.email.toLowerCase() === decoded.email.toLowerCase());
      if (!user) return res.status(400).json({ success: false, error: { message: 'User not found' } });
      user.password = await bcrypt.hash(newPassword, 10);
      mockStore.saveStore();
      logger.info(`Password reset successful (in-memory) for ${user.email}`);
      return res.json({ success: true, message: 'Password has been reset successfully. You can now log in.' });
    }

    const user = await User.findOne({ email: decoded.email });
    if (!user) {
      return res.status(400).json({ success: false, error: { message: 'User not found' } });
    }

    user.password = newPassword;
    await user.save();

    logger.info(`Password reset successful for ${user.email}`);
    res.json({ success: true, message: 'Password has been reset successfully. You can now log in.' });
  } catch (err) {
    next(err);
  }
});

// ─── Profile & Plan routes ───
router.get('/profile', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === decoded.id || (decoded.email && u.email.toLowerCase() === decoded.email.toLowerCase()));
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      return res.json({ success: true, data: mockStore.sanitizeUser(user, true) });
    }

    const user = await User.findById(decoded.id).select('-password').populate('plan');
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.put('/profile', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    const updates = {};
    const allowed = ['username', 'bio', 'genre', 'website', 'socialLinks', 'dateOfBirth'];
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      Object.assign(user, updates);
      mockStore.saveStore();
      return res.json({ success: true, data: mockStore.sanitizeUser(user, true) });
    }

    const user = await User.findByIdAndUpdate(decoded.id, updates, { new: true }).select('-password').populate('plan');
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.post('/profile/picture', upload.single('picture'), async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    if (!req.file) return res.status(400).json({ success: false, message: 'No image file provided' });

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      user.profilePicture = `/uploads/profiles/${req.file.filename}`;
      mockStore.saveStore();
      return res.json({ success: true, data: mockStore.sanitizeUser(user, true) });
    }

    const user = await User.findByIdAndUpdate(decoded.id,
      { profilePicture: `/uploads/profiles/${req.file.filename}` },
      { new: true }
    ).select('-password');
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.post('/become-artist', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');

    if (!isDBConnected()) {
      const user = mockStore.users.find(
        (u) => u._id === decoded.id || (decoded.email && u.email.toLowerCase() === decoded.email.toLowerCase())
      );
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      if (user.role === 'listener') {
        user.role = 'artist';
        mockStore.recordActivityLog({
          action: 'artist_activated',
          category: 'users',
          targetType: 'user',
          targetId: user._id,
          targetTitle: user.username,
          actor: { id: user._id, email: user.email, username: user.username },
          details: `${user.username} activated Artist Portal`
        });
        mockStore.saveStore();
      }
      const nextToken = jwt.sign(
        { id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner },
        process.env.JWT_SECRET || 'dev-secret',
        { expiresIn: '7d' }
      );
      return res.json({
        success: true,
        data: {
          token: nextToken,
          user: { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner }
        }
      });
    }

    const user = await User.findById(decoded.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === 'listener') {
      user.role = 'artist';
      await user.save();
    }
    const nextToken = jwt.sign(
      { id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner },
      process.env.JWT_SECRET || 'dev-secret',
      { expiresIn: '7d' }
    );
    res.json({
      success: true,
      data: {
        token: nextToken,
        user: { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner }
      }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/plans', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.json({ success: true, data: mockStore.plans });
    }
    let plans = await Plan.find().sort({ price: 1 });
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
      plans = await Plan.find().sort({ price: 1 });
    }
    res.json({ success: true, data: plans });
  } catch (err) {
    next(err);
  }
});

router.post('/subscribe', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    const { planId } = req.body;
    if (!planId || typeof planId !== 'string') {
      return res.status(400).json({ success: false, error: { message: 'Valid planId is required' } });
    }

    if (!isDBConnected()) {
      const plan = mockStore.plans.find(p => p._id === planId);
      if (!plan) return res.status(404).json({ success: false, error: { message: 'Plan not found' } });
      if (Number(plan.price || 0) > 0) {
        return res.status(402).json({
          success: false,
          error: {
            code: 'PAYMENT_REQUIRED',
            message: 'Paid subscriptions require Stripe checkout payment. Visit /pricing to subscribe.'
          }
        });
      }
      const user = mockStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, error: { message: 'User not found' } });
      user.plan = plan._id;
      user.planExpiresAt = null;
      user.subscriptionStatus = 'none';
      user.cancelAtPeriodEnd = false;
      mockStore.saveStore();
      return res.json({ success: true, data: mockStore.sanitizeUser(user, true) });
    }

    const plan = await Plan.findById(planId);
    if (!plan) return res.status(404).json({ success: false, error: { message: 'Plan not found' } });
    if (Number(plan.price || 0) > 0) {
      return res.status(402).json({
        success: false,
        error: {
          code: 'PAYMENT_REQUIRED',
          message: 'Paid subscriptions require Stripe checkout payment. Visit /pricing to subscribe.'
        }
      });
    }
    const user = await User.findByIdAndUpdate(decoded.id, {
      plan: plan._id,
      planExpiresAt: null,
      subscriptionStatus: 'none',
      cancelAtPeriodEnd: false
    }, { new: true }).populate('plan').select('-password');
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
