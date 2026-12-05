const express = require('express');
const router = express.Router();
const { AppError, logger, isDBConnected } = require('@smartplay/shared');
const Song = require('../../../../database/models/Song');
const User = require('../../../../database/models/User');
const StreamLog = require('../../../../database/models/StreamLog');
const mockStore = require('../../../../database/mockStore');
const jwt = require('jsonwebtoken');

function verifyRequestToken(req) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) throw AppError.unauthorized('Login required');
  try {
    return jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
  } catch {
    throw AppError.unauthorized('Invalid or expired session. Please log in again.');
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

router.post('/promote-me', async (req, res, next) => {
  try {
    const decoded = verifyRequestToken(req);

    if (!isDBConnected()) {
      const user = mockStore.users.find(u => u._id === decoded.id || (decoded.email && u.email.toLowerCase() === decoded.email.toLowerCase()));
      if (!user) throw AppError.notFound('User not found');
      user.role = 'admin';
      return res.json({ success: true, message: 'You are now an admin', data: mockStore.sanitizeUser(user) });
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

router.get('/dashboard', async (req, res, next) => {
  try {
    const decoded = verifyRequestToken(req);

    if (!isDBConnected()) {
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
            song: mockStore.songs.find(s => s._id === l.song) || null
          }));
        dashboardData.plan = user.plan;
      } else if (user.role === 'artist') {
        const mySongs = mockStore.songs.filter(s => s.artist === user._id);
        dashboardData.mySongs = mySongs;
        dashboardData.totalPlays = mySongs.reduce((acc, s) => acc + (s.plays || 0), 0);
        dashboardData.totalEarnings = user.totalEarnings || 0;
        dashboardData.pendingSongs = mySongs.filter(s => s.status === 'pending').length;
      } else if (user.role === 'admin') {
        const approvedSongs = mockStore.songs.filter(s => s.status === 'approved').length;
        const pendingSongs = mockStore.songs.filter(s => s.status === 'pending').length;
        const totalStreams = mockStore.songs.reduce((acc, s) => acc + (s.plays || 0), 0);
        const totalDownloads = mockStore.songs.reduce((acc, s) => acc + (s.downloads || 0), 0);
        const totalRevenue = mockStore.songs.reduce((acc, s) => acc + (s.revenue || 0), 0);

        const artistMap = new Map();
        mockStore.songs.forEach(s => {
          const name = s.artistName || 'Unknown Artist';
          artistMap.set(name, (artistMap.get(name) || 0) + (s.plays || 0));
        });
        const topArtists = Array.from(artistMap.entries())
          .map(([artistName, streams]) => ({ artistName, streams }))
          .sort((a, b) => b.streams - a.streams)
          .slice(0, 5);

        const genreMap = new Map();
        mockStore.songs.filter(s => s.status === 'approved').forEach(s => {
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
          totalRevenue
        };
        dashboardData.topArtists = topArtists;
        dashboardData.genreStats = Array.from(genreMap.values()).sort((a, b) => b.count - a.count).slice(0, 5);
        dashboardData.recentActivity = mockStore.streamLogs.slice(-20).reverse().map(l => ({
          ...l,
          song: mockStore.songs.find(s => s._id === l.song) || null,
          user: mockStore.users.find(u => u._id === l.user) ? { username: mockStore.users.find(u => u._id === l.user).username } : null
        }));
        dashboardData.allUsers = mockStore.users.map(u => mockStore.sanitizeUser(u));
        dashboardData.pendingList = mockStore.songs.filter(s => s.status === 'pending');
        dashboardData.allSongs = mockStore.songs.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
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
      dashboardData.allSongs = await Song.find().populate('artist', 'username email').sort({ createdAt: -1 });
      dashboardData.pendingList = dashboardData.allSongs.filter(s => s.status === 'pending');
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
      Object.assign(user, updates);
      return res.json({ success: true, data: mockStore.sanitizeUser(user), requestId: req.requestId });
    }

    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true }).select('-password');
    if (!user) throw AppError.notFound('User not found');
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
      user.frozen = !user.frozen;
      return res.json({ success: true, data: mockStore.sanitizeUser(user), requestId: req.requestId });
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

router.get('/stats', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      return res.json({
        success: true,
        data: {
          totalUsers: mockStore.users.length,
          totalSongs: mockStore.songs.filter(s => s.status === 'approved').length,
          totalPlays: mockStore.streamLogs.length,
          pendingSongs: mockStore.songs.filter(s => s.status === 'pending').length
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
      const songs = status ? mockStore.songs.filter(s => s.status === status) : mockStore.songs;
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
      const song = mockStore.songs.find(s => s._id === songId);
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

router.post('/approve-all-pending', adminAuth, async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const pending = mockStore.songs.filter(s => s.status === 'pending');
      pending.forEach(s => { s.status = 'approved'; });
      return res.json({ success: true, approvedCount: pending.length, data: pending, requestId: req.requestId });
    }
    const result = await Song.updateMany({ status: 'pending' }, { $set: { status: 'approved' } });
    logger.info('Approved all pending songs', { modifiedCount: result.modifiedCount });
    res.json({ success: true, approvedCount: result.modifiedCount || 0, requestId: req.requestId });
  } catch (err) { next(err); }
});

router.post('/reject-song', adminAuth, async (req, res, next) => {
  try {
    const { songId } = req.body;
    if (!isDBConnected()) {
      const song = mockStore.songs.find(s => s._id === songId);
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
      const idx = mockStore.songs.findIndex(s => s._id === req.params.id);
      if (idx === -1) throw AppError.notFound('Song not found');
      mockStore.songs.splice(idx, 1);
      return res.json({ success: true, message: 'Song deleted', requestId: req.requestId });
    }
    const song = await Song.findByIdAndDelete(req.params.id);
    if (!song) throw AppError.notFound('Song not found');
    logger.info('Song deleted', { songId: req.params.id });
    res.json({ success: true, message: 'Song deleted', requestId: req.requestId });
  } catch (err) { next(err); }
});

module.exports = router;