const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { AppError, logger, isDBConnected } = require('@smartplay/shared');
const upload = require('../middleware/upload');
const Song = require('../../../../database/models/Song');
const StreamLog = require('../../../../database/models/StreamLog');
const User = require('../../../../database/models/User');
const ActivityLog = require('../../../../database/models/ActivityLog');
const AppSetting = require('../../../../database/models/AppSetting');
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
  const deletedSet = new Set(combined);
  const deletedObjectIds = combined
    .filter((id) => isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  return { deletedStrings: combined, deletedSet, deletedObjectIds };
}

async function getSettings() {
  if (!isDBConnected()) return mockStore.appSettings;
  const doc = await AppSetting.findOne({ key: 'global' }).lean();
  return doc || mockStore.appSettings;
}

router.options('/stream/:id', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'range, x-request-id, authorization');
  res.sendStatus(204);
});

router.options('/download/:id', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'range, x-request-id, authorization');
  res.sendStatus(204);
});

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '') || req.query.token;
  if (!token) return next();
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
  } catch (e) {}
  next();
}

function canAccessSong(song, reqUser) {
  if (!song) return false;
  if (song.status === 'approved') return true;
  if (!reqUser) return false;
  if (reqUser.role === 'admin') return true;
  const userId = String(reqUser.id || reqUser._id || '');
  const songArtistId = String(song.artist?._id || song.artist || '');
  if (userId && songArtistId && userId === songArtistId) return true;
  if (reqUser.email && song.artistEmail && reqUser.email.toLowerCase() === song.artistEmail.toLowerCase()) return true;
  if (reqUser.email && song.artist?.email && reqUser.email.toLowerCase() === song.artist.email.toLowerCase()) return true;
  return false;
}

const MIME_MAP = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.opus': 'audio/opus',
  '.wma': 'audio/x-ms-wma',
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.ogv': 'video/ogg',
  '.3gp': 'video/3gpp'
};

const VIDEO_EXT_SET = new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.ogv', '.3gp']);

function getMediaMimeType(song, filePath = '') {
  const ext = path.extname(filePath || song?.fileUrl || '').toLowerCase();
  if (ext && MIME_MAP[ext]) {
    if (ext === '.webm' && song?.mediaType && song.mediaType !== 'video') {
      return 'audio/webm';
    }
    return MIME_MAP[ext];
  }
  if (song?.mimeType) return song.mimeType;
  return song?.mediaType === 'video' ? 'video/mp4' : 'audio/mpeg';
}

function getSafeExtension(song, filePath = '') {
  const ext = path.extname(filePath || song?.fileUrl || '').toLowerCase();
  if (ext && ext.length <= 6) return ext;
  const mime = (song?.mimeType || '').toLowerCase();
  if (mime.includes('mp4')) return '.mp4';
  if (mime.includes('quicktime')) return '.mov';
  if (mime.includes('webm')) return '.webm';
  if (mime.includes('wav')) return '.wav';
  if (mime.includes('ogg')) return '.ogg';
  if (mime.includes('flac')) return '.flac';
  return song?.mediaType === 'video' ? '.mp4' : '.mp3';
}

function detectMediaType(requestedType, uploadedFile) {
  const reqNorm = String(requestedType || '').trim().toLowerCase();
  if (reqNorm === 'podcast') return 'podcast';
  if (reqNorm === 'video') return 'video';
  const ext = path.extname(uploadedFile?.originalname || uploadedFile?.filename || '').toLowerCase();
  const mime = String(uploadedFile?.mimetype || '').toLowerCase();
  if (mime.startsWith('video/') || (VIDEO_EXT_SET.has(ext) && ext !== '.webm')) {
    return 'video';
  }
  if (ext === '.webm' && mime.startsWith('video/')) {
    return 'video';
  }
  return 'audio';
}

function resolveSafeUploadPath(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') return '';
  const rootDir = path.resolve(__dirname, '../../../../');
  const resolved = path.resolve(rootDir, fileUrl.replace(/^\/+/, ''));
  const uploadsRoot = path.resolve(rootDir, 'uploads');
  const assetsRoot = path.resolve(rootDir, 'public/assets');
  const tmpUploadsRoot = '/tmp/smartplay-uploads';
  if (
    resolved.startsWith(uploadsRoot + path.sep) ||
    resolved.startsWith(assetsRoot + path.sep) ||
    resolved.startsWith(tmpUploadsRoot + path.sep)
  ) {
    return resolved;
  }
  return '';
}

function isSongOwner(song, reqUser) {
  if (!song || !reqUser) return false;
  if (reqUser.role === 'admin') return true;
  const userId = String(reqUser.id || reqUser._id || '');
  const songArtistId = String(song.artist?._id || song.artist || '');
  if (userId && songArtistId && userId === songArtistId) return true;
  if (reqUser.email && song.artistEmail && reqUser.email.toLowerCase() === song.artistEmail.toLowerCase()) return true;
  if (reqUser.email && song.artist?.email && reqUser.email.toLowerCase() === song.artist.email.toLowerCase()) return true;
  return false;
}

function buildListeningStatsPayload(logs = [], songsById = new Map()) {
  const streamLogs = logs
    .filter((l) => (l.type || 'stream') === 'stream')
    .slice()
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  const genreCounts = new Map();
  const trackCounts = new Map();
  const artistCounts = new Map();
  let totalListeningSeconds = 0;

  const history = [];

  for (const log of streamLogs) {
    const rawSong = log.song && typeof log.song === 'object' && log.song._id
      ? log.song
      : songsById.get(String(log.song || log.songId || '')) || null;
    const songId = String(rawSong?._id || log.song || log.songId || '');
    const title = rawSong?.title || log.title || 'Unknown Track';
    const artistName = rawSong?.artistName || log.artistName || 'Unknown Artist';
    const genre = String(rawSong?.genre || log.genre || 'other').toLowerCase();
    const coverImage = rawSong?.coverImage || log.coverImage || '';
    const duration = Number(log.duration || rawSong?.duration || 180);
    const playedAt = log.createdAt || new Date().toISOString();

    totalListeningSeconds += duration;
    genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
    artistCounts.set(artistName, (artistCounts.get(artistName) || 0) + 1);

    if (songId && !mockStore.isSongDeleted(songId)) {
      const prev = trackCounts.get(songId) || {
        _id: songId,
        title,
        artistName,
        genre,
        coverImage,
        album: rawSong?.album || '',
        playCount: 0,
        lastPlayedAt: playedAt
      };
      prev.playCount += 1;
      if (new Date(playedAt) > new Date(prev.lastPlayedAt)) {
        prev.lastPlayedAt = playedAt;
      }
      trackCounts.set(songId, prev);
    }

    if (history.length < 50) {
      history.push({
        _id: String(log._id || `${songId}_${playedAt}`),
        songId,
        title,
        artistName,
        genre,
        coverImage,
        album: rawSong?.album || '',
        duration,
        playedAt,
        song: rawSong || { _id: songId, title, artistName, genre, coverImage }
      });
    }
  }

  const totalPlays = streamLogs.length;
  const favoriteGenres = Array.from(genreCounts.entries())
    .map(([genre, plays]) => ({
      genre,
      plays,
      percentage: totalPlays > 0 ? Math.round((plays / totalPlays) * 100) : 0
    }))
    .sort((a, b) => b.plays - a.plays);

  const topTracks = Array.from(trackCounts.values())
    .sort((a, b) => (b.playCount - a.playCount) || (new Date(b.lastPlayedAt) - new Date(a.lastPlayedAt)))
    .slice(0, 10);

  const topArtists = Array.from(artistCounts.entries())
    .map(([artistName, plays]) => ({ artistName, plays }))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 6);

  return {
    totalPlays,
    uniqueTracks: trackCounts.size,
    totalListeningSeconds,
    favoriteGenres,
    topTracks,
    topArtists,
    history
  };
}

router.use(authMiddleware);

// GET /songs/trending
router.get('/trending', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 10;
    const includePodcasts = req.query.includePodcasts === '1';
    if (!isDBConnected()) {
      const songs = mockStore.getSongs()
        .filter(s => s.status === 'approved' && (includePodcasts || s.mediaType !== 'podcast'))
        .slice()
        .sort((a, b) => (b.plays - a.plays) || (new Date(b.createdAt) - new Date(a.createdAt)))
        .slice(0, limit);
      return res.json({ success: true, data: songs });
    }
    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const query = includePodcasts ? { status: 'approved' } : { status: 'approved', mediaType: { $ne: 'podcast' } };
    if (deletedObjectIds.length > 0) query._id = { $nin: deletedObjectIds };
    const songs = await Song.find(query)
      .sort({ plays: -1, createdAt: -1 })
      .limit(limit);
    res.json({ success: true, data: songs });
  } catch (err) {
    next(err);
  }
});

// GET /songs/search
router.get('/search', async (req, res, next) => {
  try {
    const { q, mediaType } = req.query;
    if (!q) return res.json({ success: true, data: [] });
    const regex = new RegExp(q, 'i');
    if (!isDBConnected()) {
      const songs = mockStore.getSongs()
        .filter(s => {
          if (s.status !== 'approved') return false;
          if (mediaType && mediaType !== 'all' && (s.mediaType || 'audio') !== mediaType) return false;
          return regex.test(s.title) || regex.test(s.artistName || '') || regex.test(s.genre || '') || regex.test(s.showName || '');
        })
        .slice(0, 20);
      return res.json({ success: true, data: songs });
    }
    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const query = {
      status: 'approved',
      $or: [
        { title: regex },
        { artistName: regex },
        { genre: regex },
        { showName: regex }
      ]
    };
    if (deletedObjectIds.length > 0) query._id = { $nin: deletedObjectIds };
    if (mediaType && mediaType !== 'all') query.mediaType = mediaType;
    const songs = await Song.find(query).limit(20);
    res.json({ success: true, data: songs });
  } catch (err) {
    next(err);
  }
});

// GET /songs/charts
router.get('/charts', async (req, res, next) => {
  try {
    const includePodcasts = req.query.includePodcasts === '1';
    if (!isDBConnected()) {
      const songs = mockStore.getSongs()
        .filter(s => s.status === 'approved' && (includePodcasts || s.mediaType !== 'podcast'))
        .slice()
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 50);
      return res.json({ success: true, data: songs });
    }
    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const query = includePodcasts ? { status: 'approved' } : { status: 'approved', mediaType: { $ne: 'podcast' } };
    if (deletedObjectIds.length > 0) query._id = { $nin: deletedObjectIds };
    const songs = await Song.find(query)
      .sort({ plays: -1 })
      .limit(50);
    res.json({ success: true, data: songs });
  } catch (err) {
    next(err);
  }
});

// GET /songs/stream/:id
router.get('/stream/:id', async (req, res, next) => {
  try {
    let song;
    if (!isDBConnected()) {
      song = mockStore.findSongById(req.params.id);
      if (!canAccessSong(song, req.user)) throw AppError.notFound('Song not found');
    } else {
      const { deletedSet } = await getDeletedSongFilterInDB(req);
      if (!isValidObjectId(req.params.id) || deletedSet.has(String(req.params.id))) {
        throw AppError.notFound('Song not found');
      }
      song = await Song.findById(req.params.id).populate('artist', 'email');
      if (!canAccessSong(song, req.user)) throw AppError.notFound('Song not found');
    }

    const filePath = resolveSafeUploadPath(song.fileUrl);
    const hasFile = Boolean(filePath && fs.existsSync(filePath));
    const isSeededCdnAsset = Boolean(song.fileUrl && song.fileUrl.startsWith('/public/assets/aistudio/'));

    if (!hasFile && !isSeededCdnAsset && isDBConnected()) {
      throw AppError.notFound('Media file not found');
    }

    const settings = await getSettings();
    const streamRate = Number(settings?.streamRate ?? 0.004);

    if (!isDBConnected()) {
      song.plays += 1;
      song.revenue = Number((song.revenue + streamRate).toFixed(4));
      mockStore.streamLogs.push({
        _id: mockStore.genId(),
        user: req.user?.id || null,
        song: song._id,
        artist: song.artist,
        type: 'stream',
        revenue: streamRate,
        ip: req.ip,
        createdAt: new Date()
      });
      const artist = mockStore.users.find(u => u._id === song.artist);
      if (artist) {
        artist.totalStreams += 1;
        artist.totalEarnings = Number((artist.totalEarnings + streamRate).toFixed(4));
      }
      mockStore.saveStore();
    } else {
      song.plays += 1;
      song.revenue += streamRate;
      await song.save();

      await StreamLog.create({
        user: req.user?.id,
        song: song._id,
        artist: song.artist,
        type: 'stream',
        revenue: streamRate,
        ip: req.ip
      });

      await User.findByIdAndUpdate(song.artist, {
        $inc: { totalStreams: 1, totalEarnings: streamRate }
      });
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');

    if (process.env.VERCEL && isSeededCdnAsset) {
      return res.redirect(302, `/assets/aistudio/${path.basename(song.fileUrl)}`);
    }

    if (hasFile) {
      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const range = req.headers.range;
      const contentType = getMediaMimeType(song, filePath);
      res.setHeader('Content-Type', contentType);

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = Math.max(0, parseInt(parts[0], 10) || 0);
        const end = parts[1] ? Math.min(fileSize - 1, parseInt(parts[1], 10)) : fileSize - 1;
        if (start >= fileSize || end < start) {
          res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
          return res.end();
        }
        const chunksize = (end - start) + 1;
        const file = fs.createReadStream(filePath, { start, end });
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Content-Length': chunksize,
          'Content-Type': contentType
        });
        file.pipe(res);
      } else {
        res.writeHead(200, { 'Content-Length': fileSize, 'Content-Type': contentType });
        fs.createReadStream(filePath).pipe(res);
      }
    } else {
      const audioBuf = mockStore.getDemoAudioBuffer(song);
      const fileSize = audioBuf.length;
      const range = req.headers.range;
      res.setHeader('Content-Type', 'audio/wav');

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = Math.max(0, parseInt(parts[0], 10) || 0);
        const end = parts[1] ? Math.min(parseInt(parts[1], 10), fileSize - 1) : fileSize - 1;
        const chunk = audioBuf.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Content-Length': chunk.length
        });
        res.end(chunk);
      } else {
        res.writeHead(200, { 'Content-Length': fileSize });
        res.end(audioBuf);
      }
    }
  } catch (err) {
    next(err);
  }
});

// GET /songs/download/:id
router.get('/download/:id', async (req, res, next) => {
  try {
    let song;
    if (!isDBConnected()) {
      song = mockStore.findSongById(req.params.id);
      if (!canAccessSong(song, req.user)) throw AppError.notFound('Song not found');
    } else {
      const { deletedSet } = await getDeletedSongFilterInDB(req);
      if (!isValidObjectId(req.params.id) || deletedSet.has(String(req.params.id))) {
        throw AppError.notFound('Song not found');
      }
      song = await Song.findById(req.params.id).populate('artist', 'email');
      if (!canAccessSong(song, req.user)) throw AppError.notFound('Song not found');
    }

    const filePath = resolveSafeUploadPath(song.fileUrl);
    const hasFile = Boolean(filePath && fs.existsSync(filePath));
    const isSeededCdnAsset = Boolean(song.fileUrl && song.fileUrl.startsWith('/public/assets/aistudio/'));

    if (!hasFile && !isSeededCdnAsset && isDBConnected()) {
      throw AppError.notFound('Media file not found');
    }

    const settings = await getSettings();
    const downloadRate = Number(settings?.downloadRate ?? 0.50);

    if (!isDBConnected()) {
      song.downloads += 1;
      song.revenue = Number((song.revenue + downloadRate).toFixed(4));
      mockStore.streamLogs.push({
        _id: mockStore.genId(),
        user: req.user?.id || null,
        song: song._id,
        artist: song.artist,
        type: 'download',
        revenue: downloadRate,
        ip: req.ip,
        createdAt: new Date()
      });
      const artist = mockStore.users.find(u => u._id === song.artist);
      if (artist) {
        artist.totalDownloads += 1;
        artist.totalEarnings = Number((artist.totalEarnings + downloadRate).toFixed(4));
      }
      mockStore.saveStore();
    } else {
      song.downloads += 1;
      song.revenue += downloadRate;
      await song.save();

      await StreamLog.create({
        user: req.user?.id,
        song: song._id,
        artist: song.artist,
        type: 'download',
        revenue: downloadRate,
        ip: req.ip
      });

      await User.findByIdAndUpdate(song.artist, {
        $inc: { totalDownloads: 1, totalEarnings: downloadRate }
      });
    }

    if (process.env.VERCEL && isSeededCdnAsset) {
      return res.redirect(302, `/assets/aistudio/${path.basename(song.fileUrl)}`);
    }

    if (hasFile) {
      const safeName = (song.title || 'track').replace(/[^a-z0-9\-_\s()]/gi, '').trim() || 'track';
      const ext = getSafeExtension(song, filePath);
      res.download(filePath, `${safeName}${ext}`);
    } else {
      const audioBuf = mockStore.getDemoAudioBuffer(song);
      const safeName = (song.title || 'track').replace(/[^a-z0-9\-_\s()]/gi, '').trim() || 'track';
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}.wav"`);
      res.setHeader('Content-Length', audioBuf.length);
      res.send(audioBuf);
    }
  } catch (err) {
    next(err);
  }
});

// GET /songs — list approved media (supports ?mediaType=audio|video|podcast|all)
router.get('/', async (req, res, next) => {
  try {
    const { page = 1, limit = 50, genre, search, mediaType } = req.query;
    const p = parseInt(page, 10) || 1;
    const l = parseInt(limit, 10) || 50;

    if (!isDBConnected()) {
      let filtered = mockStore.getSongs().filter(s => s.status === 'approved');
      if (mediaType && mediaType !== 'all') {
        filtered = filtered.filter(s => (s.mediaType || 'audio') === mediaType);
      } else if (!mediaType) {
        filtered = filtered.filter(s => (s.mediaType || 'audio') !== 'podcast');
      }
      if (genre) filtered = filtered.filter(s => (s.genre || '').toLowerCase() === genre.toLowerCase());
      if (search) {
        const regex = new RegExp(search, 'i');
        filtered = filtered.filter(s => regex.test(s.title) || regex.test(s.artistName || '') || regex.test(s.showName || ''));
      }
      filtered = filtered.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const paged = filtered.slice((p - 1) * l, p * l);
      return res.json({
        success: true,
        data: paged,
        pagination: { page: p, limit: l, total: filtered.length },
        requestId: req.requestId
      });
    }

    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const query = { status: 'approved' };
    if (deletedObjectIds.length > 0) query._id = { $nin: deletedObjectIds };
    if (mediaType && mediaType !== 'all') {
      query.mediaType = mediaType;
    } else if (!mediaType) {
      query.mediaType = { $ne: 'podcast' };
    }
    if (genre) query.genre = genre;
    if (search) query.title = { $regex: search, $options: 'i' };

    const [songs, total] = await Promise.all([
      Song.find(query).populate('artist', 'username').sort({ createdAt: -1 }).skip((p - 1) * l).limit(l),
      Song.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: songs,
      pagination: { page: p, limit: l, total },
      requestId: req.requestId
    });
  } catch (err) {
    next(new AppError(err.message, 500));
  }
});

// GET /songs/deleted-ids — tombstone IDs of deleted songs so clients permanently purge local caches
router.get('/deleted-ids', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    if (!isDBConnected()) {
      const deletedIds = mockStore.getAllDeletedSongIds();
      const deletedTombstoneToken = attachTombstoneCookie(req, res, deletedIds);
      return res.json({
        success: true,
        data: deletedIds,
        deletedTombstoneToken,
        requestId: req.requestId
      });
    }
    const { deletedStrings } = await getDeletedSongFilterInDB(req);
    const deletedTombstoneToken = attachTombstoneCookie(req, res, deletedStrings);
    res.json({
      success: true,
      data: deletedStrings,
      deletedTombstoneToken,
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// GET /songs/history/me — user listening history & genre/play statistics
router.get('/history/me', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to view listening history');
    const userId = String(req.user.id || req.user._id || '');

    if (!isDBConnected()) {
      const songsById = new Map(mockStore.getSongs().map((s) => [String(s._id), s]));
      const userLogs = mockStore.streamLogs.filter((l) => String(l.user || '') === userId && (l.type || 'stream') === 'stream');
      return res.json({
        success: true,
        data: buildListeningStatsPayload(userLogs, songsById),
        requestId: req.requestId
      });
    }

    const userLogs = await StreamLog.find({ user: req.user.id, type: 'stream' })
      .sort({ createdAt: -1 })
      .limit(500)
      .populate('song')
      .lean();
    res.json({
      success: true,
      data: buildListeningStatsPayload(userLogs),
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// POST /songs/history/record — log cached/offline-resolved play event for authenticated user
router.post('/history/record', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to record history');
    const { songId, title, artistName, genre, duration } = req.body || {};
    if (!songId) throw AppError.badRequest('songId is required');

    if (!isDBConnected()) {
      const song = mockStore.findSongById(songId);
      const settings = await getSettings();
      const streamRate = Number(settings?.streamRate ?? 0.004);
      if (song) {
        song.plays = (song.plays || 0) + 1;
        song.revenue = Number(((song.revenue || 0) + streamRate).toFixed(4));
        const artist = mockStore.users.find((u) => u._id === song.artist);
        if (artist) {
          artist.totalStreams = (artist.totalStreams || 0) + 1;
          artist.totalEarnings = Number(((artist.totalEarnings || 0) + streamRate).toFixed(4));
        }
      }
      mockStore.streamLogs.push({
        _id: mockStore.genId(),
        user: req.user.id,
        song: song ? song._id : String(songId),
        artist: song?.artist || null,
        title: song?.title || title || 'Offline Track',
        artistName: song?.artistName || artistName || 'Unknown Artist',
        genre: song?.genre || genre || 'other',
        duration: Number(duration || song?.duration || 180),
        type: 'stream',
        revenue: song ? streamRate : 0,
        ip: req.ip,
        createdAt: new Date()
      });
      mockStore.saveStore();
      return res.status(201).json({ success: true, requestId: req.requestId });
    }

    const isObjId = /^[a-f\d]{24}$/i.test(String(songId));
    const song = isObjId ? await Song.findById(songId) : null;
    const settings = await getSettings();
    const streamRate = Number(settings?.streamRate ?? 0.004);
    if (song) {
      song.plays += 1;
      song.revenue += streamRate;
      await song.save();
      await User.findByIdAndUpdate(song.artist, { $inc: { totalStreams: 1, totalEarnings: streamRate } }).catch(() => {});
      await StreamLog.create({
        user: req.user.id,
        song: song._id,
        artist: song.artist,
        type: 'stream',
        duration: Number(duration || song.duration || 180),
        revenue: streamRate,
        ip: req.ip
      });
    }
    res.status(201).json({ success: true, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// DELETE /songs/history/me — clear user's listening history logs
router.delete('/history/me', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to clear listening history');
    const userId = String(req.user.id || req.user._id || '');

    if (!isDBConnected()) {
      for (let i = mockStore.streamLogs.length - 1; i >= 0; i -= 1) {
        if (String(mockStore.streamLogs[i].user || '') === userId && (mockStore.streamLogs[i].type || 'stream') === 'stream') {
          mockStore.streamLogs.splice(i, 1);
        }
      }
      mockStore.saveStore();
      return res.json({ success: true, requestId: req.requestId });
    }

    await StreamLog.deleteMany({ user: req.user.id, type: 'stream' });
    res.json({ success: true, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// GET /songs/my-submissions — artist's own uploaded tracks & approval status summary
router.get('/my-submissions', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to view your submissions');
    const userId = String(req.user.id || req.user._id || '');
    const emailLower = (req.user.email || '').toLowerCase();

    if (!isDBConnected()) {
      const dbUser = mockStore.users.find(
        (u) => String(u._id) === userId || (emailLower && (u.email || '').toLowerCase() === emailLower)
      );
      const mySongs = mockStore.getSongs()
        .filter((s) => {
          if (userId && String(s.artist || '') === userId) return true;
          if (emailLower && s.artistEmail && s.artistEmail.toLowerCase() === emailLower) return true;
          if (dbUser?.username && s.artistName && s.artistName.toLowerCase() === dbUser.username.toLowerCase()) return true;
          return false;
        })
        .slice()
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      const stats = {
        totalTracks: mySongs.length,
        approvedCount: mySongs.filter((s) => s.status === 'approved').length,
        pendingCount: mySongs.filter((s) => s.status === 'pending').length,
        rejectedCount: mySongs.filter((s) => s.status === 'rejected').length,
        totalPlays: mySongs.reduce((sum, s) => sum + (s.plays || 0), 0),
        totalDownloads: mySongs.reduce((sum, s) => sum + (s.downloads || 0), 0),
        totalEarnings: Number((dbUser?.totalEarnings ?? mySongs.reduce((sum, s) => sum + (s.revenue || 0), 0)).toFixed(2))
      };

      return res.json({ success: true, data: { songs: mySongs, stats }, requestId: req.requestId });
    }

    const { deletedObjectIds } = await getDeletedSongFilterInDB(req);
    const subQuery = { artist: req.user.id };
    if (deletedObjectIds.length > 0) subQuery._id = { $nin: deletedObjectIds };
    const mySongs = await Song.find(subQuery).sort({ createdAt: -1 }).lean();
    const dbUser = await User.findById(req.user.id).select('totalEarnings').lean();
    const stats = {
      totalTracks: mySongs.length,
      approvedCount: mySongs.filter((s) => s.status === 'approved').length,
      pendingCount: mySongs.filter((s) => s.status === 'pending').length,
      rejectedCount: mySongs.filter((s) => s.status === 'rejected').length,
      totalPlays: mySongs.reduce((sum, s) => sum + (s.plays || 0), 0),
      totalDownloads: mySongs.reduce((sum, s) => sum + (s.downloads || 0), 0),
      totalEarnings: Number((dbUser?.totalEarnings ?? mySongs.reduce((sum, s) => sum + (s.revenue || 0), 0)).toFixed(2))
    };

    res.json({ success: true, data: { songs: mySongs, stats }, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// GET /songs/playlists — get authenticated user's synced custom playlists
router.get('/playlists', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to view synced playlists');
    const userId = String(req.user.id || req.user._id || '');
    const emailLower = (req.user.email || '').toLowerCase();

    const userPlaylists = (mockStore.playlists || [])
      .filter((pl) => String(pl.userId || '') === userId || (emailLower && String(pl.userEmail || '').toLowerCase() === emailLower))
      .slice()
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));

    res.json({ success: true, data: userPlaylists, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// GET /songs/playlists/shared/:playlistId — public lookup for shared playlist links
router.get('/playlists/shared/:playlistId', async (req, res, next) => {
  try {
    const playlist = (mockStore.playlists || []).find((pl) => pl.id === req.params.playlistId);
    if (!playlist) {
      throw AppError.notFound('Shared playlist not found');
    }
    res.json({
      success: true,
      data: {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description || '',
        songs: Array.isArray(playlist.songs) ? playlist.songs : [],
        updatedAt: playlist.updatedAt || playlist.createdAt
      },
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// POST /songs/playlists — create or upsert a custom playlist for authenticated user
router.post('/playlists', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to save playlists');
    const { id, name, description = '', songs = [] } = req.body || {};
    const trimmedName = String(name || '').trim();
    if (!trimmedName) throw AppError.badRequest('Playlist name is required');

    const userId = String(req.user.id || req.user._id || '');
    const userEmail = (req.user.email || '').toLowerCase();
    const playlistId = id ? String(id) : `pl_${mockStore.genId()}`;
    const now = new Date().toISOString();

    const existingIdx = mockStore.playlists.findIndex(
      (pl) => pl.id === playlistId && (String(pl.userId || '') === userId || (userEmail && String(pl.userEmail || '').toLowerCase() === userEmail))
    );

    const sanitizedSongs = Array.isArray(songs)
      ? songs.filter((s) => s && s._id).map((s) => ({
          _id: String(s._id),
          title: s.title || 'Untitled Track',
          artistName: s.artistName || 'Unknown Artist',
          genre: s.genre || 'other',
          album: s.album || '',
          coverImage: s.coverImage || '',
          isLocal: Boolean(s.isLocal),
          duration: Number(s.duration || 0)
        }))
      : [];

    if (existingIdx !== -1) {
      mockStore.playlists[existingIdx] = {
        ...mockStore.playlists[existingIdx],
        name: trimmedName,
        description: String(description || '').trim(),
        songs: sanitizedSongs,
        updatedAt: now
      };
      mockStore.saveStore();
      return res.json({ success: true, data: mockStore.playlists[existingIdx], requestId: req.requestId });
    }

    const created = {
      id: playlistId,
      userId,
      userEmail,
      name: trimmedName,
      description: String(description || '').trim(),
      songs: sanitizedSongs,
      createdAt: now,
      updatedAt: now
    };
    mockStore.playlists.unshift(created);
    mockStore.saveStore();
    res.status(201).json({ success: true, data: created, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// PUT /songs/playlists/:playlistId — update playlist metadata or track list
router.put('/playlists/:playlistId', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to update playlists');
    const userId = String(req.user.id || req.user._id || '');
    const userEmail = (req.user.email || '').toLowerCase();
    const playlist = (mockStore.playlists || []).find((pl) => pl.id === req.params.playlistId);

    if (!playlist) throw AppError.notFound('Playlist not found');
    const owns = String(playlist.userId || '') === userId || (userEmail && String(playlist.userEmail || '').toLowerCase() === userEmail);
    if (!owns && req.user.role !== 'admin') throw AppError.forbidden('You can only edit your own playlists');

    const { name, description, songs } = req.body || {};
    if (typeof name === 'string' && name.trim()) playlist.name = name.trim();
    if (typeof description === 'string') playlist.description = description.trim();
    if (Array.isArray(songs)) {
      playlist.songs = songs.filter((s) => s && s._id).map((s) => ({
        _id: String(s._id),
        title: s.title || 'Untitled Track',
        artistName: s.artistName || 'Unknown Artist',
        genre: s.genre || 'other',
        album: s.album || '',
        coverImage: s.coverImage || '',
        isLocal: Boolean(s.isLocal),
        duration: Number(s.duration || 0)
      }));
    }
    playlist.updatedAt = new Date().toISOString();
    mockStore.saveStore();
    res.json({ success: true, data: playlist, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// DELETE /songs/playlists/:playlistId — delete custom playlist
router.delete('/playlists/:playlistId', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please login to delete playlists');
    const userId = String(req.user.id || req.user._id || '');
    const userEmail = (req.user.email || '').toLowerCase();
    const idx = (mockStore.playlists || []).findIndex((pl) => pl.id === req.params.playlistId);

    if (idx === -1) throw AppError.notFound('Playlist not found');
    const playlist = mockStore.playlists[idx];
    const owns = String(playlist.userId || '') === userId || (userEmail && String(playlist.userEmail || '').toLowerCase() === userEmail);
    if (!owns && req.user.role !== 'admin') throw AppError.forbidden('You can only delete your own playlists');

    mockStore.playlists.splice(idx, 1);
    mockStore.saveStore();
    res.json({ success: true, message: 'Playlist deleted', requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// GET /songs/:id
router.get('/:id', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const song = mockStore.findSongById(req.params.id);
      if (!canAccessSong(song, req.user)) {
        throw AppError.notFound('Song not found');
      }
      return res.json({ success: true, data: song, requestId: req.requestId });
    }

    const { deletedSet } = await getDeletedSongFilterInDB(req);
    if (!isValidObjectId(req.params.id) || deletedSet.has(String(req.params.id))) {
      throw AppError.notFound('Song not found');
    }
    const song = await Song.findById(req.params.id).populate('artist', 'username email');
    if (!canAccessSong(song, req.user)) {
      throw AppError.notFound('Song not found');
    }
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// PUT /songs/:id — artist updates metadata or resubmits a rejected track for admin approval
router.put('/:id', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Login required');
    const { title, genre, album, mediaType, description, showName, episodeNumber, category, resubmit } = req.body || {};

    if (!isDBConnected()) {
      const song = mockStore.findSongById(req.params.id);
      if (!song) throw AppError.notFound('Song not found');
      if (!isSongOwner(song, req.user)) throw AppError.forbidden('You can only edit your own tracks');

      if (typeof title === 'string' && title.trim()) song.title = title.trim();
      if (typeof genre === 'string' && genre.trim()) song.genre = genre.trim();
      if (typeof album === 'string') song.album = album.trim();
      if (typeof mediaType === 'string' && ['audio', 'video', 'podcast'].includes(mediaType)) song.mediaType = mediaType;
      if (typeof description === 'string') song.description = description.trim();
      if (typeof showName === 'string') song.showName = showName.trim();
      if (typeof category === 'string') song.category = category.trim();
      if (episodeNumber !== undefined && !Number.isNaN(Number(episodeNumber))) song.episodeNumber = Math.max(1, Number(episodeNumber));
      if (resubmit) {
        const settings = await getSettings();
        song.status = settings.autoApproveSongs ? 'approved' : 'pending';
        mockStore.recordActivityLog({
          action: 'song_resubmitted',
          category: 'songs',
          targetType: 'song',
          targetId: song._id,
          targetTitle: song.title,
          actor: req.user,
          details: `${song.artistName || 'Artist'} resubmitted "${song.title}" for admin approval`
        });
      }
      mockStore.saveStore();
      return res.json({ success: true, data: song, requestId: req.requestId });
    }

    if (!isValidObjectId(req.params.id)) throw AppError.notFound('Song not found');
    const song = await Song.findById(req.params.id).populate('artist', 'email');
    if (!song) throw AppError.notFound('Song not found');
    if (!isSongOwner(song, req.user)) throw AppError.forbidden('You can only edit your own tracks');

    if (typeof title === 'string' && title.trim()) song.title = title.trim();
    if (typeof genre === 'string' && genre.trim()) song.genre = genre.trim();
    if (typeof album === 'string') song.album = album.trim();
    if (typeof mediaType === 'string' && ['audio', 'video', 'podcast'].includes(mediaType)) song.mediaType = mediaType;
    if (typeof description === 'string') song.description = description.trim();
    if (typeof showName === 'string') song.showName = showName.trim();
    if (typeof category === 'string') song.category = category.trim();
    if (episodeNumber !== undefined && !Number.isNaN(Number(episodeNumber))) song.episodeNumber = Math.max(1, Number(episodeNumber));
    if (resubmit) {
      const settings = await getSettings();
      song.status = settings.autoApproveSongs ? 'approved' : 'pending';
    }
    await song.save();
    res.json({ success: true, data: song, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// DELETE /songs/:id — artist withdraws their submission or admin deletes track permanently
router.delete('/:id', async (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Login required');
    const songId = String(req.params.id || '').trim();

    if (!isDBConnected()) {
      const song = mockStore.songs.find((s) => String(s._id) === songId);
      if (!song) {
        if (req.user.role === 'admin') {
          mockStore.deleteSongsPermanently([songId]);
          const deletedTombstoneToken = attachTombstoneCookie(req, res, [
            ...mockStore.getAllDeletedSongIds(),
            songId
          ]);
          return res.json({ success: true, message: 'Track removed', deletedIds: [songId], deletedTombstoneToken, requestId: req.requestId });
        }
        throw AppError.notFound('Song not found');
      }
      if (!isSongOwner(song, req.user)) throw AppError.forbidden('You can only remove your own tracks');
      mockStore.deleteSongsPermanently([song._id]);
      const deletedTombstoneToken = attachTombstoneCookie(req, res, [
        ...mockStore.getAllDeletedSongIds(),
        String(song._id)
      ]);
      mockStore.recordActivityLog({
        action: req.user.role === 'admin' ? 'song_deleted' : 'song_withdrawn',
        category: 'songs',
        targetType: 'song',
        targetId: song._id,
        targetTitle: song.title,
        actor: req.user,
        details: req.user.role === 'admin'
          ? `Deleted track "${song.title}" by ${song.artistName || 'Unknown Artist'}`
          : `${song.artistName || 'Artist'} withdrew "${song.title}"`
      });
      return res.json({ success: true, message: 'Track removed', deletedIds: [String(song._id)], deletedTombstoneToken, requestId: req.requestId });
    }

    const song = isValidObjectId(songId) ? await Song.findById(songId).populate('artist', 'email') : null;
    if (!song) {
      if (req.user.role === 'admin') {
        mockStore.deleteSongsPermanently([songId]);
        await AppSetting.findOneAndUpdate(
          { key: 'global' },
          { $addToSet: { deletedSongIds: songId }, $set: { updatedAt: new Date() } },
          { upsert: true }
        ).catch(() => {});
        const { deletedStrings } = await getDeletedSongFilterInDB(req);
        const deletedTombstoneToken = attachTombstoneCookie(req, res, [...deletedStrings, songId]);
        return res.json({ success: true, message: 'Track removed', deletedIds: [songId], deletedTombstoneToken, requestId: req.requestId });
      }
      throw AppError.notFound('Song not found');
    }
    if (!isSongOwner(song, req.user)) throw AppError.forbidden('You can only remove your own tracks');
    await song.deleteOne();
    mockStore.deleteSongsPermanently([String(song._id)]);
    const urls = [song.fileUrl, song.coverImage].filter(Boolean).map(String);
    const stillReferenced = urls.length > 0
      ? await Song.find({ $or: [{ fileUrl: { $in: urls } }, { coverImage: { $in: urls } }] }).select('fileUrl coverImage').lean()
      : [];
    mockStore.cleanupSongMediaFiles([song], stillReferenced);
    await AppSetting.findOneAndUpdate(
      { key: 'global' },
      { $addToSet: { deletedSongIds: String(song._id) }, $set: { updatedAt: new Date() } },
      { upsert: true }
    ).catch(() => {});
    const { deletedStrings } = await getDeletedSongFilterInDB(req);
    const deletedTombstoneToken = attachTombstoneCookie(req, res, [...deletedStrings, String(song._id)]);
    res.json({ success: true, message: 'Track removed', deletedIds: [String(song._id)], deletedTombstoneToken, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// POST /songs/upload
router.post('/upload', (req, res, next) => {
  if (!req.user) return next(AppError.unauthorized('Please login to upload'));
  next();
}, upload, async (req, res, next) => {
  try {
    const settings = await getSettings();
    if (settings.allowUploads === false && req.user?.role !== 'admin') {
      throw AppError.forbidden('Uploads are currently disabled by an administrator.');
    }

    const { title, genre, album, description, showName, episodeNumber, category } = req.body;
    if (!title) throw AppError.badRequest('Title is required');
    if (!req.files || !req.files['file'] || !req.files['file'][0]) {
      throw AppError.badRequest('Media file (audio or video) is required');
    }

    const audioFile = req.files['file'][0];
    const maxMB = Number(settings.maxUploadSizeMB ?? 50);
    if (audioFile.size > maxMB * 1024 * 1024) {
      try { fs.unlinkSync(audioFile.path); } catch {}
      throw AppError.badRequest(`Media file exceeds the configured ${maxMB}MB upload limit.`);
    }
    const coverFile = req.files['cover'] ? req.files['cover'][0] : null;
    const coverImage = coverFile ? `/uploads/covers/${coverFile.filename}` : (req.body.coverUrl || '');
    const initialStatus = settings.autoApproveSongs ? 'approved' : 'pending';
    const mediaType = detectMediaType(req.body.mediaType, audioFile);
    const mimeType = getMediaMimeType({ mediaType, mimeType: audioFile.mimetype }, audioFile.filename);
    const durationVal = Number(req.body.duration) || 0;
    const extracted = mockStore.extractAudioMeta(audioFile.path, durationVal);
    const fileSizeVal = audioFile.size || extracted.fileSize || 0;
    const bitRateVal = Number(req.body.bitRate) || extracted.bitRate || (durationVal > 0 && fileSizeVal > 0 ? Math.round((fileSizeVal * 8) / durationVal / 1000) : 0);

    if (!isDBConnected()) {
      const requestedArtistEmail = (req.body.artistEmail && String(req.body.artistEmail).trim().toLowerCase()) || '';
      const dbUser =
        (requestedArtistEmail && mockStore.users.find(u => (u.email || '').toLowerCase() === requestedArtistEmail)) ||
        mockStore.users.find(
          u => u._id === req.user.id || (req.user.email && u.email.toLowerCase() === req.user.email.toLowerCase())
        );
      const artistName =
        (req.body.artistName && String(req.body.artistName).trim()) ||
        (dbUser ? dbUser.username : (req.user.email ? req.user.email.split('@')[0] : 'Unknown Artist'));
      const artistEmail = requestedArtistEmail || (dbUser ? dbUser.email : (req.user.email || ''));
      const artistId = dbUser ? dbUser._id : req.user.id;
      const normTitle = String(title).trim().toLowerCase().replace(/\s+/g, ' ');
      const normArtist = String(artistName).trim().toLowerCase().replace(/\s+/g, ' ');

      const duplicate = mockStore.songs.find((s) => {
        const sTitle = String(s.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const sArtist = String(s.artistName || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const sameOwner =
          (artistEmail && s.artistEmail && s.artistEmail.toLowerCase() === artistEmail.toLowerCase()) ||
          String(s.artist) === String(artistId) ||
          sArtist === normArtist;
        return sTitle === normTitle && sameOwner && s.status === 'pending' && (s.mediaType || 'audio') === mediaType;
      });
      if (duplicate) {
        try { fs.unlinkSync(audioFile.path); } catch {}
        if (coverFile) { try { fs.unlinkSync(coverFile.path); } catch {} }
        return res.status(200).json({
          success: true,
          message: 'Submission already pending admin approval',
          data: duplicate,
          requestId: req.requestId
        });
      }

      const song = {
        _id: mockStore.genId(),
        title: String(title).trim(),
        artist: artistId,
        artistEmail,
        artistName,
        genre: genre || 'other',
        album: album || (mediaType === 'podcast' ? (showName || 'Podcast') : ''),
        mediaType,
        mimeType,
        description: String(description || '').trim(),
        showName: String(showName || '').trim(),
        episodeNumber: Number(episodeNumber) || 1,
        category: String(category || '').trim(),
        fileUrl: `/uploads/${audioFile.filename}`,
        coverImage,
        status: initialStatus,
        plays: 0,
        downloads: 0,
        revenue: 0,
        price: 0.99,
        streamPrice: Number(settings.streamRate ?? 0.004),
        duration: durationVal,
        fileSize: fileSizeVal,
        bitRate: bitRateVal,
        createdAt: new Date()
      };
      mockStore.songs.push(song);
      mockStore.recordActivityLog({
        action: initialStatus === 'approved' ? 'song_approved' : 'song_uploaded',
        category: 'songs',
        targetType: 'song',
        targetId: song._id,
        targetTitle: song.title,
        actor: req.user,
        details: `${artistName} uploaded ${mediaType} "${song.title}" (${initialStatus})`
      });
      mockStore.saveStore();
      logger.info('Media uploaded (in-memory)', { requestId: req.requestId, songId: song._id, mediaType, userId: req.user.id });
      return res.status(201).json({
        success: true,
        message: initialStatus === 'approved' ? `${mediaType === 'video' ? 'Video' : mediaType === 'podcast' ? 'Podcast episode' : 'Song'} uploaded and published!` : 'Uploaded and pending approval',
        data: song,
        requestId: req.requestId
      });
    }

    const requestedArtistEmail = (req.body.artistEmail && String(req.body.artistEmail).trim().toLowerCase()) || '';
    let dbUser = null;
    if (requestedArtistEmail && req.user.role === 'admin') {
      dbUser = await User.findOne({ email: requestedArtistEmail }).select('username email');
    }
    if (!dbUser) {
      dbUser = await User.findById(req.user.id).select('username email');
    }
    const artistId = dbUser ? dbUser._id : req.user.id;
    const artistName =
      (req.body.artistName && String(req.body.artistName).trim()) ||
      (dbUser ? dbUser.username : 'Unknown Artist');
    const normTitle = String(title).trim();

    const existingPending = await Song.findOne({
      artist: artistId,
      status: 'pending',
      title: new RegExp(`^${normTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
    });
    if (existingPending) {
      try { fs.unlinkSync(audioFile.path); } catch {}
      if (coverFile) { try { fs.unlinkSync(coverFile.path); } catch {} }
      return res.status(200).json({
        success: true,
        message: 'Submission already pending admin approval',
        data: existingPending,
        requestId: req.requestId
      });
    }

    const song = await Song.create({
      title: normTitle,
      artist: artistId,
      artistName,
      genre: genre || 'other',
      album: album || (mediaType === 'podcast' ? (showName || 'Podcast') : ''),
      mediaType,
      mimeType,
      description: String(description || '').trim(),
      showName: String(showName || '').trim(),
      episodeNumber: Number(episodeNumber) || 1,
      category: String(category || '').trim(),
      fileUrl: `/uploads/${audioFile.filename}`,
      coverImage,
      status: initialStatus,
      streamPrice: Number(settings.streamRate ?? 0.004),
      duration: durationVal,
      fileSize: fileSizeVal,
      bitRate: bitRateVal
    });

    await ActivityLog.create({
      action: initialStatus === 'approved' ? 'song_approved' : 'song_uploaded',
      category: 'songs',
      targetType: 'song',
      targetId: String(song._id),
      targetTitle: song.title,
      actorId: String(req.user.id),
      actorEmail: req.user.email || '',
      actorName: artistName,
      details: `${artistName} uploaded ${mediaType} "${song.title}" (${initialStatus})`
    });

    logger.info('Media uploaded', { requestId: req.requestId, songId: song._id, mediaType, userId: req.user.id });

    res.status(201).json({
      success: true,
      message: initialStatus === 'approved' ? `${mediaType === 'video' ? 'Video' : mediaType === 'podcast' ? 'Podcast episode' : 'Song'} uploaded and published!` : 'Uploaded and pending approval',
      data: song,
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;