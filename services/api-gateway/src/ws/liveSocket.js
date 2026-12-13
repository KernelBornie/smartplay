const { WebSocketServer, WebSocket } = require('ws');
const jwt = require('jsonwebtoken');
const mockStore = require('../../../../database/mockStore');
const { logger } = require('@smartplay/shared');

const rooms = new Map();

function getOrCreateRoom(streamId) {
  let room = rooms.get(streamId);
  if (!room) {
    room = {
      streamId,
      clients: new Map(), // ws -> { role, userId, userName, isHost }
      initChunk: null,
      mimeType: '',
      mode: 'video',
      lastFrame: null,
      hostConnected: false
    };
    rooms.set(streamId, room);
  }
  return room;
}

function getRoomViewerCount(streamId) {
  const room = rooms.get(String(streamId));
  return room ? room.clients.size : 0;
}

function getRoomSnapshot(streamId) {
  const room = rooms.get(String(streamId));
  return {
    viewerCount: room ? room.clients.size : 0,
    hostConnected: Boolean(room?.hostConnected),
    mimeType: room?.mimeType || '',
    mode: room?.mode || 'video'
  };
}

function safeSend(ws, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {}
}

function broadcastToRoom(streamId, payload, excludeWs = null) {
  const room = rooms.get(String(streamId));
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const client of room.clients.keys()) {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      try {
        client.send(serialized);
      } catch {}
    }
  }
}

function updateStreamViewerCount(streamId) {
  const stream = mockStore.liveStreams.find((s) => s._id === String(streamId));
  const room = rooms.get(String(streamId));
  const count = room ? room.clients.size : 0;
  if (stream) {
    stream.viewerCount = count;
    if (count > (stream.peakViewers || 0)) {
      stream.peakViewers = count;
    }
  }
  broadcastToRoom(streamId, {
    type: 'room:viewers',
    streamId: String(streamId),
    viewerCount: count,
    hostConnected: Boolean(room?.hostConnected)
  });
}

function broadcastRoomEnded(streamId, stream = null) {
  const room = rooms.get(String(streamId));
  if (room) {
    room.initChunk = null;
    room.lastFrame = null;
    room.hostConnected = false;
  }
  broadcastToRoom(streamId, {
    type: 'stream:ended',
    streamId: String(streamId),
    endedAt: stream?.endedAt || new Date().toISOString()
  });
}

function decodeToken(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
  } catch {
    return null;
  }
}

function isStreamHost(stream, decodedUser, clientMeta) {
  if (!stream) return false;
  if (decodedUser) {
    if (decodedUser.role === 'admin') return true;
    const uid = String(decodedUser.id || decodedUser._id || '');
    if (uid && String(stream.hostId || '') === uid) return true;
    if (decodedUser.email && stream.hostEmail && decodedUser.email.toLowerCase() === stream.hostEmail.toLowerCase()) {
      return true;
    }
  }
  if (clientMeta?.isHost) return true;
  return false;
}

function removeClientFromCurrentRoom(ws) {
  const currentStreamId = ws._streamId;
  if (!currentStreamId) return;
  const room = rooms.get(currentStreamId);
  if (room) {
    const meta = room.clients.get(ws);
    room.clients.delete(ws);
    if (meta?.isHost) {
      room.hostConnected = Array.from(room.clients.values()).some((c) => c.isHost);
    }
    updateStreamViewerCount(currentStreamId);
    if (room.clients.size === 0) {
      const stream = mockStore.liveStreams.find((s) => s._id === currentStreamId);
      if (!stream || stream.status !== 'live') {
        rooms.delete(currentStreamId);
      }
    }
  }
  ws._streamId = null;
}

function setupLiveWebSocket(server) {
  const wss = new WebSocketServer({
    server,
    path: '/ws/live',
    maxPayload: 4 * 1024 * 1024
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws._streamId = null;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        safeSend(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'join') {
        const streamId = String(msg.streamId || '').trim();
        if (!streamId) {
          safeSend(ws, { type: 'error', message: 'Missing streamId' });
          return;
        }
        const stream = mockStore.liveStreams.find((s) => s._id === streamId);
        if (!stream) {
          safeSend(ws, { type: 'error', message: 'Live stream not found' });
          return;
        }

        removeClientFromCurrentRoom(ws);

        const decoded = decodeToken(msg.token);
        const requestedHost = msg.role === 'host';
        const verifiedHost = requestedHost && isStreamHost(stream, decoded, null);

        const userName =
          String(decoded?.username || msg.userName || '').trim().slice(0, 48) ||
          (verifiedHost ? stream.hostName : 'Listener');
        const userId = String(decoded?.id || decoded?._id || msg.userId || '');

        const room = getOrCreateRoom(streamId);
        room.clients.set(ws, {
          role: verifiedHost ? 'host' : 'viewer',
          isHost: verifiedHost,
          userId,
          userName
        });
        if (verifiedHost) {
          room.hostConnected = true;
          if (msg.mode) room.mode = String(msg.mode);
        }
        ws._streamId = streamId;

        safeSend(ws, {
          type: 'room:state',
          streamId,
          stream: {
            _id: stream._id,
            title: stream.title,
            category: stream.category,
            hostName: stream.hostName,
            mediaMode: stream.mediaMode,
            status: stream.status,
            likes: stream.likes || 0,
            startedAt: stream.startedAt,
            endedAt: stream.endedAt || null
          },
          role: verifiedHost ? 'host' : 'viewer',
          viewerCount: room.clients.size,
          hostConnected: room.hostConnected,
          mimeType: room.mimeType,
          mode: room.mode,
          initChunk: !verifiedHost ? room.initChunk : null,
          lastFrame: !verifiedHost ? room.lastFrame : null,
          chatMessages: Array.isArray(stream.chatMessages) ? stream.chatMessages.slice(-80) : []
        });

        updateStreamViewerCount(streamId);
        return;
      }

      if (msg.type === 'leave') {
        removeClientFromCurrentRoom(ws);
        return;
      }

      const streamId = ws._streamId || String(msg.streamId || '').trim();
      if (!streamId) return;
      const room = rooms.get(streamId);
      const stream = mockStore.liveStreams.find((s) => s._id === streamId);
      const clientMeta = room?.clients.get(ws);
      if (!room || !stream || !clientMeta) return;

      if (msg.type === 'chat:send') {
        const cleanText = String(msg.text || '').trim().slice(0, 500);
        if (!cleanText) return;
        const entry = {
          _id: mockStore.genId(),
          streamId,
          userId: clientMeta.userId || '',
          userName: clientMeta.userName || 'Listener',
          isHost: Boolean(clientMeta.isHost),
          text: cleanText,
          createdAt: new Date().toISOString()
        };
        if (!Array.isArray(stream.chatMessages)) stream.chatMessages = [];
        stream.chatMessages.push(entry);
        if (stream.chatMessages.length > 200) {
          stream.chatMessages = stream.chatMessages.slice(-200);
        }
        mockStore.saveStore();
        broadcastToRoom(streamId, {
          type: 'chat:message',
          streamId,
          message: entry
        });
        return;
      }

      if (msg.type === 'reaction:send') {
        const allowed = ['❤️', '🔥', '👏', '🎵', '🙌', '⚡'];
        const emoji = allowed.includes(msg.emoji) ? msg.emoji : '❤️';
        stream.likes = (stream.likes || 0) + 1;
        broadcastToRoom(streamId, {
          type: 'reaction',
          streamId,
          emoji,
          userName: clientMeta.userName || 'Listener',
          likes: stream.likes
        });
        return;
      }

      if (msg.type === 'stream:chunk') {
        if (!clientMeta.isHost || stream.status !== 'live') return;
        const chunk = typeof msg.chunk === 'string' ? msg.chunk : '';
        if (!chunk) return;
        const mimeType = typeof msg.mimeType === 'string' ? msg.mimeType : room.mimeType;
        if (mimeType) room.mimeType = mimeType;
        if (msg.mode) room.mode = String(msg.mode);
        if (msg.isInit || !room.initChunk) {
          room.initChunk = chunk;
        }
        broadcastToRoom(
          streamId,
          {
            type: 'stream:chunk',
            streamId,
            chunk,
            mimeType: room.mimeType,
            mode: room.mode,
            isInit: Boolean(msg.isInit),
            seq: Number(msg.seq || 0)
          },
          ws
        );
        return;
      }

      if (msg.type === 'stream:frame') {
        if (!clientMeta.isHost || stream.status !== 'live') return;
        const frame = typeof msg.frame === 'string' ? msg.frame : '';
        if (!frame || frame.length > 1.5 * 1024 * 1024) return;
        room.lastFrame = frame;
        broadcastToRoom(
          streamId,
          {
            type: 'stream:frame',
            streamId,
            frame,
            ts: Date.now()
          },
          ws
        );
        return;
      }

      if (msg.type === 'stream:end') {
        if (!clientMeta.isHost) return;
        stream.status = 'ended';
        stream.endedAt = new Date().toISOString();
        stream.viewerCount = 0;
        mockStore.saveStore();
        broadcastRoomEnded(streamId, stream);
      }
    });

    ws.on('close', () => {
      removeClientFromCurrentRoom(ws);
    });

    ws.on('error', () => {
      removeClientFromCurrentRoom(ws);
    });
  });

  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) {
        removeClientFromCurrentRoom(ws);
        return ws.terminate();
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {}
    });
  }, 30000);

  wss.on('close', () => clearInterval(interval));
  logger.info('Live WebSocket server initialized at /ws/live');
  return wss;
}

module.exports = {
  setupLiveWebSocket,
  getRoomViewerCount,
  getRoomSnapshot,
  broadcastRoomEnded,
  broadcastToRoom
};
