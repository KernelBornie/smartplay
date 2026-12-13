import BASE_URL from '../config';

const DB_NAME = 'smartplay-offline-db';
const DB_VERSION = 2;
const STORE_AUDIO = 'audioBlobs';
const STORE_PENDING_SONGS = 'pendingSongs';
const STORE_SYNC_QUEUE = 'syncQueue';
const CATALOG_KEY = 'smartplay_catalog_cache_v1';
const LOCAL_SONGS_KEY = 'smartplay_local_songs_v1';

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus', '.webm', '.wma'];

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
    if (Array.isArray(songs) && songs.length > 0) {
      localStorage.setItem(CATALOG_KEY, JSON.stringify(songs));
    }
  } catch (e) {}
}

export function getCachedCatalog() {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  return FALLBACK_SONGS;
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

export function isAudioFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  const lower = (file.name || '').toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function parseTrackMetadataFromFile(file) {
  const rawName = (file.name || 'Local Track').replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const parts = rawName.split(/\s+-\s+/);
  let artistName = 'On This Device';
  let title = rawName || 'Local Track';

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
    genre: 'device',
    album: 'Device Music',
    coverImage: '',
    plays: 0,
    downloads: 0,
    revenue: 0,
    price: 0,
    isLocal: true,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'audio/mpeg',
    addedAt: Date.now()
  };
}

export async function importLocalAudioFiles(fileList) {
  const files = Array.from(fileList || []).filter(isAudioFile);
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
      if (isAudioFile(file)) collected.push(file);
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
        const summaries = list
          .map((item) => ({
            id: item.id,
            _id: item.id,
            title: item.title || 'Untitled Track',
            artistName: item.artistName || 'Unknown Artist',
            album: item.album || (item.isLocal ? 'Device Music' : 'Offline Cache'),
            genre: item.genre || (item.isLocal ? 'device' : 'offline'),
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
    store.put({
      id: song._id,
      title: song.title || 'Untitled Track',
      artistName: song.artistName || 'Unknown Artist',
      album: song.album || '',
      genre: song.genre || '',
      coverImage: song.coverImage || '',
      duration: Number(song.duration || 0),
      fileName: song.fileName || '',
      isLocal: Boolean(song.isLocal || String(song._id).startsWith('local_')),
      mimeType: blob.type || song.mimeType || 'audio/mpeg',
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
  if (!res.ok) throw new Error(`Failed to cache audio (${res.status})`);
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

// Synthesize a small valid WAV blob in browser if user plays an un-cached track while completely offline
export function synthesizeFallbackWavBlob(song) {
  const sampleRate = 22050;
  const durationSec = 8;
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

  const base = song?.baseFreq || 261.63;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = 0.2 * Math.sin(2 * Math.PI * base * t) + 0.1 * Math.sin(2 * Math.PI * base * 1.5 * t);
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

// Resolves a playable audio URL (uses IndexedDB blob if offline/saved/local, or fetches & caches in background)
export async function resolvePlayableUrl(song) {
  if (!song || !song._id) return null;

  const cached = await getOfflineAudioRecord(song._id);
  if (cached && cached.blob) {
    return { url: URL.createObjectURL(cached.blob), isObjectUrl: true, offlineReady: true };
  }

  if (song.isLocal || String(song._id).startsWith('local_') || String(song._id).startsWith('off_')) {
    const wavBlob = synthesizeFallbackWavBlob(song);
    return { url: URL.createObjectURL(wavBlob), isObjectUrl: true, offlineReady: false };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const wavBlob = synthesizeFallbackWavBlob(song);
    return { url: URL.createObjectURL(wavBlob), isObjectUrl: true, offlineReady: false };
  }

  // Online: stream directly and cache in background for future offline playback
  let streamUrl = `${BASE_URL}/api/music/songs/stream/${song._id}`;
  if (song.status === 'pending') {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (token && !token.startsWith('offline.')) {
      streamUrl += `?token=${encodeURIComponent(token)}`;
    }
  }
  fetchAndCacheSongOffline(song).catch(() => {});
  return { url: streamUrl, isObjectUrl: false, offlineReady: false };
}

function getExtFromMimeOrName(mime, fileName) {
  if (fileName && fileName.includes('.')) {
    return fileName.split('.').pop().toLowerCase();
  }
  const m = (mime || '').toLowerCase();
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('flac')) return 'flac';
  if (m.includes('aac') || m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('webm')) return 'webm';
  return 'mp3';
}

// Downloads a song to the user's device (works both online and 100% offline from IndexedDB)
export async function downloadSongFile(song) {
  if (!song || !song._id) return;
  const safeName = (song.title || 'track').replace(/[^a-z0-9\-_\s()]/gi, '').trim() || 'track';

  const triggerBlobDownload = (blob, mime) => {
    const ext = getExtFromMimeOrName(mime || blob.type, song.fileName);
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
