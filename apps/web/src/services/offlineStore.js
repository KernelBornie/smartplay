import BASE_URL from '../config';

const DB_NAME = 'smartplay-offline-db';
const DB_VERSION = 2;
const STORE_AUDIO = 'audioBlobs';
const STORE_PENDING_SONGS = 'pendingSongs';
const STORE_SYNC_QUEUE = 'syncQueue';
const CATALOG_KEY = 'smartplay_catalog_cache_v1';
const CATALOG_INITIALIZED_KEY = 'smartplay_catalog_initialized_v1';
const LOCAL_SONGS_KEY = 'smartplay_local_songs_v1';
const DELETED_SONGS_KEY = 'smartplay_deleted_song_ids_v1';
const TOMBSTONE_TOKEN_KEY = 'smartplay_tombstone_token_v1';

export function getStoredTombstoneToken() {
  try {
    return localStorage.getItem(TOMBSTONE_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function saveTombstoneToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return;
  try {
    localStorage.setItem(TOMBSTONE_TOKEN_KEY, token.trim());
  } catch {}
}

export function expandSongIdVariants(id) {
  const str = String(id || '').trim();
  if (!str) return [];
  const out = [str];
  if (str.startsWith('660000000000000000000')) {
    out.push('650000000000000000000' + str.slice('660000000000000000000'.length));
  } else if (str.startsWith('650000000000000000000')) {
    out.push('660000000000000000000' + str.slice('650000000000000000000'.length));
  }
  return out;
}

export function getDeletedSongIds() {
  try {
    const raw = localStorage.getItem(DELETED_SONGS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((id) => String(id)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function getDeletedSongIdSet() {
  const set = new Set();
  getDeletedSongIds().forEach((id) => {
    expandSongIdVariants(id).forEach((v) => set.add(v));
  });
  return set;
}

export function isSongDeletedLocally(songId) {
  if (!songId) return false;
  const set = getDeletedSongIdSet();
  return expandSongIdVariants(songId).some((v) => set.has(v));
}

export function markSongsDeletedLocally(ids = []) {
  const incoming = Array.from(
    new Set((Array.isArray(ids) ? ids : [ids]).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (incoming.length === 0) return getDeletedSongIds();

  const existing = getDeletedSongIds();
  const seen = new Set(existing);
  const next = [...existing];
  incoming.forEach((id) => {
    if (!seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  });
  const trimmed = next.length > 5000 ? next.slice(next.length - 5000) : next;
  try {
    localStorage.setItem(DELETED_SONGS_KEY, JSON.stringify(trimmed));
    const variantSet = new Set();
    trimmed.forEach((id) => expandSongIdVariants(id).forEach((v) => variantSet.add(v)));
    const rawCatalog = localStorage.getItem(CATALOG_KEY);
    if (rawCatalog !== null) {
      const parsed = JSON.parse(rawCatalog);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((s) => s && !variantSet.has(String(s._id || '')));
        localStorage.setItem(CATALOG_KEY, JSON.stringify(filtered));
      }
    }
  } catch {}
  return trimmed;
}

export function filterOutDeletedSongs(list = []) {
  if (!Array.isArray(list)) return [];
  const deletedSet = getDeletedSongIdSet();
  if (deletedSet.size === 0) return list;
  return list.filter((s) => s && !deletedSet.has(String(s._id || '')));
}

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus', '.wma'];
const VIDEO_EXTENSIONS = ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.ogv', '.3gp'];

export const FALLBACK_PODCASTS = [
  {
    _id: '650000000000000000000401',
    title: 'Inside Zambia’s New Wave Sound',
    artistName: 'Slick Bowy',
    genre: 'chill',
    album: 'Copperbelt Creator Sessions',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Copperbelt Creator Sessions',
    episodeNumber: 1,
    category: 'Music & Culture',
    description: 'Studio production breakdowns, Lusaka beatmaking stories, and independent artist distribution across Southern Africa.',
    duration: 1840,
    coverImage: '/backgrounds/bg4.jpg',
    status: 'approved',
    plays: 312,
    downloads: 18,
    revenue: 10.25,
    price: 0,
    baseFreq: 196.0
  },
  {
    _id: '650000000000000000000402',
    title: 'Offline-First Audio Engineering for Mobile',
    artistName: 'Kabombo Kangombe',
    genre: 'coding',
    album: 'Lusaka DevCast',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Lusaka DevCast',
    episodeNumber: 12,
    category: 'Tech & Coding',
    description: 'Deep dive into IndexedDB caching, Web Audio API equalizers, Service Workers, and low-bandwidth media streaming.',
    duration: 2150,
    coverImage: '/backgrounds/bg5.jpg',
    status: 'approved',
    plays: 265,
    downloads: 14,
    revenue: 8.06,
    price: 0,
    baseFreq: 246.94
  },
  {
    _id: '650000000000000000000403',
    title: 'Tour Life & Live Stage Energy',
    artistName: 'Wizzy Sandando',
    genre: 'party',
    album: 'Midnight Radio Talk',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Midnight Radio Talk',
    episodeNumber: 7,
    category: 'Talk & Stories',
    description: 'Unfiltered late-night conversations with DJs, sound engineers, and touring performers from Lusaka to Ndola.',
    duration: 1620,
    coverImage: '/backgrounds/bg6.jpg',
    status: 'approved',
    plays: 198,
    downloads: 9,
    revenue: 5.29,
    price: 0,
    baseFreq: 220.0
  },
  {
    _id: '650000000000000000000404',
    title: 'Morning Mindset & Creative Focus',
    artistName: 'Kabombo Kangombe',
    genre: 'worship',
    album: 'Sunrise Reflections',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Sunrise Reflections',
    episodeNumber: 4,
    category: 'Faith & Wellness',
    description: 'Guided gratitude, acoustic ambience, and intentional creative habits to start every day grounded.',
    duration: 1380,
    coverImage: '/backgrounds/bg7.jpg',
    status: 'approved',
    plays: 149,
    downloads: 8,
    revenue: 4.59,
    price: 0,
    baseFreq: 293.66
  }
];

// Built-in fallback catalog so app always has songs even if opened cold offline
export const FALLBACK_SONGS = [
  {
    _id: '650000000000000000000301',
    title: 'Nshanakile (feat. T-Low)',
    artistName: 'Slick Bowy feat. T-Low',
    genre: 'chill',
    album: 'Official Audio',
    coverImage: '/backgrounds/bg1.jpg',
    plays: 742,
    downloads: 41,
    revenue: 23.47,
    price: 0.99,
    baseFreq: 220,
    status: 'approved'
  },
  {
    _id: '650000000000000000000302',
    title: 'Ukulondolola Ukushupa',
    artistName: 'Slick Bowy',
    genre: 'coding',
    album: 'Stay Pure',
    coverImage: '/backgrounds/bg2.jpg',
    plays: 618,
    downloads: 32,
    revenue: 18.47,
    price: 0.99,
    baseFreq: 261.63,
    status: 'approved'
  },
  {
    _id: '650000000000000000000303',
    title: 'Under The Rank',
    artistName: 'Slick Bowy',
    genre: 'party',
    album: 'The Hard Way',
    coverImage: '/backgrounds/bg3.jpg',
    plays: 480,
    downloads: 23,
    revenue: 13.42,
    price: 0.99,
    baseFreq: 293.66,
    status: 'approved'
  },
  {
    _id: '650000000000000000000201',
    title: 'Lusaka Nights',
    artistName: 'Wizzy Sandando',
    genre: 'chill',
    album: 'Copperbelt Sessions',
    coverImage: '/backgrounds/bg4.jpg',
    plays: 245,
    downloads: 12,
    revenue: 6.98,
    price: 0.99,
    baseFreq: 220,
    status: 'approved'
  },
  {
    _id: '650000000000000000000202',
    title: 'Midnight Code',
    artistName: 'Kabombo Kangombe',
    genre: 'coding',
    album: 'Deep Focus',
    coverImage: '/backgrounds/bg5.jpg',
    plays: 188,
    downloads: 7,
    revenue: 4.25,
    price: 0.99,
    baseFreq: 261.63,
    status: 'approved'
  },
  {
    _id: '650000000000000000000203',
    title: 'Zambezi Flow',
    artistName: 'Wizzy Sandando',
    genre: 'workout',
    album: 'Lusaka Vibes',
    coverImage: '/backgrounds/bg6.jpg',
    plays: 175,
    downloads: 6,
    revenue: 3.70,
    price: 0.99,
    baseFreq: 293.66,
    status: 'approved'
  },
  {
    _id: '650000000000000000000204',
    title: 'Morning Grace',
    artistName: 'Kabombo Kangombe',
    genre: 'worship',
    album: 'Sunrise',
    coverImage: '/backgrounds/bg7.jpg',
    plays: 122,
    downloads: 5,
    revenue: 2.99,
    price: 0.99,
    baseFreq: 329.63,
    status: 'approved'
  },
  {
    _id: '650000000000000000000205',
    title: 'Highway Drive',
    artistName: 'Wizzy Sandando',
    genre: 'driving',
    album: 'Open Road',
    coverImage: '/backgrounds/bg1.jpg',
    plays: 98,
    downloads: 3,
    revenue: 1.89,
    price: 0.99,
    baseFreq: 392.0,
    status: 'approved'
  }
];

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PENDING_SONGS)) {
        db.createObjectStore(STORE_PENDING_SONGS, { keyPath: '_id' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cachePendingSongMetadataIDB(song) {
  if (!song || !song._id) return false;
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_PENDING_SONGS, 'readwrite');
      tx.objectStore(STORE_PENDING_SONGS).put({
        ...song,
        cachedAt: Date.now()
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function removePendingSongMetadataIDB(songId) {
  if (!songId) return false;
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_PENDING_SONGS, 'readwrite');
      tx.objectStore(STORE_PENDING_SONGS).delete(songId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function getAllPendingSongsIDB() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_PENDING_SONGS, 'readonly');
      const req = tx.objectStore(STORE_PENDING_SONGS).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function enqueueOfflineSubmissionIDB(item) {
  if (!item || !item.id) return false;
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      tx.objectStore(STORE_SYNC_QUEUE).put(item);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function replaceOfflineSyncQueueIDB(items = []) {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      store.clear();
      items.forEach((item) => {
        if (item && item.id) store.put(item);
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function getOfflineSyncQueueIDB() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_SYNC_QUEUE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export function saveCatalogCache(songs) {
  try {
    if (Array.isArray(songs)) {
      localStorage.setItem(CATALOG_KEY, JSON.stringify(filterOutDeletedSongs(songs)));
      localStorage.setItem(CATALOG_INITIALIZED_KEY, '1');
    }
  } catch (e) {}
}

export function getCachedCatalog() {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return filterOutDeletedSongs(parsed);
    }
    if (localStorage.getItem(CATALOG_INITIALIZED_KEY) === '1') {
      return [];
    }
  } catch (e) {}
  return filterOutDeletedSongs(FALLBACK_SONGS);
}

export function getLocalSongs() {
  try {
    const raw = localStorage.getItem(LOCAL_SONGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function saveLocalSongsList(list) {
  try {
    localStorage.setItem(LOCAL_SONGS_KEY, JSON.stringify(list));
  } catch (e) {}
}

export function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  const lower = (file.name || '').toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  const lower = (file.name || '').toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext)) || lower.endsWith('.webm');
}

export function isSupportedMediaFile(file) {
  return isVideoFile(file) || isAudioFile(file);
}

function parseTrackMetadataFromFile(file) {
  const isVideo = isVideoFile(file);
  const rawName = (file.name || (isVideo ? 'Local Video' : 'Local Track')).replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const parts = rawName.split(/\s+-\s+/);
  let artistName = 'On This Device';
  let title = rawName || (isVideo ? 'Local Video' : 'Local Track');

  if (parts.length >= 2) {
    artistName = parts[0].trim() || 'On This Device';
    title = parts.slice(1).join(' - ').trim() || rawName;
  }

  // Deterministic ID so re-importing the same file updates cleanly without duplicates
  const slug = `${file.name}_${file.size}`.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 64);
  const id = `local_${slug}`;

  return {
    _id: id,
    title,
    artistName,
    genre: isVideo ? 'video' : 'device',
    album: isVideo ? 'Device Videos' : 'Device Music',
    mediaType: isVideo ? 'video' : 'audio',
    coverImage: '',
    plays: 0,
    downloads: 0,
    revenue: 0,
    price: 0,
    isLocal: true,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || (isVideo ? 'video/mp4' : 'audio/mpeg'),
    addedAt: Date.now()
  };
}

export async function importLocalAudioFiles(fileList) {
  const files = Array.from(fileList || []).filter(isSupportedMediaFile);
  if (files.length === 0) return [];

  const existing = getLocalSongs();
  const byId = new Map(existing.map((s) => [s._id, s]));
  const imported = [];

  for (const file of files) {
    const song = parseTrackMetadataFromFile(file);
    await saveAudioBlobOffline(song, file);
    byId.set(song._id, song);
    imported.push(song);
  }

  const updated = Array.from(byId.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  saveLocalSongsList(updated);
  return imported;
}

export async function collectFilesFromDirectoryHandle(dirHandle) {
  const collected = [];
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file') {
      const file = await entry.getFile();
      if (isSupportedMediaFile(file)) collected.push(file);
    } else if (entry.kind === 'directory') {
      const nested = await collectFilesFromDirectoryHandle(entry);
      collected.push(...nested);
    }
  }
  return collected;
}

export async function removeLocalSong(songId) {
  const existing = getLocalSongs().filter((s) => s._id !== songId);
  saveLocalSongsList(existing);
  try {
    await removeAudioOffline(songId);
  } catch {}
  return existing;
}

export async function getOfflineSongIds() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const store = tx.objectStore(STORE_AUDIO);
      const req = store.getAllKeys();
      req.onsuccess = () => resolve(new Set(req.result || []));
      req.onerror = () => resolve(new Set());
    });
  } catch {
    return new Set();
  }
}

export async function getOfflineAudioRecord(songId) {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const store = tx.objectStore(STORE_AUDIO);
      const req = store.get(songId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

function notifyOfflineCacheUpdated(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smartplay:offline-cache-updated', { detail }));
  }
}

export async function getAllOfflineAudioRecords() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result : [];
        const deletedSet = getDeletedSongIdSet();
        const summaries = list
          .filter((item) => item && !deletedSet.has(String(item.id || '')))
          .map((item) => ({
            id: item.id,
            _id: item.id,
            title: item.title || 'Untitled Track',
            artistName: item.artistName || 'Unknown Artist',
            album: item.album || (item.isLocal ? 'Device Media' : 'Offline Cache'),
            genre: item.genre || (item.isLocal ? 'device' : 'offline'),
            mediaType: item.mediaType || ((item.mimeType || '').startsWith('video/') ? 'video' : 'audio'),
            showName: item.showName || '',
            episodeNumber: item.episodeNumber || 1,
            category: item.category || '',
            description: item.description || '',
            coverImage: item.coverImage || '',
            duration: item.duration || 0,
            fileName: item.fileName || '',
            isLocal: Boolean(item.isLocal),
            mimeType: item.mimeType || 'audio/mpeg',
            size: Number(item.size || item.blob?.size || 0),
            savedAt: item.savedAt || 0,
            hasBlob: Boolean(item.blob)
          }))
          .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        resolve(summaries);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getOfflineStorageInfo() {
  const records = await getAllOfflineAudioRecords();
  const totalBytes = records.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
  const deviceCount = records.filter((r) => r.isLocal).length;
  const studioCount = records.length - deviceCount;

  let usageBytes = totalBytes;
  let quotaBytes = 0;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est?.usage === 'number') usageBytes = est.usage;
      if (typeof est?.quota === 'number') quotaBytes = est.quota;
    }
  } catch {}

  return {
    cachedCount: records.length,
    studioCount,
    deviceCount,
    totalBytes,
    usageBytes,
    quotaBytes
  };
}

export async function saveAudioBlobOffline(song, blob) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    const store = tx.objectStore(STORE_AUDIO);
    const inferredMime = blob.type || song.mimeType || (song.mediaType === 'video' ? 'video/mp4' : 'audio/mpeg');
    const inferredType = song.mediaType || (inferredMime.startsWith('video/') ? 'video' : 'audio');
    store.put({
      id: song._id,
      title: song.title || 'Untitled Track',
      artistName: song.artistName || 'Unknown Artist',
      album: song.album || '',
      genre: song.genre || '',
      mediaType: inferredType,
      showName: song.showName || '',
      episodeNumber: song.episodeNumber || 1,
      category: song.category || '',
      description: song.description || '',
      coverImage: song.coverImage || '',
      duration: Number(song.duration || 0),
      fileName: song.fileName || '',
      isLocal: Boolean(song.isLocal || String(song._id).startsWith('local_')),
      mimeType: inferredMime,
      size: blob.size,
      blob,
      savedAt: Date.now()
    });
    tx.oncomplete = () => {
      notifyOfflineCacheUpdated({ action: 'save', songId: song._id });
      resolve(true);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeAudioOffline(songId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).delete(songId);
    tx.oncomplete = () => {
      notifyOfflineCacheUpdated({ action: 'remove', songId });
      resolve(true);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllOfflineAudio({ includeLocal = false } = {}) {
  const records = await getAllOfflineAudioRecords();
  const targets = includeLocal ? records : records.filter((r) => !r.isLocal);
  if (targets.length === 0) return 0;

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    const store = tx.objectStore(STORE_AUDIO);
    targets.forEach((rec) => store.delete(rec.id));
    tx.oncomplete = () => {
      notifyOfflineCacheUpdated({ action: 'clear', count: targets.length });
      resolve(targets.length);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function fetchAndCacheSongOffline(song) {
  if (!song || !song._id || isSongDeletedLocally(song._id)) return null;
  const existing = await getOfflineAudioRecord(song._id);
  if (existing && existing.blob) return existing;
  if (song?.isLocal) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You are offline. Connect to download new songs, or play already cached tracks.');
  }

  let url = `${BASE_URL}/api/music/songs/stream/${song._id}`;
  if (song?.status === 'pending') {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (token && !token.startsWith('offline.')) {
      url += `?token=${encodeURIComponent(token)}`;
    }
  }
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404 || res.status === 410) {
      markSongsDeletedLocally([song._id]);
      removeAudioOffline(song._id).catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:songs-deleted', { detail: { ids: [String(song._id)] } }));
      }
    }
    throw new Error(`Failed to cache audio (${res.status})`);
  }
  const blob = await res.blob();
  await saveAudioBlobOffline(song, blob);
  return { id: song._id, blob, mimeType: blob.type || 'audio/mpeg' };
}

export async function syncAllSongsOffline(songs, onProgress, options = {}) {
  let completed = 0;
  let cachedCount = 0;
  let failedCount = 0;

  for (const song of songs) {
    if (options.signal?.aborted) break;
    try {
      const result = await fetchAndCacheSongOffline(song);
      if (result) cachedCount += 1;
    } catch (e) {
      failedCount += 1;
      console.warn('Offline sync failed for', song.title, e);
    }
    completed += 1;
    if (onProgress) onProgress(completed, songs.length, song, { cachedCount, failedCount });
  }

  return { cachedCount, failedCount, total: songs.length };
}

// Synthesize a warm, musical 16-second harmonic loop WAV in browser if user plays an un-cached demo track offline
export function synthesizeFallbackWavBlob(song) {
  const sampleRate = 22050;
  const durationSec = 16;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const root = Number(song?.baseFreq) || 220;
  // 4-bar progression (I - VI - IV - V) using smooth ratios
  const chords = [
    [1, 1.25, 1.5],
    [0.8409, 1, 1.25],
    [0.6674, 0.8409, 1],
    [0.7492, 0.9439, 1.1225]
  ];
  const barSec = durationSec / chords.length;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.min(chords.length - 1, Math.floor(t / barSec));
    const localT = t - barIdx * barSec;
    const chord = chords[barIdx];
    const barEnv = Math.sin(Math.min(1, localT / 0.25) * (Math.PI / 2)) * Math.sin(Math.min(1, (barSec - localT) / 0.25) * (Math.PI / 2));
    const pulse = 0.72 + 0.28 * Math.sin(2 * Math.PI * 2 * t);
    const pad =
      0.16 * Math.sin(2 * Math.PI * root * chord[0] * t) +
      0.11 * Math.sin(2 * Math.PI * root * chord[1] * t) +
      0.09 * Math.sin(2 * Math.PI * root * chord[2] * t) +
      0.12 * Math.sin(2 * Math.PI * (root * 0.5 * chord[0]) * t) * pulse;
    const fadeEdge = Math.min(1, t / 0.08, (durationSec - t) / 0.08);
    const sample = Math.max(-0.95, Math.min(0.95, pad * barEnv * fadeEdge));
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function getOfflineReadinessStatus(catalogSongs = []) {
  const effectiveCatalog = Array.isArray(catalogSongs) && catalogSongs.length > 0 ? catalogSongs : getCachedCatalog();
  const ids = await getOfflineSongIds();
  const nonLocalCatalog = effectiveCatalog.filter((s) => s?._id && !s.isLocal);
  const cachedCatalogCount = nonLocalCatalog.filter((s) => ids.has(s._id)).length;
  const catalogTotal = nonLocalCatalog.length;
  const audioPercent = catalogTotal > 0 ? Math.round((cachedCatalogCount / catalogTotal) * 100) : 100;

  let serviceWorkerReady = false;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      serviceWorkerReady = Boolean(navigator.serviceWorker.controller || (await navigator.serviceWorker.getRegistration()));
    }
  } catch {}

  let cacheStorageAssets = 0;
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      for (const key of keys) {
        const cache = await caches.open(key);
        const entries = await cache.keys();
        cacheStorageAssets += entries.length;
      }
    }
  } catch {}

  return {
    serviceWorkerReady,
    cacheStorageAssets,
    cachedCatalogCount,
    catalogTotal,
    audioPercent,
    totalOfflineTracks: ids.size,
    isFullyReady: cachedCatalogCount >= catalogTotal && (serviceWorkerReady || cacheStorageAssets > 0)
  };
}

// Resolves a playable audio URL (uses IndexedDB blob if offline/saved/local, or fetches & caches in background)
export async function resolvePlayableUrl(song) {
  if (!song || !song._id) return null;

  if (isSongDeletedLocally(song._id)) {
    removeAudioOffline(song._id).catch(() => {});
    return { deleted: true };
  }

  const cached = await getOfflineAudioRecord(song._id);
  if (cached && cached.blob && cached.blob.size > 0) {
    return { url: URL.createObjectURL(cached.blob), isObjectUrl: true, offlineReady: true };
  }

  if (song.isLocal || String(song._id).startsWith('local_') || String(song._id).startsWith('off_')) {
    return null;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const wavBlob = synthesizeFallbackWavBlob(song);
    return { url: URL.createObjectURL(wavBlob), isObjectUrl: true, offlineReady: false };
  }

  // Online: stream directly and cache in background for future offline playback
  let streamUrl = `${BASE_URL}/api/music/songs/stream/${song._id}`;
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  if (token && !token.startsWith('offline.')) {
    streamUrl += `?token=${encodeURIComponent(token)}`;
  }
  fetchAndCacheSongOffline(song).catch(() => {});
  return { url: streamUrl, isObjectUrl: false, offlineReady: false };
}

function getExtFromMimeOrName(mime, fileName, mediaType = 'audio') {
  if (fileName && fileName.includes('.')) {
    return fileName.split('.').pop().toLowerCase();
  }
  const m = (mime || '').toLowerCase();
  if (m.includes('quicktime')) return 'mov';
  if (m.includes('x-matroska')) return 'mkv';
  if (m.includes('x-msvideo')) return 'avi';
  if (m.includes('3gpp')) return '3gp';
  if (m.includes('x-m4v')) return 'm4v';
  if (m.includes('video/mp4')) return 'mp4';
  if (m.includes('webm')) return 'webm';
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('flac')) return 'flac';
  if (m.includes('aac') || m.includes('audio/mp4') || m.includes('m4a')) return 'm4a';
  return mediaType === 'video' ? 'mp4' : 'mp3';
}

// Downloads a song to the user's device (works both online and 100% offline from IndexedDB)
export async function downloadSongFile(song) {
  if (!song || !song._id || isSongDeletedLocally(song._id)) return;
  const safeName = (song.title || 'track').replace(/[^a-z0-9\-_\s()]/gi, '').trim() || 'track';

  const triggerBlobDownload = (blob, mime) => {
    const ext = getExtFromMimeOrName(mime || blob.type, song.fileName, song.mediaType);
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${safeName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
  };

  const cached = await getOfflineAudioRecord(song._id);
  if (cached && cached.blob) {
    if (typeof window !== 'undefined' && !navigator.onLine) {
      window.dispatchEvent(new CustomEvent('smartplay:offline-activity', { detail: { songId: song._id, type: 'download' } }));
    }
    triggerBlobDownload(cached.blob, cached.mimeType);
    return;
  }

  if (song.isLocal || String(song._id).startsWith('local_')) {
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    window.dispatchEvent(new CustomEvent('smartplay:offline-activity', { detail: { songId: song._id, type: 'download' } }));
    const wavBlob = synthesizeFallbackWavBlob(song);
    triggerBlobDownload(wavBlob, 'audio/wav');
    return;
  }

  try {
    // Fetch via download endpoint (increments download count & earnings on server) and save blob offline too
    let downloadUrl = `${BASE_URL}/api/music/songs/download/${song._id}`;
    if (song?.status === 'pending') {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      if (token && !token.startsWith('offline.')) {
        downloadUrl += `?token=${encodeURIComponent(token)}`;
      }
    }
    const res = await fetch(downloadUrl);
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    saveAudioBlobOffline(song, blob).catch(() => {});
    triggerBlobDownload(blob, blob.type);
  } catch {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:offline-activity', { detail: { songId: song._id, type: 'download' } }));
    }
    const wavBlob = synthesizeFallbackWavBlob(song);
    triggerBlobDownload(wavBlob, 'audio/wav');
  }
}
