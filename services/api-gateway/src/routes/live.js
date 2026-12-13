const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { AppError } = require('@smartplay/shared');
const mockStore = require('../../../../database/mockStore');
const { getRoomSnapshot, broadcastRoomEnded, broadcastToRoom } = require('../ws/liveSocket');

function authOptional(req, _res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '') || req.query.token;
  if (!token) return next();
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
  } catch {}
  next();
}

function enrichStream(stream) {
  const snap = getRoomSnapshot(stream._id);
  const viewerCount = stream.status === 'live' ? Math.max(snap.viewerCount, stream.viewerCount || 0) : 0;
  return {
    ...stream,
    viewerCount: stream.status === 'live' ? snap.viewerCount : 0,
    hostConnected: snap.hostConnected,
    reportedViewers: viewerCount
  };
}

function canManageStream(stream, reqUser) {
  if (!stream || !reqUser) return false;
  if (reqUser.role === 'admin') return true;
  const uid = String(reqUser.id || reqUser._id || '');
  if (uid && String(stream.hostId || '') === uid) return true;
  if (reqUser.email && stream.hostEmail && reqUser.email.toLowerCase() === stream.hostEmail.toLowerCase()) {
    return true;
  }
  return false;
}

router.use(authOptional);

// GET /api/live — list active live streams first, followed by recent ended streams
router.get('/', (req, res) => {
  const statusFilter = String(req.query.status || '').trim().toLowerCase();
  const list = (mockStore.liveStreams || [])
    .filter((s) => (!statusFilter || statusFilter === 'all' ? true : s.status === statusFilter))
    .map(enrichStream)
    .sort((a, b) => {
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (b.status === 'live' && a.status !== 'live') return 1;
      return new Date(b.startedAt || 0) - new Date(a.startedAt || 0);
    });

  res.json({ success: true, data: list, requestId: req.requestId });
});

// GET /api/live/:id — single stream details
router.get('/:id', (req, res, next) => {
  try {
    const stream = (mockStore.liveStreams || []).find((s) => s._id === req.params.id);
    if (!stream) throw AppError.notFound('Live stream not found');
    res.json({ success: true, data: enrichStream(stream), requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// POST /api/live/start — authenticated user starts a new live broadcast room
router.post('/start', (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please sign in to start a live broadcast');

    const title = String(req.body?.title || '').trim().slice(0, 120);
    if (!title) throw AppError.badRequest('Broadcast title is required');

    const category = String(req.body?.category || 'Live Session').trim().slice(0, 60);
    const description = String(req.body?.description || '').trim().slice(0, 400);
    const allowedModes = new Set(['camera', 'screen', 'audio', 'studio']);
    const mediaMode = allowedModes.has(req.body?.mediaMode) ? req.body.mediaMode : 'camera';

    const dbUser = mockStore.users.find(
      (u) => String(u._id) === String(req.user.id || req.user._id || '') ||
        (req.user.email && String(u.email || '').toLowerCase() === req.user.email.toLowerCase())
    );
    const hostId = String(dbUser?._id || req.user.id || req.user._id || '');
    const hostName = String(dbUser?.username || req.user.username || req.user.email?.split('@')[0] || 'Creator');
    const hostEmail = String(dbUser?.email || req.user.email || '');

    const created = {
      _id: `live_${mockStore.genId()}`,
      title,
      category,
      description,
      mediaMode,
      hostId,
      hostName,
      hostEmail,
      coverImage: req.body?.coverImage || '/backgrounds/bg3.jpg',
      status: 'live',
      viewerCount: 0,
      peakViewers: 0,
      likes: 0,
      chatMessages: [],
      startedAt: new Date().toISOString(),
      endedAt: null
    };

    mockStore.liveStreams.unshift(created);
    if (mockStore.liveStreams.length > 100) {
      mockStore.liveStreams.length = 100;
    }

    mockStore.recordActivityLog({
      action: 'live_started',
      category: 'live',
      targetType: 'live_stream',
      targetId: created._id,
      targetTitle: created.title,
      actor: req.user,
      details: `${hostName} started live stream "${created.title}" (${mediaMode})`
    });
    mockStore.saveStore();

    res.status(201).json({ success: true, data: enrichStream(created), requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// POST /api/live/:id/end — host or admin ends an active broadcast
router.post('/:id/end', (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Sign in required');
    const stream = (mockStore.liveStreams || []).find((s) => s._id === req.params.id);
    if (!stream) throw AppError.notFound('Live stream not found');
    if (!canManageStream(stream, req.user)) {
      throw AppError.forbidden('Only the host or an administrator can end this live stream');
    }

    stream.status = 'ended';
    stream.endedAt = new Date().toISOString();
    stream.viewerCount = 0;

    mockStore.recordActivityLog({
      action: 'live_ended',
      category: 'live',
      targetType: 'live_stream',
      targetId: stream._id,
      targetTitle: stream.title,
      actor: req.user,
      details: `Ended live stream "${stream.title}"`
    });
    mockStore.saveStore();
    broadcastRoomEnded(stream._id, stream);

    res.json({ success: true, data: enrichStream(stream), requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

// GET /api/live/:id/chat
router.get('/:id/chat', (req, res, next) => {
  try {
    const stream = (mockStore.liveStreams || []).find((s) => s._id === req.params.id);
    if (!stream) throw AppError.notFound('Live stream not found');
    res.json({
      success: true,
      data: Array.isArray(stream.chatMessages) ? stream.chatMessages.slice(-80) : [],
      requestId: req.requestId
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/live/:id/chat — HTTP backup chat message submission
router.post('/:id/chat', (req, res, next) => {
  try {
    if (!req.user) throw AppError.unauthorized('Please sign in to chat');
    const stream = (mockStore.liveStreams || []).find((s) => s._id === req.params.id);
    if (!stream) throw AppError.notFound('Live stream not found');
    const text = String(req.body?.text || '').trim().slice(0, 500);
    if (!text) throw AppError.badRequest('Message text is required');

    const dbUser = mockStore.users.find((u) => String(u._id) === String(req.user.id || req.user._id || ''));
    const entry = {
      _id: mockStore.genId(),
      streamId: stream._id,
      userId: String(req.user.id || req.user._id || ''),
      userName: String(dbUser?.username || req.user.username || req.user.email?.split('@')[0] || 'Listener'),
      isHost: String(stream.hostId || '') === String(req.user.id || req.user._id || ''),
      text,
      createdAt: new Date().toISOString()
    };

    if (!Array.isArray(stream.chatMessages)) stream.chatMessages = [];
    stream.chatMessages.push(entry);
    if (stream.chatMessages.length > 200) stream.chatMessages = stream.chatMessages.slice(-200);
    mockStore.saveStore();

    broadcastToRoom(stream._id, {
      type: 'chat:message',
      streamId: stream._id,
      message: entry
    });

    res.status(201).json({ success: true, data: entry, requestId: req.requestId });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
