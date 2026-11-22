const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { logger, isDBConnected, memoryStore } = require('@smartplay/shared');
const User = require('../../../../database/models/User');
const Plan = require('../../../../database/models/Plan');

// Multer for profile pictures
const profilesDir = path.resolve(__dirname, '../../../../uploads/profiles');
if (!fs.existsSync(profilesDir)) {
  fs.mkdirSync(profilesDir, { recursive: true });
}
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
    const { username, email, password, role } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ success: false, error: { message: 'Username, email, and password are required' } });
    }
    const normalizedEmail = String(email).toLowerCase().trim();

    if (!isDBConnected()) {
      const existing = memoryStore.users.find(u => u.email === normalizedEmail);
      if (existing) return res.status(409).json({ success: false, error: { message: 'Email already registered' } });
      const hashedPassword = await bcrypt.hash(password, 10);
      const newUser = {
        _id: memoryStore.genId(),
        username: String(username).trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: role || 'listener',
        profilePicture: '',
        plan: memoryStore.plans[0]._id,
        totalStreams: 0,
        totalDownloads: 0,
        totalEarnings: 0,
        frozen: false,
        createdAt: new Date()
      };
      memoryStore.users.push(newUser);
      const token = jwt.sign({ id: newUser._id, email: newUser.email, role: newUser.role }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
      logger.info('User registered (in-memory)', { userId: newUser._id });
      return res.status(201).json({ success: true, data: { token, user: { id: newUser._id, username: newUser.username, email: newUser.email, role: newUser.role } } });
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) return res.status(409).json({ success: false, error: { message: 'Email already registered' } });
    const user = await User.create({ username, email: normalizedEmail, password, role: role || 'listener' });
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
    logger.info('User registered', { userId: user._id });
    res.status(201).json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role } } });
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
    const normalizedEmail = String(email).toLowerCase().trim();

    if (!isDBConnected()) {
      const user = memoryStore.users.find(u => u.email === normalizedEmail);
      if (!user) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
      const token = jwt.sign({ id: user._id, email: user.email, role: user.role }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
      logger.info('User logged in (in-memory)', { userId: user._id });
      return res.json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role } } });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(401).json({ success: false, error: { message: 'Invalid credentials' } });
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
    logger.info('User logged in', { userId: user._id });
    res.json({ success: true, data: { token, user: { id: user._id, username: user.username, email: user.email, role: user.role } } });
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
    const normalizedEmail = String(email).toLowerCase().trim();
    const user = isDBConnected()
      ? await User.findOne({ email: normalizedEmail })
      : memoryStore.users.find(u => u.email === normalizedEmail);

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
      const user = memoryStore.users.find(u => u.email === decoded.email);
      if (!user) return res.status(400).json({ success: false, error: { message: 'User not found' } });
      user.password = await bcrypt.hash(newPassword, 10);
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
      const user = memoryStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      return res.json({ success: true, data: memoryStore.hydrateUser(user) });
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
      const user = memoryStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      Object.assign(user, updates);
      return res.json({ success: true, data: memoryStore.hydrateUser(user) });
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
    if (!req.file) return res.status(400).json({ success: false, message: 'Picture file required' });

    if (!isDBConnected()) {
      const user = memoryStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      user.profilePicture = `/uploads/profiles/${req.file.filename}`;
      return res.json({ success: true, data: memoryStore.hydrateUser(user) });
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

router.get('/plans', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.json({ success: true, data: memoryStore.plans });
    }
    const plans = await Plan.find();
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

    if (!isDBConnected()) {
      const plan = memoryStore.plans.find(p => p._id === planId);
      if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' });
      const user = memoryStore.users.find(u => u._id === decoded.id);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      user.plan = plan._id;
      user.planExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      return res.json({ success: true, data: memoryStore.hydrateUser(user) });
    }

    const plan = await Plan.findById(planId);
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' });
    const user = await User.findByIdAndUpdate(decoded.id, {
      plan: plan._id,
      planExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    }, { new: true }).populate('plan').select('-password');
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
