const express = require('express');
const router = express.Router();
const { AppError, logger, isDBConnected, memoryStore } = require('@smartplay/shared');
const Song = require('../../../../database/models/Song');
const User = require('../../../../database/models/User');
const StreamLog = require('../../../../database/models/StreamLog');
const jwt = require('jsonwebtoken');

function adminAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) throw AppError.unauthorized('Login required');
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    if (decoded.role !== 'admin') throw AppError.forbidden('Admin only');
    req.user = decoded;
    next();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.unauthorized('Invalid token');
  }
}

router.post('/promote-me', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) throw AppError.unauthorized('Login required');
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');

    if (!isDBConnected()) {
      const user = memoryStore.users.find(u => u._id === decoded.id);
      if (!user) throw AppError.notFound('User not found');
      user.role = 'admin';
      return res.json({ success: true, message: 'You are now an admin', data: memoryStore.hydrateUser(user) });
    }

    const user = await User.findById(decoded.id);
    if (!user) throw AppError.notFound('User not found');

    user.role = 'admin';
    await user.save();

    logger.info(`User ${user.email} promoted to admin`);
    res.json({ success: true, message: 'You are now an admin', data: user });
  } catch (err) {
    next(err);
  }
});

// Role-based dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) throw AppError.unauthorized('Login required');
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');

    if (!isDBConnected()) {
      const rawUser = memoryStore.users.find(u => u._id === decoded.id);
      if (!rawUser) throw AppError.notFound('User not found');
      const user = memoryStore.hydrateUser(rawUser);
      const dashboardData = { user };

      if (user.role === 'listener') {
        const recentStreams = memoryStore.streamLogs
          .filter(l => l.user === user._id)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, 10)
          .map(l => ({ ...l, song: memoryStore.songs.find(s => s._id === l.song) || null }));
        dashboardData.recentStreams = recentStreams;
        dashboardData.plan = user.plan;
      } else if (user.role === 'artist') {
        const mySongs = memoryStore.songs.filter(s => s.artist === user._id);
        dashboardData.mySongs = mySongs;
        dashboardData.totalPlays = mySongs.reduce((sum, s) => sum + (s.plays || 0), 0);
        dashboardData.totalEarnings = user.totalEarnings || 0;
        dashboardData.pendingSongs = mySongs.filter(s => s.status === 'pending').length;
      } else if (user.role === 'admin') {
        const approvedSongs = memoryStore.songs.filter(s => s.status === 'approved').length;
        const pendingSongs = memoryStore.songs.filter(s => s.status === 'pending').length;
        const totalStreams = memoryStore.streamLogs.filter(l => l.type === 'stream').length;
        const totalDownloads = memoryStore.streamLogs.filter(l => l.type === 'download').length;
        const totalRevenue = memoryStore.songs.reduce((sum, s) => sum + (s.revenue || 0), 0);

        dashboardData.stats = {
          totalUsers: memoryStore.users.length,
          approvedSongs,
          pendingSongs,
          totalStreams,
          totalDownloads,
          totalRevenue
        };
        dashboardData.topArtists = [];
        dashboardData.genreStats = [];
        dashboardData.recentActivity = memoryStore.streamLogs.slice(0, 20);
        dashboardData.allUsers = memoryStore.users.map(memoryStore.hydrateUser);
      }

      return res.json({ success: true, data: dashboardData, requestId: req.requestId });
    }

    const user = await User.findById(decoded.id).populate('plan').select('-password');
    if (!user) throw AppError.notFound('User not found');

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
        Song.find({ artist: user._id }).sort({ createdAt: -1 }),
        StreamLog.countDocuments({ artist: user._id, type: 'stream' }),
        Song.countDocuments({ artist: user._id, status: 'pending' })
      ]);
      dashboardData.mySongs = mySongs;
      dashboardData.totalPlays = totalPlays;
      dashboardData.totalEarnings = user.totalEarnings;
      dashboardData.pendingSongs = pendingCount;
    } else if (user.role === 'admin') {
      const totalUsers = await User.countDocuments();
      const approvedSongs = await Song.countDocuments({ status: 'approved' });
      const pendingSongs = await Song.countDocuments({ status: 'pending' });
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
        { $match: { status: 'approved' } },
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

      dashboardData.stats = {
        totalUsers,
        approvedSongs,
        pendingSongs,
        totalStreams,
        totalDownloads,
        totalRevenue
      };
      dashboardData.topArtists = topArtists;
      dashboardData.genreStats = genreStats;
      dashboardData.recentActivity = recentActivity;
      dashboardData.allUsers = await User.find().select('-password');
    }

    res.json({ success: true, data: dashboardData, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Admin: edit user
router.put('/users/:id', adminAuth, async (req, res, next) => {
  try {
    const updates = {};
    const allowed = ['username', 'email', 'role', 'frozen', 'plan', 'planExpiresAt'];
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    if (!isDBConnected()) {
      const user = memoryStore.users.find(u => u._id === req.params.id);
      if (!user) throw AppError.notFound('User not found');
      Object.assign(user, updates);
      return res.json({ success: true, data: memoryStore.hydrateUser(user), requestId: req.requestId });
    }

    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select('-password');
    if (!user) throw AppError.notFound('User not found');
    logger.info(`Admin updated user ${user._id}`);
    res.json({ success: true, data: user, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Admin: freeze/unfreeze user
router.post('/users/:id/freeze', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const user = memoryStore.users.find(u => u._id === req.params.id);
      if (!user) throw AppError.notFound('User not found');
      user.frozen = !user.frozen;
      return res.json({ success: true, data: memoryStore.hydrateUser(user), requestId: req.requestId });
    }

    const user = await User.findById(req.params.id);
    if (!user) throw AppError.notFound('User not found');
    user.frozen = !user.frozen;
    await user.save();
    logger.info(`User ${user._id} ${user.frozen ? 'frozen' : 'unfrozen'}`);
    res.json({ success: true, data: user, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// Stats (quick view)
router.get('/stats', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.json({
        success: true,
        data: {
          totalUsers: memoryStore.users.length,
          totalSongs: memoryStore.songs.filter(s => s.status === 'approved').length,
          totalPlays: memoryStore.streamLogs.length,
          pendingSongs: memoryStore.songs.filter(s => s.status === 'pending').length
        },
        requestId: req.requestId
      });
    }

    const [totalUsers, totalSongs, pendingSongs, streams] = await Promise.all([
      User.countDocuments(),
      Song.countDocuments({ status: 'approved' }),
      Song.countDocuments({ status: 'pending' }),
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
      return res.json({ success: true, data: memoryStore.users.map(memoryStore.hydrateUser), requestId: req.requestId });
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
      const songs = status ? memoryStore.songs.filter(s => s.status === status) : memoryStore.songs;
      return res.json({ success: true, data: songs, requestId: req.requestId });
    }
    const query = status ? { status } : {};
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
      const song = memoryStore.songs.find(s => s._id === songId);
      if (!song) throw AppError.notFound('Song not found');
      song.status = 'approved';
      return res.json({ success: true, data: song, requestId: req.requestId });
    }
    const song = await Song.findByIdAndUpdate(songId, { status: 'approved' }, { new: true });
    if (!song) throw AppError.notFound('Song not found');
    logger.info('Song approved', { songId });
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.post('/reject-song', adminAuth, async (req, res, next) => {
  try {
    const { songId } = req.body;
    if (!isDBConnected()) {
      const song = memoryStore.songs.find(s => s._id === songId);
      if (!song) throw AppError.notFound('Song not found');
      song.status = 'rejected';
      return res.json({ success: true, data: song, requestId: req.requestId });
    }
    const song = await Song.findByIdAndUpdate(songId, { status: 'rejected' }, { new: true });
    if (!song) throw AppError.notFound('Song not found');
    logger.info('Song rejected', { songId });
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.delete('/songs/:id', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const idx = memoryStore.songs.findIndex(s => s._id === req.params.id);
      if (idx === -1) throw AppError.notFound('Song not found');
      memoryStore.songs.splice(idx, 1);
      return res.json({ success: true, message: 'Song deleted', requestId: req.requestId });
    }
    const song = await Song.findByIdAndDelete(req.params.id);
    if (!song) throw AppError.notFound('Song not found');
    logger.info('Song deleted', { songId: req.params.id });
    res.json({ success: true, message: 'Song deleted', requestId: req.requestId });
  } catch (err) { next(err); }
});

module.exports = router;