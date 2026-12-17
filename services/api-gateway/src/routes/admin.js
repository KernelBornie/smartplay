const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { AppError, logger, isDBConnected } = require('@smartplay/shared');
const Song = require('../../../../database/models/Song');
const User = require('../../../../database/models/User');
const Plan = require('../../../../database/models/Plan');
const StreamLog = require('../../../../database/models/StreamLog');
const ActivityLog = require('../../../../database/models/ActivityLog');
const AppSetting = require('../../../../database/models/AppSetting');
const SubscriptionTransaction = require('../../../../database/models/SubscriptionTransaction');
const mockStore = require('../../../../database/mockStore');
const { attachTombstoneCookie } = require('../../../../database/tombstoneStore');
const jwt = require('jsonwebtoken');

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''));
}

async function getDeletedSongFilterInDB(req) {
  const settings = await AppSetting.findOne({ key: 'global' }).select('deletedSongIds').lean().catch(() => null);
  const combined = Array.from(
    new Set([
      ...(Array.isArray(settings?.deletedSongIds) ? settings.deletedSongIds.map(String) : []),
      ...(Array.isArray(req?.signedDeletedIds) ? req.signedDeletedIds.map(String) : [])
    ].filter(Boolean))
  );
  const deletedObjectIds = combined
    .filter((id) => isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  return { deletedStrings: combined, deletedObjectIds };
}

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

async function logAdminActivity({ action, category, targetType, targetId, targetTitle, actor, details }) {
  try {
    if (!isDBConnected()) {
      return mockStore.recordActivityLog({
        action,
        category,
        targetType,
        targetId,
        targetTitle,
        actor,
        details
      });
    }
    return await ActivityLog.create({
      action,
      category,
      targetType,
      targetId: String(targetId || ''),
      targetTitle: String(targetTitle || ''),
      actorId: String(actor?.id || actor?._id || ''),
      actorEmail: actor?.email || '',
      actorName: actor?.username || (actor?.email ? actor.email.split('@')[0] : 'Admin'),
      details
    });
  } catch (err) {
    logger.warn('Failed to write activity log', { error: err.message });
    return null;
  }
}

async function getCurrentSettings() {
  if (!isDBConnected()) {
    return { ...mockStore.appSettings };
  }
  let doc = await AppSetting.findOne({ key: 'global' }).lean();
  if (!doc) {
    doc = await AppSetting.create({ key: 'global' });
    doc = doc.toObject();
  }
  return doc;
}

async function recordDeletedSongIdsInDB(ids = []) {
  const cleanIds = Array.from(new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean)));
  if (cleanIds.length === 0) return;
  try {
    await AppSetting.findOneAndUpdate(
      { key: 'global' },
      { $addToSet: { deletedSongIds: { $each: cleanIds } }, $set: { updatedAt: new Date() } },
      { upsert: true }
    );
  } catch (err) {
    logger.warn('Failed to persist deletedSongIds in MongoDB', { error: err.message });
  }
}

async function cleanupMongoDeletedSongFiles(targets = []) {
  const list = (Array.isArray(targets) ? targets : [targets]).filter(Boolean);
  if (list.length === 0) return;
  const urls = Array.from(
    new Set(list.flatMap((s) => [s.fileUrl, s.coverImage]).filter(Boolean).map(String))
  );
  const stillReferenced = urls.length > 0
    ? await Song.find({ $or: [{ fileUrl: { $in: urls } }, { coverImage: { $in: urls } }] })
        .select('fileUrl coverImage')
        .lean()
    : [];
  mockStore.cleanupSongMediaFiles(list, stillReferenced);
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

async function adminAuth(req, res, next) {
  try {
    const decoded = verifyRequestToken(req);
    let effectiveRole = decoded.role;
    let effectiveIsOwner = Boolean(decoded.isOwner);
    if (!isDBConnected()) {
      const liveUser = mockStore.users.find(
        u => u._id === decoded.id || (decoded.email && u.email.toLowerCase() === decoded.email.toLowerCase())
      );
      if (liveUser) {
        effectiveRole = liveUser.role;
        effectiveIsOwner = Boolean(liveUser.isOwner);
      }
    } else if (decoded.id || decoded.email) {
      let liveUser = isValidObjectId(decoded.id)
        ? await User.findById(decoded.id).select('role isOwner').lean()
        : null;
      if (!liveUser && decoded.email) {
        liveUser = await User.findOne({ email: String(decoded.email).trim().toLowerCase() }).select('role isOwner').lean();
      }
      if (liveUser) {
        effectiveRole = liveUser.role;
        effectiveIsOwner = Boolean(liveUser.isOwner);
      }
    }
    if (effectiveRole !== 'admin') throw AppError.forbidden('Admin only');
    req.user = { ...decoded, role: effectiveRole, isOwner: effectiveIsOwner };
    next();
  } catch (err) {
    next(err);
  }
}

router.post('/promote-me', async (req, res, next) => {
  try {
    const decoded = verifyRequestToken(req);

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === decoded.id || (decoded.email && u.email.toLowerCase() === decoded.email.toLowerCase()));
      if (!user) throw AppError.notFound('User not found');
      user.role = 'admin';
      mockStore.saveStore();
      const token = jwt.sign(
        { id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner },
        process.env.JWT_SECRET || 'dev-secret',
        { expiresIn: '7d' }
      );
      return res.json({ success: true, message: 'You are now an admin', token, data: mockStore.sanitizeUser(user) });
    }

    const user = await User.findById(decoded.id);
    if (!user) throw AppError.notFound('User not found');

    user.role = 'admin';
    await user.save();

    const token = jwt.sign(
      { id: user._id, email: user.email, role: user.role, isOwner: !!user.isOwner },
      process.env.JWT_SECRET || 'dev-secret',
      { expiresIn: '7d' }
    );
    logger.info(`User ${user.email} promoted to admin`);
    res.json({ success: true, message: 'You are now an admin', token, data: user });
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard', async (req, res, next) => {
  try {
    const decoded = verifyRequestToken(req);

    if (!isDBConnected()) {
      const activeSongs = mockStore.getSongs();
      const rawUser = mockStore.users.find(u => u._id === decoded.id || (decoded.email && u.email.toLowerCase() === decoded.email.toLowerCase())) || {
        _id: decoded.id,
        email: decoded.email || '',
        username: (decoded.email || 'User').split('@')[0],
        role: decoded.role || 'listener',
        plan: mockStore.plans[0]?._id || null,
        totalStreams: 0,
        totalDownloads: 0,
        totalEarnings: 0
      };
      const user = mockStore.sanitizeUser(rawUser, true);
      const dashboardData = { user };

      if (user.role === 'listener') {
        dashboardData.recentStreams = mockStore.streamLogs
          .filter(l => l.user === user._id)
          .slice(-10)
          .reverse()
          .map(l => ({
            ...l,
            song: activeSongs.find(s => s._id === l.song) || null
          }));
        dashboardData.plan = user.plan;
      } else if (user.role === 'artist') {
        const mySongs = activeSongs
          .filter(s => s.artist === user._id || (user.email && s.artistEmail && s.artistEmail.toLowerCase() === user.email.toLowerCase()))
          .slice()
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        dashboardData.mySongs = mySongs;
        dashboardData.totalPlays = mySongs.reduce((acc, s) => acc + (s.plays || 0), 0);
        dashboardData.totalEarnings = user.totalEarnings || mySongs.reduce((acc, s) => acc + (s.revenue || 0), 0);
        dashboardData.pendingSongs = mySongs.filter(s => s.status === 'pending').length;
      } else if (user.role === 'admin') {
        const approvedSongs = activeSongs.filter(s => s.status === 'approved').length;
        const pendingSongs = activeSongs.filter(s => s.status === 'pending').length;
        const totalStreams = activeSongs.reduce((acc, s) => acc + (s.plays || 0), 0);
        const totalDownloads = activeSongs.reduce((acc, s) => acc + (s.downloads || 0), 0);
        const totalSongRevenue = activeSongs.reduce((acc, s) => acc + (s.revenue || 0), 0);
        const subscriptionRevenue = mockStore.subscriptionTransactions
          .filter(t => t.status === 'paid')
          .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
        const totalRevenue = totalSongRevenue + subscriptionRevenue;
        const plansById = new Map(mockStore.plans.map(p => [String(p._id), p]));
        const activePaidUsers = mockStore.users.filter(u => {
          const pl = plansById.get(String(u.plan));
          return pl && Number(pl.price) > 0 && u.subscriptionStatus !== 'canceled';
        });
        const mrr = activePaidUsers.reduce((sum, u) => {
          const pl = plansById.get(String(u.plan));
          if (!pl) return sum;
          return sum + (u.billingCycle === 'annual'
            ? Number(pl.annualPrice || pl.price * 12 * 0.8) / 12
            : Number(pl.price || 0));
        }, 0);

        const artistMap = new Map();
        activeSongs.forEach(s => {
          const name = s.artistName || 'Unknown Artist';
          artistMap.set(name, (artistMap.get(name) || 0) + (s.plays || 0));
        });
        const topArtists = Array.from(artistMap.entries())
          .map(([artistName, streams]) => ({ artistName, streams }))
          .sort((a, b) => b.streams - a.streams)
          .slice(0, 5);

        const genreMap = new Map();
        activeSongs.filter(s => s.status === 'approved').forEach(s => {
          const g = s.genre || 'other';
          const prev = genreMap.get(g) || { _id: g, count: 0, totalPlays: 0 };
          prev.count += 1;
          prev.totalPlays += (s.plays || 0);
          genreMap.set(g, prev);
        });

        dashboardData.stats = {
          totalUsers: mockStore.users.length,
          approvedSongs,
          pendingSongs,
          totalStreams,
          totalDownloads,
          totalRevenue,
          subscriptionRevenue: Number(subscriptionRevenue.toFixed(2)),
          mrr: Number(mrr.toFixed(2)),
          activeSubscribers: activePaidUsers.length
        };
        dashboardData.subscriptionSummary = {
          stripeConfigured: Boolean((process.env.STRIPE_SECRET_KEY || '').trim()),
          webhookConfigured: Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim()),
          totalSubscriptionRevenue: Number(subscriptionRevenue.toFixed(2)),
          mrr: Number(mrr.toFixed(2)),
          activeSubscribers: activePaidUsers.length,
          recentTransactions: mockStore.subscriptionTransactions.slice(0, 50)
        };
        dashboardData.topArtists = topArtists;
        dashboardData.genreStats = Array.from(genreMap.values()).sort((a, b) => b.count - a.count).slice(0, 5);
        dashboardData.recentActivity = mockStore.streamLogs.slice(-20).reverse().map(l => ({
          ...l,
          song: activeSongs.find(s => s._id === l.song) || null,
          user: mockStore.users.find(u => u._id === l.user) ? { username: mockStore.users.find(u => u._id === l.user).username } : null
        }));
        dashboardData.allUsers = mockStore.users.map(u => mockStore.sanitizeUser(u, true));
        dashboardData.pendingList = activeSongs.filter(s => s.status === 'pending');
        dashboardData.allSongs = activeSongs.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        dashboardData.activityLogs = mockStore.activityLogs.slice(0, 100);
        dashboardData.settings = { ...mockStore.appSettings };
      }

      return res.json({ success: true, data: dashboardData, requestId: req.requestId });
    }

    const user = isValidObjectId(decoded.id)
      ? await User.findById(decoded.id).populate('plan').select('-password')
      : (decoded.email ? await User.findOne({ email: String(decoded.email).trim().toLowerCase() }).populate('plan').select('-password') : null);
    if (!user) throw AppError.notFound('User not found');
    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const notDeletedSongFilter = deletedObjectIds.length > 0 ? { _id: { $nin: deletedObjectIds } } : {};

    let dashboardData = { user };

    if (user.role === 'listener') {
      const recentStreams = await StreamLog.find({ user: user._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('song');
      dashboardData.recentStreams = recentStreams;
      dashboardData.plan = user.plan;
    } else if (user.role === 'artist') {
      const [mySongs, totalPlays, pendingCount] = await Promise.all([
        Song.find({ artist: user._id, ...notDeletedSongFilter }).sort({ createdAt: -1 }),
        StreamLog.countDocuments({ artist: user._id, type: 'stream' }),
        Song.countDocuments({ artist: user._id, status: 'pending', ...notDeletedSongFilter })
      ]);
      dashboardData.mySongs = mySongs;
      dashboardData.totalPlays = totalPlays;
      dashboardData.totalEarnings = user.totalEarnings;
      dashboardData.pendingSongs = pendingCount;
    } else if (user.role === 'admin') {
      const totalUsers = await User.countDocuments();
      const approvedSongs = await Song.countDocuments({ status: 'approved', ...notDeletedSongFilter });
      const pendingSongs = await Song.countDocuments({ status: 'pending', ...notDeletedSongFilter });
      const totalStreams = await StreamLog.countDocuments({ type: 'stream' });
      const totalDownloads = await StreamLog.countDocuments({ type: 'download' });

      const revenueData = await StreamLog.aggregate([
        { $match: { type: { $in: ['stream', 'download'] } } },
        { $group: { _id: null, totalRevenue: { $sum: '$revenue' } } }
      ]);
      const totalRevenue = revenueData[0]?.totalRevenue || 0;

      const topArtists = await StreamLog.aggregate([
        { $match: { type: 'stream', artist: { $exists: true, $ne: null } } },
        { $group: { _id: '$artist', streams: { $sum: 1 } } },
        { $sort: { streams: -1 } },
        { $limit: 5 },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'artist' } },
        { $unwind: { path: '$artist', preserveNullAndEmptyArrays: true } },
        { $project: { _id: 0, artistName: { $ifNull: ['$artist.username', 'Unknown Artist'] }, streams: 1 } }
      ]);

      const genreStats = await Song.aggregate([
        { $match: { status: 'approved', ...notDeletedSongFilter } },
        { $group: { _id: '$genre', count: { $sum: 1 }, totalPlays: { $sum: '$plays' } } },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ]);

      const recentActivity = await StreamLog.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('song', 'title artistName')
        .populate('user', 'username')
        .lean();

      const paidPlans = await Plan.find({ price: { $gt: 0 } }).lean();
      const paidPlanIds = paidPlans.map(p => p._id);
      const plansById = new Map(paidPlans.map(p => [String(p._id), p]));
      const [subRevAgg, activeSubUsers, recentSubTx] = await Promise.all([
        SubscriptionTransaction.aggregate([
          { $match: { status: 'paid' } },
          { $group: { _id: null, total: { $sum: '$amount' } } }
        ]),
        User.find({ plan: { $in: paidPlanIds }, subscriptionStatus: { $ne: 'canceled' } }).select('plan billingCycle').lean(),
        SubscriptionTransaction.find().sort({ createdAt: -1 }).limit(50).lean()
      ]);
      const subscriptionRevenue = subRevAgg[0]?.total || 0;
      const mrr = activeSubUsers.reduce((sum, u) => {
        const pl = plansById.get(String(u.plan));
        if (!pl) return sum;
        return sum + (u.billingCycle === 'annual'
          ? Number(pl.annualPrice || pl.price * 12 * 0.8) / 12
          : Number(pl.price || 0));
      }, 0);

      dashboardData.stats = {
        totalUsers,
        approvedSongs,
        pendingSongs,
        totalStreams,
        totalDownloads,
        totalRevenue: totalRevenue + subscriptionRevenue,
        subscriptionRevenue: Number(subscriptionRevenue.toFixed(2)),
        mrr: Number(mrr.toFixed(2)),
        activeSubscribers: activeSubUsers.length
      };
      dashboardData.subscriptionSummary = {
        stripeConfigured: Boolean((process.env.STRIPE_SECRET_KEY || '').trim()),
        webhookConfigured: Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim()),
        totalSubscriptionRevenue: Number(subscriptionRevenue.toFixed(2)),
        mrr: Number(mrr.toFixed(2)),
        activeSubscribers: activeSubUsers.length,
        recentTransactions: recentSubTx
      };
      dashboardData.topArtists = topArtists;
      dashboardData.genreStats = genreStats;
      dashboardData.recentActivity = recentActivity;
      dashboardData.allUsers = await User.find().select('-password').populate('plan');
      dashboardData.allSongs = await Song.find(notDeletedSongFilter).populate('artist', 'username email').sort({ createdAt: -1 });
      dashboardData.pendingList = dashboardData.allSongs.filter(s => s.status === 'pending');
      dashboardData.activityLogs = await ActivityLog.find().sort({ createdAt: -1 }).limit(100).lean();
      dashboardData.settings = await getCurrentSettings();
    }

    res.json({ success: true, data: dashboardData, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.put('/users/:id', adminAuth, async (req, res, next) => {
  try {
    const updates = {};
    const allowed = ['username', 'email', 'role', 'frozen', 'plan', 'planExpiresAt'];
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === req.params.id);
      if (!user) throw AppError.notFound('User not found');
      if (user.isOwner && ((updates.role && updates.role !== 'admin') || updates.frozen === true)) {
        throw AppError.forbidden('Platform owner account cannot be demoted or frozen');
      }
      const prevRole = user.role;
      Object.assign(user, updates);
      mockStore.saveStore();
      await logAdminActivity({
        action: updates.role && updates.role !== prevRole ? 'user_role_updated' : 'user_updated',
        category: 'users',
        targetType: 'user',
        targetId: user._id,
        targetTitle: user.username || user.email,
        actor: req.user,
        details: updates.role && updates.role !== prevRole
          ? `Changed role for ${user.username || user.email} from ${prevRole} to ${updates.role}`
          : `Updated account details for ${user.username || user.email}`
      });
      return res.json({ success: true, data: mockStore.sanitizeUser(user), requestId: req.requestId });
    }

    if (!isValidObjectId(req.params.id)) throw AppError.notFound('User not found');
    const existing = await User.findById(req.params.id).select('-password');
    if (!existing) throw AppError.notFound('User not found');
    if (existing.isOwner && ((updates.role && updates.role !== 'admin') || updates.frozen === true)) {
      throw AppError.forbidden('Platform owner account cannot be demoted or frozen');
    }
    const prevRole = existing.role;
    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select('-password');
    await logAdminActivity({
      action: updates.role && updates.role !== prevRole ? 'user_role_updated' : 'user_updated',
      category: 'users',
      targetType: 'user',
      targetId: user._id,
      targetTitle: user.username || user.email,
      actor: req.user,
      details: updates.role && updates.role !== prevRole
        ? `Changed role for ${user.username || user.email} from ${prevRole} to ${updates.role}`
        : `Updated account details for ${user.username || user.email}`
    });
    logger.info(`Admin updated user ${user._id}`);
    res.json({ success: true, data: user, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/freeze', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === req.params.id);
      if (!user) throw AppError.notFound('User not found');
      if (user.isOwner) throw AppError.forbidden('Platform owner account cannot be frozen');
      user.frozen = !user.frozen;
      mockStore.saveStore();
      await logAdminActivity({
        action: user.frozen ? 'user_frozen' : 'user_unfrozen',
        category: 'users',
        targetType: 'user',
        targetId: user._id,
        targetTitle: user.username || user.email,
        actor: req.user,
        details: `${user.frozen ? 'Froze' : 'Unfroze'} user account ${user.username || user.email}`
      });
      return res.json({ success: true, data: mockStore.sanitizeUser(user), requestId: req.requestId });
    }

    if (!isValidObjectId(req.params.id)) throw AppError.notFound('User not found');
    const user = await User.findById(req.params.id);
    if (!user) throw AppError.notFound('User not found');
    if (user.isOwner) throw AppError.forbidden('Platform owner account cannot be frozen');
    user.frozen = !user.frozen;
    await user.save();
    await logAdminActivity({
      action: user.frozen ? 'user_frozen' : 'user_unfrozen',
      category: 'users',
      targetType: 'user',
      targetId: user._id,
      targetTitle: user.username || user.email,
      actor: req.user,
      details: `${user.frozen ? 'Froze' : 'Unfroze'} user account ${user.username || user.email}`
    });
    logger.info(`User ${user._id} ${user.frozen ? 'frozen' : 'unfrozen'}`);
    res.json({ success: true, data: user, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:id', adminAuth, async (req, res, next) => {
  try {
    if (String(req.params.id) === String(req.user.id)) {
      throw AppError.badRequest('You cannot delete your own administrator account');
    }
    if (!isDBConnected()) {
      const idx = mockStore.users.findIndex(u => u._id === req.params.id);
      if (idx === -1) throw AppError.notFound('User not found');
      if (mockStore.users[idx].isOwner) throw AppError.forbidden('Platform owner account cannot be deleted');
      const removed = mockStore.users[idx];
      mockStore.users.splice(idx, 1);
      mockStore.saveStore();
      await logAdminActivity({
        action: 'user_deleted',
        category: 'users',
        targetType: 'user',
        targetId: removed._id,
        targetTitle: removed.username || removed.email,
        actor: req.user,
        details: `Deleted user ${removed.username || removed.email} (${removed.email})`
      });
      return res.json({ success: true, message: 'User deleted', requestId: req.requestId });
    }
    if (!isValidObjectId(req.params.id)) throw AppError.notFound('User not found');
    const existingTarget = await User.findById(req.params.id);
    if (!existingTarget) throw AppError.notFound('User not found');
    if (existingTarget.isOwner) throw AppError.forbidden('Platform owner account cannot be deleted');
    const removed = await User.findByIdAndDelete(req.params.id);
    if (!removed) throw AppError.notFound('User not found');
    await logAdminActivity({
      action: 'user_deleted',
      category: 'users',
      targetType: 'user',
      targetId: removed._id,
      targetTitle: removed.username || removed.email,
      actor: req.user,
      details: `Deleted user ${removed.username || removed.email} (${removed.email})`
    });
    logger.info('User deleted by admin', { userId: req.params.id });
    res.json({ success: true, message: 'User deleted', requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/stats', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const activeSongs = mockStore.getSongs();
      return res.json({
        success: true,
        data: {
          totalUsers: mockStore.users.length,
          totalSongs: activeSongs.filter(s => s.status === 'approved').length,
          totalPlays: mockStore.streamLogs.length,
          pendingSongs: activeSongs.filter(s => s.status === 'pending').length
        },
        requestId: req.requestId
      });
    }

    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const notDeleted = deletedObjectIds.length > 0 ? { _id: { $nin: deletedObjectIds } } : {};
    const [totalUsers, totalSongs, pendingSongs, streams] = await Promise.all([
      User.countDocuments(),
      Song.countDocuments({ status: 'approved', ...notDeleted }),
      Song.countDocuments({ status: 'pending', ...notDeleted }),
      StreamLog.countDocuments()
    ]);
    res.json({ success: true, data: { totalUsers, totalSongs, totalPlays: streams, pendingSongs }, requestId: req.requestId });
  } catch (err) {
    next(new AppError(err.message, 500));
  }
});

router.get('/users', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.json({ success: true, data: mockStore.users.map(u => mockStore.sanitizeUser(u)), requestId: req.requestId });
    }
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json({ success: true, data: users, requestId: req.requestId });
  } catch (err) {
    next(new AppError(err.message, 500));
  }
});

router.get('/songs', adminAuth, async (req, res, next) => {
  try {
    const { status } = req.query;
    if (!isDBConnected()) {
      const sorted = mockStore.getSongs().slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const songs = status ? sorted.filter(s => s.status === status) : sorted;
      return res.json({ success: true, data: songs, requestId: req.requestId });
    }
    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const query = status ? { status } : {};
    if (deletedObjectIds.length > 0) {
      query._id = { $nin: deletedObjectIds };
    }
    const songs = await Song.find(query).populate('artist', 'username email').sort({ createdAt: -1 });
    res.json({ success: true, data: songs, requestId: req.requestId });
  } catch (err) {
    next(new AppError(err.message, 500));
  }
});

router.post('/approve-song', adminAuth, async (req, res, next) => {
  try {
    const { songId } = req.body;
    if (!isDBConnected()) {
      const song = mockStore.findSongById(songId);
      if (!song) throw AppError.notFound('Song not found');
      song.status = 'approved';
      mockStore.saveStore();
      await logAdminActivity({
        action: 'song_approved',
        category: 'songs',
        targetType: 'song',
        targetId: song._id,
        targetTitle: song.title,
        actor: req.user,
        details: `Approved track "${song.title}" by ${song.artistName || 'Unknown Artist'}`
      });
      return res.json({ success: true, data: song, requestId: req.requestId });
    }
    if (!isValidObjectId(songId)) throw AppError.notFound('Song not found');
    const song = await Song.findByIdAndUpdate(songId, { status: 'approved' }, { new: true });
    if (!song) throw AppError.notFound('Song not found');
    await logAdminActivity({
      action: 'song_approved',
      category: 'songs',
      targetType: 'song',
      targetId: song._id,
      targetTitle: song.title,
      actor: req.user,
      details: `Approved track "${song.title}" by ${song.artistName || 'Unknown Artist'}`
    });
    logger.info('Song approved', { songId });
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.post('/approve-all-pending', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const pending = mockStore.songs.filter(s => s.status === 'pending');
      pending.forEach(s => { s.status = 'approved'; });
      if (pending.length > 0) {
        mockStore.saveStore();
        await logAdminActivity({
          action: 'songs_bulk_approved',
          category: 'songs',
          targetType: 'song',
          targetId: 'bulk',
          targetTitle: `${pending.length} pending tracks`,
          actor: req.user,
          details: `Approved all ${pending.length} pending ${pending.length === 1 ? 'track' : 'tracks'}: ${pending.map(s => s.title).slice(0, 5).join(', ')}`
        });
      }
      return res.json({ success: true, approvedCount: pending.length, data: pending, requestId: req.requestId });
    }
    const result = await Song.updateMany({ status: 'pending' }, { $set: { status: 'approved' } });
    const count = result.modifiedCount || 0;
    if (count > 0) {
      await logAdminActivity({
        action: 'songs_bulk_approved',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${count} pending tracks`,
        actor: req.user,
        details: `Bulk-approved ${count} pending ${count === 1 ? 'track' : 'tracks'}`
      });
    }
    logger.info('Approved all pending songs', { modifiedCount: count });
    res.json({ success: true, approvedCount: count, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.post('/approve-songs', adminAuth, async (req, res, next) => {
  try {
    const rawIds = Array.isArray(req.body?.songIds) ? req.body.songIds : [];
    const ids = Array.from(new Set(rawIds.map(id => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) throw AppError.badRequest('Select at least one song to approve');

    if (!isDBConnected()) {
      const idSet = new Set(ids);
      const targets = mockStore.getSongs().filter(s => idSet.has(String(s._id)));
      targets.forEach(s => { s.status = 'approved'; });
      if (targets.length > 0) {
        mockStore.saveStore();
        await logAdminActivity({
          action: 'songs_bulk_approved',
          category: 'songs',
          targetType: 'song',
          targetId: 'bulk',
          targetTitle: `${targets.length} selected tracks`,
          actor: req.user,
          details: `Bulk-approved ${targets.length} ${targets.length === 1 ? 'track' : 'tracks'}: ${targets.map(s => s.title).slice(0, 5).join(', ')}`
        });
      }
      return res.json({ success: true, approvedCount: targets.length, data: targets, requestId: req.requestId });
    }

    const objectIds = ids.filter((id) => isValidObjectId(id));
    const targets = objectIds.length > 0 ? await Song.find({ _id: { $in: objectIds } }) : [];
    if (objectIds.length > 0) {
      await Song.updateMany({ _id: { $in: objectIds } }, { $set: { status: 'approved' } });
    }
    if (targets.length > 0) {
      await logAdminActivity({
        action: 'songs_bulk_approved',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${targets.length} selected tracks`,
        actor: req.user,
        details: `Bulk-approved ${targets.length} ${targets.length === 1 ? 'track' : 'tracks'}: ${targets.map(s => s.title).slice(0, 5).join(', ')}`
      });
    }
    res.json({ success: true, approvedCount: targets.length, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.post('/reject-songs', adminAuth, async (req, res, next) => {
  try {
    const rawIds = Array.isArray(req.body?.songIds) ? req.body.songIds : [];
    const reason = req.body?.reason ? String(req.body.reason).trim() : '';
    const ids = Array.from(new Set(rawIds.map(id => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) throw AppError.badRequest('Select at least one song to reject');

    if (!isDBConnected()) {
      const idSet = new Set(ids);
      const targets = mockStore.getSongs().filter(s => idSet.has(String(s._id)));
      targets.forEach(s => { s.status = 'rejected'; });
      if (targets.length > 0) {
        mockStore.saveStore();
        await logAdminActivity({
          action: 'songs_bulk_rejected',
          category: 'songs',
          targetType: 'song',
          targetId: 'bulk',
          targetTitle: `${targets.length} selected tracks`,
          actor: req.user,
          details: `Bulk-rejected ${targets.length} ${targets.length === 1 ? 'track' : 'tracks'}: ${targets.map(s => s.title).slice(0, 5).join(', ')}${reason ? ` (${reason})` : ''}`
        });
      }
      return res.json({ success: true, rejectedCount: targets.length, data: targets, requestId: req.requestId });
    }

    const objectIds = ids.filter((id) => isValidObjectId(id));
    const targets = objectIds.length > 0 ? await Song.find({ _id: { $in: objectIds } }) : [];
    if (objectIds.length > 0) {
      await Song.updateMany({ _id: { $in: objectIds } }, { $set: { status: 'rejected' } });
    }
    if (targets.length > 0) {
      await logAdminActivity({
        action: 'songs_bulk_rejected',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${targets.length} selected tracks`,
        actor: req.user,
        details: `Bulk-rejected ${targets.length} ${targets.length === 1 ? 'track' : 'tracks'}: ${targets.map(s => s.title).slice(0, 5).join(', ')}${reason ? ` (${reason})` : ''}`
      });
    }
    res.json({ success: true, rejectedCount: targets.length, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.post('/delete-songs', adminAuth, async (req, res, next) => {
  try {
    const rawIds = Array.isArray(req.body?.songIds) ? req.body.songIds : [];
    const ids = Array.from(new Set(rawIds.map(id => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) throw AppError.badRequest('Select at least one song to delete');

    if (!isDBConnected()) {
      const { removedSongs, deletedIds } = mockStore.deleteSongsPermanently(ids);
      const deletedTombstoneToken = attachTombstoneCookie(req, res, [
        ...mockStore.getAllDeletedSongIds(),
        ...deletedIds
      ]);
      if (removedSongs.length > 0) {
        await logAdminActivity({
          action: 'songs_bulk_deleted',
          category: 'songs',
          targetType: 'song',
          targetId: 'bulk',
          targetTitle: `${removedSongs.length} selected tracks`,
          actor: req.user,
          details: `Bulk-deleted ${removedSongs.length} ${removedSongs.length === 1 ? 'track' : 'tracks'}: ${removedSongs.map(s => s.title).slice(0, 5).join(', ')}`
        });
      }
      return res.json({
        success: true,
        deletedCount: Math.max(removedSongs.length, deletedIds.length),
        deletedIds,
        deletedTombstoneToken,
        requestId: req.requestId
      });
    }

    const objectIds = ids.filter((id) => isValidObjectId(id));
    const targets = objectIds.length > 0 ? await Song.find({ _id: { $in: objectIds } }) : [];
    const result = objectIds.length > 0 ? await Song.deleteMany({ _id: { $in: objectIds } }) : { deletedCount: 0 };
    const deletedCount = result.deletedCount || targets.length;
    mockStore.deleteSongsPermanently(ids);
    await recordDeletedSongIdsInDB(ids);
    await cleanupMongoDeletedSongFiles(targets);
    const { deletedStrings } = await getDeletedSongFilterInDB(req);
    const deletedTombstoneToken = attachTombstoneCookie(req, res, [...deletedStrings, ...ids]);
    if (deletedCount > 0 || ids.length > 0) {
      await logAdminActivity({
        action: 'songs_bulk_deleted',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${deletedCount || ids.length} selected tracks`,
        actor: req.user,
        details: targets.length > 0
          ? `Bulk-deleted ${deletedCount} ${deletedCount === 1 ? 'track' : 'tracks'}: ${targets.map(s => s.title).slice(0, 5).join(', ')}`
          : `Bulk-deleted ${ids.length} track(s): ${ids.slice(0, 5).join(', ')}`
      });
    }
    res.json({
      success: true,
      deletedCount: Math.max(deletedCount, ids.length),
      deletedIds: ids,
      deletedTombstoneToken,
      requestId: req.requestId
    });
  } catch (err) { next(err); }
});

router.post('/reject-song', adminAuth, async (req, res, next) => {
  try {
    const { songId, reason } = req.body;
    if (!isDBConnected()) {
      const song = mockStore.findSongById(songId);
      if (!song) throw AppError.notFound('Song not found');
      song.status = 'rejected';
      mockStore.saveStore();
      await logAdminActivity({
        action: 'song_rejected',
        category: 'songs',
        targetType: 'song',
        targetId: song._id,
        targetTitle: song.title,
        actor: req.user,
        details: `Rejected track "${song.title}" by ${song.artistName || 'Unknown Artist'}${reason ? ` (${reason})` : ''}`
      });
      return res.json({ success: true, data: song, requestId: req.requestId });
    }
    if (!isValidObjectId(songId)) throw AppError.notFound('Song not found');
    const song = await Song.findByIdAndUpdate(songId, { status: 'rejected' }, { new: true });
    if (!song) throw AppError.notFound('Song not found');
    await logAdminActivity({
      action: 'song_rejected',
      category: 'songs',
      targetType: 'song',
      targetId: song._id,
      targetTitle: song.title,
      actor: req.user,
      details: `Rejected track "${song.title}" by ${song.artistName || 'Unknown Artist'}${reason ? ` (${reason})` : ''}`
    });
    logger.info('Song rejected', { songId });
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.put('/songs/:id', adminAuth, async (req, res, next) => {
  try {
    const updates = {};
    ['title', 'artistName', 'genre', 'album', 'status', 'mediaType', 'description', 'showName', 'category'].forEach((field) => {
      if (req.body[field] !== undefined) updates[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : req.body[field];
    });
    if (req.body.episodeNumber !== undefined && !Number.isNaN(Number(req.body.episodeNumber))) {
      updates.episodeNumber = Math.max(1, Number(req.body.episodeNumber));
    }
    if (updates.mediaType && !['audio', 'video', 'podcast'].includes(updates.mediaType)) {
      throw AppError.badRequest('Invalid mediaType');
    }
    if (updates.status && !['pending', 'approved', 'rejected'].includes(updates.status)) {
      throw AppError.badRequest('Invalid song status');
    }

    if (!isDBConnected()) {
      const song = mockStore.findSongById(req.params.id);
      if (!song) throw AppError.notFound('Song not found');
      Object.assign(song, updates);
      mockStore.saveStore();
      await logAdminActivity({
        action: 'song_updated',
        category: 'songs',
        targetType: 'song',
        targetId: song._id,
        targetTitle: song.title,
        actor: req.user,
        details: `Updated metadata/status for "${song.title}"`
      });
      return res.json({ success: true, data: song, requestId: req.requestId });
    }
    if (!isValidObjectId(req.params.id)) throw AppError.notFound('Song not found');
    const song = await Song.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!song) throw AppError.notFound('Song not found');
    await logAdminActivity({
      action: 'song_updated',
      category: 'songs',
      targetType: 'song',
      targetId: song._id,
      targetTitle: song.title,
      actor: req.user,
      details: `Updated metadata/status for "${song.title}"`
    });
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.delete('/songs/:id', adminAuth, async (req, res, next) => {
  try {
    const songId = String(req.params.id || '').trim();
    if (!songId) throw AppError.badRequest('Song ID is required');
    if (!isDBConnected()) {
      const existing = mockStore.songs.find(s => String(s._id) === songId);
      const { deletedIds } = mockStore.deleteSongsPermanently([songId]);
      const deletedTombstoneToken = attachTombstoneCookie(req, res, [
        ...mockStore.getAllDeletedSongIds(),
        ...deletedIds
      ]);
      await logAdminActivity({
        action: 'song_deleted',
        category: 'songs',
        targetType: 'song',
        targetId: existing?._id || songId,
        targetTitle: existing?.title || songId,
        actor: req.user,
        details: existing
          ? `Deleted track "${existing.title}" by ${existing.artistName || 'Unknown Artist'}`
          : `Deleted track ID "${songId}"`
      });
      return res.json({
        success: true,
        message: 'Song deleted permanently.',
        deletedIds: [songId],
        deletedTombstoneToken,
        requestId: req.requestId
      });
    }

    const song = isValidObjectId(songId) ? await Song.findByIdAndDelete(songId) : null;
    mockStore.deleteSongsPermanently([songId]);
    await recordDeletedSongIdsInDB([songId]);
    if (song) {
      await cleanupMongoDeletedSongFiles([song]);
    }
    const { deletedStrings } = await getDeletedSongFilterInDB(req);
    const deletedTombstoneToken = attachTombstoneCookie(req, res, [...deletedStrings, songId]);
    await logAdminActivity({
      action: 'song_deleted',
      category: 'songs',
      targetType: 'song',
      targetId: song?._id || songId,
      targetTitle: song?.title || songId,
      actor: req.user,
      details: song
        ? `Deleted track "${song.title}" by ${song.artistName || 'Unknown Artist'}`
        : `Deleted track ID "${songId}"`
    });
    logger.info('Song deleted', { songId });
    res.json({
      success: true,
      message: 'Song deleted permanently.',
      deletedIds: [songId],
      deletedTombstoneToken,
      requestId: req.requestId
    });
  } catch (err) { next(err); }
});

router.get('/activity-logs', adminAuth, async (req, res, next) => {
  try {
    const { category } = req.query;
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    if (!isDBConnected()) {
      const items = category && category !== 'all'
        ? mockStore.activityLogs.filter(l => l.category === category)
        : mockStore.activityLogs;
      return res.json({ success: true, data: items.slice(0, limit), requestId: req.requestId });
    }
    const query = category && category !== 'all' ? { category } : {};
    const logs = await ActivityLog.find(query).sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ success: true, data: logs, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.get('/public-settings', async (req, res, next) => {
  try {
    const settings = await getCurrentSettings();
    res.json({
      success: true,
      data: {
        siteName: settings.siteName || 'SmartPlay',
        announcementBanner: settings.announcementBanner || '',
        allowRegistration: settings.allowRegistration !== false,
        allowUploads: settings.allowUploads !== false,
        autoApproveSongs: Boolean(settings.autoApproveSongs),
        maintenanceMode: Boolean(settings.maintenanceMode),
        streamRate: Number(settings.streamRate ?? 0.004),
        downloadRate: Number(settings.downloadRate ?? 0.5),
        maxUploadSizeMB: Number(settings.maxUploadSizeMB ?? 50),
        updatedAt: settings.updatedAt
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

router.get('/settings', adminAuth, async (req, res, next) => {
  try {
    const settings = await getCurrentSettings();
    res.json({ success: true, data: settings, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', adminAuth, async (req, res, next) => {
  try {
    const updates = req.body || {};
    if (!isDBConnected()) {
      const updated = mockStore.updateAppSettings(updates);
      await logAdminActivity({
        action: 'settings_updated',
        category: 'settings',
        targetType: 'settings',
        targetId: 'global',
        targetTitle: 'Platform Settings',
        actor: req.user,
        details: `Updated settings (site: "${updated.siteName}", uploads: ${updated.allowUploads ? 'on' : 'off'}, autoApprove: ${updated.autoApproveSongs ? 'on' : 'off'}, maintenance: ${updated.maintenanceMode ? 'on' : 'off'})`
      });
      return res.json({ success: true, data: updated, requestId: req.requestId });
    }

    const sanitized = {};
    if (typeof updates.siteName === 'string' && updates.siteName.trim()) sanitized.siteName = updates.siteName.trim().slice(0, 60);
    if (typeof updates.announcementBanner === 'string') sanitized.announcementBanner = updates.announcementBanner.trim().slice(0, 240);
    if (typeof updates.allowRegistration === 'boolean') sanitized.allowRegistration = updates.allowRegistration;
    if (typeof updates.allowUploads === 'boolean') sanitized.allowUploads = updates.allowUploads;
    if (typeof updates.autoApproveSongs === 'boolean') sanitized.autoApproveSongs = updates.autoApproveSongs;
    if (typeof updates.maintenanceMode === 'boolean') sanitized.maintenanceMode = updates.maintenanceMode;
    if (updates.streamRate !== undefined && !Number.isNaN(Number(updates.streamRate))) sanitized.streamRate = Math.max(0, Number(updates.streamRate));
    if (updates.downloadRate !== undefined && !Number.isNaN(Number(updates.downloadRate))) sanitized.downloadRate = Math.max(0, Number(updates.downloadRate));
    if (updates.maxUploadSizeMB !== undefined && !Number.isNaN(Number(updates.maxUploadSizeMB))) {
      sanitized.maxUploadSizeMB = Math.max(1, Math.min(200, Math.round(Number(updates.maxUploadSizeMB))));
    }
    sanitized.updatedAt = new Date();

    const updated = await AppSetting.findOneAndUpdate(
      { key: 'global' },
      { $set: sanitized },
      { new: true, upsert: true }
    ).lean();

    await logAdminActivity({
      action: 'settings_updated',
      category: 'settings',
      targetType: 'settings',
      targetId: 'global',
      targetTitle: 'Platform Settings',
      actor: req.user,
      details: `Updated settings (site: "${updated.siteName}", uploads: ${updated.allowUploads ? 'on' : 'off'}, autoApprove: ${updated.autoApproveSongs ? 'on' : 'off'}, maintenance: ${updated.maintenanceMode ? 'on' : 'off'})`
    });
    res.json({ success: true, data: updated, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

module.exports = router;