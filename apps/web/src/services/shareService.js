import { resolveAssetUrl } from '../config';

export const SHARE_CARD_THEMES = {
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    bgStart: '#0b2014',
    bgEnd: '#09090b',
    accent: '#1db954',
    badgeBg: 'rgba(29, 185, 84, 0.16)',
    border: '#1db95455'
  },
  neon: {
    id: 'neon',
    label: 'Midnight Neon',
    bgStart: '#141333',
    bgEnd: '#09090d',
    accent: '#bb86fc',
    badgeBg: 'rgba(187, 134, 252, 0.16)',
    border: '#bb86fc55'
  },
  gold: {
    id: 'gold',
    label: 'Sunset Gold',
    bgStart: '#261a08',
    bgEnd: '#0b0a09',
    accent: '#f39c12',
    badgeBg: 'rgba(243, 156, 18, 0.16)',
    border: '#f39c1255'
  }
};

function encodeBase64Url(str) {
  try {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

function decodeBase64Url(encoded) {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export function buildTrackShareUrl(song) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (!song?._id) return origin;
  const params = new URLSearchParams({ share: '1' });
  if (song.isLocal || String(song._id).startsWith('local_') || String(song._id).startsWith('off_')) {
    if (song.title) params.set('title', song.title);
    if (song.artistName) params.set('artist', song.artistName);
  }
  return `${origin}/player/${encodeURIComponent(song._id)}?${params.toString()}`;
}

export function buildPlaylistShareUrl(playlist) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (!playlist) return `${origin}/playlists`;

  const compact = {
    name: String(playlist.name || 'SmartPlay Playlist').slice(0, 80),
    description: String(playlist.description || '').slice(0, 140),
    songs: (playlist.songs || []).slice(0, 25).map((s) => ({
      _id: String(s._id || ''),
      title: String(s.title || 'Track').slice(0, 80),
      artistName: String(s.artistName || 'Unknown Artist').slice(0, 60),
      genre: s.genre || 'other',
      coverImage: s.coverImage || '',
      isLocal: Boolean(s.isLocal),
      duration: Number(s.duration || 0)
    }))
  };

  const encoded = encodeBase64Url(JSON.stringify(compact));
  const params = new URLSearchParams();
  if (playlist.id) params.set('shared', playlist.id);
  if (encoded) params.set('shareData', encoded);
  return `${origin}/playlists?${params.toString()}`;
}

export function decodeSharedPlaylistParam(rawShareData) {
  if (!rawShareData) return null;
  try {
    const json = decodeBase64Url(rawShareData);
    if (!json) return null;
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || !parsed.name) return null;
    return {
      id: `shared_${Date.now()}`,
      name: String(parsed.name),
      description: String(parsed.description || ''),
      songs: Array.isArray(parsed.songs) ? parsed.songs.filter((s) => s && s._id) : []
    };
  } catch {
    return null;
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['Untitled'];
  const lines = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 3 && ctx.measureText(`${clipped}...`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(clipped === rest ? rest : `${clipped}...`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function generateShareCardPng({ type = 'track', item, themeId = 'emerald', shareUrl = '' }) {
  const theme = SHARE_CARD_THEMES[themeId] || SHARE_CARD_THEMES.emerald;
  const width = 840;
  const height = 440;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.bgStart);
  grad.addColorStop(1, theme.bgEnd);
  drawRoundedRect(ctx, 0, 0, width, height, 28);
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle decorative glow
  const glow = ctx.createRadialGradient(180, 150, 10, 180, 150, 260);
  glow.addColorStop(0, `${theme.accent}33`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer border
  ctx.strokeStyle = `${theme.accent}55`;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 1.5, 1.5, width - 3, height - 3, 28);
  ctx.stroke();

  // Artwork block
  const artX = 48;
  const artY = 58;
  const artSize = 236;
  const coverPath = type === 'playlist'
    ? item?.songs?.find((s) => s.coverImage)?.coverImage || ''
    : item?.coverImage || '';
  const resolvedCover = coverPath ? resolveAssetUrl(coverPath) : '';
  const img = await loadImage(resolvedCover);

  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 22);
  ctx.clip();
  if (img) {
    ctx.drawImage(img, artX, artY, artSize, artSize);
  } else {
    const artGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    artGrad.addColorStop(0, theme.accent);
    artGrad.addColorStop(1, '#121212');
    ctx.fillStyle = artGrad;
    ctx.fillRect(artX, artY, artSize, artSize);
    ctx.fillStyle = '#0a0a0a';
    ctx.font = 'bold 88px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(type === 'playlist' ? '🎶' : '🎵', artX + artSize / 2, artY + artSize / 2);
  }
  ctx.restore();

  // Right text column
  const textX = 318;
  const maxTextW = width - textX - 48;

  // Badge pill
  const badgeLabel = type === 'playlist' ? 'SMARTPLAY PLAYLIST' : 'SMARTPLAY TRACK';
  ctx.font = 'bold 13px sans-serif';
  const badgeW = ctx.measureText(badgeLabel).width + 28;
  drawRoundedRect(ctx, textX, 62, badgeW, 30, 15);
  ctx.fillStyle = `${theme.accent}26`;
  ctx.fill();
  ctx.strokeStyle = `${theme.accent}88`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, textX + 14, 77);

  // Title
  const titleText = type === 'playlist' ? item?.name || 'Custom Playlist' : item?.title || 'Untitled Track';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px sans-serif';
  ctx.textBaseline = 'top';
  const titleLines = wrapTextLines(ctx, titleText, maxTextW, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, textX, 114 + idx * 46);
  });

  // Subtitle
  const subText = type === 'playlist'
    ? `${(item?.songs || []).length} tracks${item?.description ? ` · ${item.description}` : ''}`
    : `${item?.artistName || 'Unknown Artist'}${item?.genre ? ` · ${item.genre.toUpperCase()}` : ''}`;
  ctx.fillStyle = '#b5b5be';
  ctx.font = '600 20px sans-serif';
  const subY = 114 + titleLines.length * 46 + 10;
  const subLines = wrapTextLines(ctx, subText, maxTextW, 1);
  ctx.fillText(subLines[0], textX, subY);

  // Decorative audio waveform bars
  const waveY = 266;
  const barHeights = [16, 28, 42, 22, 48, 34, 24, 44, 30, 18, 38, 26, 46, 30, 20, 34, 24, 14];
  barHeights.forEach((bh, i) => {
    const bx = textX + i * 16;
    const by = waveY + (48 - bh) / 2;
    drawRoundedRect(ctx, bx, by, 8, bh, 4);
    ctx.fillStyle = i % 3 === 0 ? theme.accent : `${theme.accent}77`;
    ctx.fill();
  });

  // Footer strip
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(48, 354);
  ctx.lineTo(width - 48, 354);
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 18px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('SmartPlay Music', 48, 392);

  const shortUrl = String(shareUrl || '').replace(/^https?:\/\//, '').slice(0, 56);
  ctx.fillStyle = '#8e8e98';
  ctx.font = '14px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(shortUrl || 'Listen & share on SmartPlay', width - 48, 392);

  return canvas.toDataURL('image/png');
}

export async function downloadShareCardPng(options) {
  const dataUrl = await generateShareCardPng(options);
  const rawTitle = options?.type === 'playlist' ? options?.item?.name : options?.item?.title;
  const slug = String(rawTitle || 'smartplay')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'share';

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `smartplay-${options?.type || 'track'}-${slug}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return dataUrl;
}
