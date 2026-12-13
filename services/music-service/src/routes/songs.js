const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { AppError, logger, isDBConnected } = require('@smartplay/shared');
const upload = require('../middleware/upload');
const Song = require('../../../../database/models/Song');
const StreamLog = require('../../../../database/models/StreamLog');
const User = require('../../../../database/models/User');
const ActivityLog = require('../../../../database/models/ActivityLog');
const AppSetting = require('../../../../database/models/AppSetting');
const mockStore = require('../../../../database/mockStore');
const jwt = require('jsonwebtoken');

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

router.use(authMiddleware);

// GET /songs/trending
router.get('/trending', async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 10;
    if (!isDBConnected()) {
      const songs = mockStore.songs
        .filter(s => s.status === 'approved')
        .slice()
        .sort((a, b) => (b.plays - a.plays) || (new Date(b.createdAt) - new Date(a.createdAt)))
        .slice(0, limit);
      return res.json({ success: true, data: songs });
    }
    const songs = await Song.find({ status: 'approved' })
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
    const { q } = req.query;
    if (!q) return res.json({ success: true, data: [] });
    const regex = new RegExp(q, 'i');
    if (!isDBConnected()) {
      const songs = mockStore.songs
        .filter(s => s.status === 'approved' && (regex.test(s.title) || regex.test(s.artistName || '') || regex.test(s.genre || '')))
        .slice(0, 20);
      return res.json({ success: true, data: songs });
    }
    const songs = await Song.find({
      status: 'approved',
      $or: [
        { title: regex },
        { artistName: regex },
        { genre: regex }
      ]
    }).limit(20);
    res.json({ success: true, data: songs });
  } catch (err) {
    next(err);
  }
});

// GET /songs/charts
router.get('/charts', async (req, res, next) => {
  try {
    if (!isDBConnected()) {
      const songs = mockStore.songs
        .filter(s => s.status === 'approved')
        .slice()
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 50);
      return res.json({ success: true, data: songs });
    }
    const songs = await Song.find({ status: 'approved' })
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
      song = await Song.findById(req.params.id).populate('artist', 'email');
      if (!canAccessSong(song, req.user)) throw AppError.notFound('Song not found');
    }

    const filePath = song.fileUrl
      ? path.resolve(__dirname, '../../../../', song.fileUrl.replace(/^\//, ''))
      : '';
    const hasFile = Boolean(filePath && fs.existsSync(filePath));
    const isSeededCdnAsset = Boolean(song.fileUrl && song.fileUrl.startsWith('/public/assets/aistudio/'));

    if (!hasFile && !isSeededCdnAsset && isDBConnected()) {
      throw AppError.notFound('Audio file not found');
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
      res.setHeader('Content-Type', 'audio/mpeg');

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        const file = fs.createReadStream(filePath, { start, end });
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Content-Length': chunksize
        });
        file.pipe(res);
      } else {
        res.writeHead(200, { 'Content-Length': fileSize });
        fs.createReadStream(filePath).pipe(res);
      }
    } else {
      const audioBuf = mockStore.getDemoAudioBuffer(song);
      const fileSize = audioBuf.length;
      const range = req.headers.range;
      res.setHeader('Content-Type', 'audio/wav');

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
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
      song = await Song.findById(req.params.id).populate('artist', 'email');
      if (!canAccessSong(song, req.user)) throw AppError.notFound('Song not found');
    }

    const filePath = song.fileUrl
      ? path.resolve(__dirname, '../../../../', song.fileUrl.replace(/^\//, ''))
      : '';
    const hasFile = Boolean(filePath && fs.existsSync(filePath));
    const isSeededCdnAsset = Boolean(song.fileUrl && song.fileUrl.startsWith('/public/assets/aistudio/'));

    if (!hasFile && !isSeededCdnAsset && isDBConnected()) {
      throw AppError.notFound('Audio file not found');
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
      res.download(filePath, `${safeName}.mp3`);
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

// GET /songs — list approved songs
router.get('/', async (req, res, next) => {
  try {
    const { page = 1, limit = 20, genre, search } = req.query;
    const p = parseInt(page, 10) || 1;
    const l = parseInt(limit, 10) || 20;

    if (!isDBConnected()) {
      let filtered = mockStore.songs.filter(s => s.status === 'approved');
      if (genre) filtered = filtered.filter(s => (s.genre || '').toLowerCase() === genre.toLowerCase());
      if (search) {
        const regex = new RegExp(search, 'i');
        filtered = filtered.filter(s => regex.test(s.title));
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

    const query = { status: 'approved' };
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

    const song = await Song.findById(req.params.id).populate('artist', 'username email');
    if (!canAccessSong(song, req.user)) {
      throw AppError.notFound('Song not found');
    }
    res.json({ success: true, data: song, requestId: req.requestId });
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

    const { title, genre, album } = req.body;
    if (!title) throw AppError.badRequest('Title is required');
    if (!req.files || !req.files['file'] || !req.files['file'][0]) {
      throw AppError.badRequest('Audio file is required');
    }

    const audioFile = req.files['file'][0];
    const maxMB = Number(settings.maxUploadSizeMB ?? 50);
    if (audioFile.size > maxMB * 1024 * 1024) {
      try { fs.unlinkSync(audioFile.path); } catch {}
      throw AppError.badRequest(`Audio file exceeds the configured ${maxMB}MB upload limit.`);
    }
    const coverFile = req.files['cover'] ? req.files['cover'][0] : null;
    const coverImage = coverFile ? `/uploads/covers/${coverFile.filename}` : (req.body.coverUrl || '');
    const initialStatus = settings.autoApproveSongs ? 'approved' : 'pending';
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
        return sTitle === normTitle && sameOwner && s.status === 'pending';
      });
      if (duplicate) {
        try { fs.unlinkSync(audioFile.path); } catch {}
        if (coverFile) { try { fs.unlinkSync(coverFile.path); } catch {} }
        return res.status(200).json({
          success: true,
          message: 'Song already submitted and pending admin approval',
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
        album: album || '',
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
        details: `${artistName} uploaded "${song.title}" (${initialStatus})`
      });
      mockStore.saveStore();
      logger.info('Song uploaded (in-memory)', { requestId: req.requestId, songId: song._id, userId: req.user.id });
      return res.status(201).json({
        success: true,
        message: initialStatus === 'approved' ? 'Song uploaded and published!' : 'Song uploaded and pending approval',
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
        message: 'Song already submitted and pending admin approval',
        data: existingPending,
        requestId: req.requestId
      });
    }

    const song = await Song.create({
      title: normTitle,
      artist: artistId,
      artistName,
      genre: genre || 'other',
      album: album || '',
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
      details: `${artistName} uploaded "${song.title}" (${initialStatus})`
    });

    logger.info('Song uploaded', { requestId: req.requestId, songId: song._id, userId: req.user.id });

    res.status(201).json({
      success: true,
      message: initialStatus === 'approved' ? 'Song uploaded and published!' : 'Song uploaded and pending approval',
      data: song,
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;