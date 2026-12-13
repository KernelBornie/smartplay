import { useState, useEffect, useMemo } from 'react';
import { resolveAssetUrl } from '../config';
import {
  SHARE_CARD_THEMES,
  buildTrackShareUrl,
  buildPlaylistShareUrl,
  downloadShareCardPng
} from '../services/shareService';

export default function ShareModal({ item, type = 'track', onClose }) {
  const [themeId, setThemeId] = useState('emerald');
  const [copied, setCopied] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');

  useEffect(() => {
    if (!item) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  const shareUrl = useMemo(() => {
    if (!item) return '';
    return type === 'playlist' ? buildPlaylistShareUrl(item) : buildTrackShareUrl(item);
  }, [item, type]);

  if (!item) return null;

  const theme = SHARE_CARD_THEMES[themeId] || SHARE_CARD_THEMES.emerald;
  const title = type === 'playlist' ? item.name || 'Custom Playlist' : item.title || 'Untitled Track';
  const subtitle = type === 'playlist'
    ? `${(item.songs || []).length} ${(item.songs || []).length === 1 ? 'track' : 'tracks'}${item.description ? ` · ${item.description}` : ''}`
    : `${item.artistName || 'Unknown Artist'}${item.genre ? ` · ${item.genre.toUpperCase()}` : ''}`;

  const coverPath = type === 'playlist'
    ? item.songs?.find((s) => s.coverImage)?.coverImage || ''
    : item.coverImage || '';
  const coverUrl = coverPath ? resolveAssetUrl(coverPath) : '';

  const handleCopyLink = async () => {
    setStatusNotice('');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.getElementById('smartplay-share-url-input');
        if (input) {
          input.select();
          document.execCommand('copy');
        }
      }
      setCopied(true);
      setStatusNotice('Share link copied to clipboard!');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatusNotice('Select and copy the link above.');
    }
  };

  const handleDownloadCard = async () => {
    setDownloadingCard(true);
    setStatusNotice('');
    try {
      await downloadShareCardPng({ type, item, themeId, shareUrl });
      setStatusNotice('Share card PNG downloaded!');
    } catch {
      setStatusNotice('Could not generate share card image.');
    } finally {
      setDownloadingCard(false);
    }
  };

  const handleNativeShare = async () => {
    setStatusNotice('');
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${title} — SmartPlay`,
          text: type === 'playlist'
            ? `Check out the "${title}" playlist on SmartPlay!`
            : `Listen to "${title}" by ${item.artistName || 'Artist'} on SmartPlay!`,
          url: shareUrl
        });
        setStatusNotice('Shared successfully!');
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopyLink();
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2500,
        background: 'rgba(0,0,0,0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '500px',
          background: '#141417',
          border: '1px solid #2e2e34',
          borderRadius: '18px',
          padding: '22px',
          color: '#fff',
          boxShadow: '0 24px 56px rgba(0,0,0,0.7)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px' }}>
              Share {type === 'playlist' ? 'Playlist' : 'Track'}
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#888' }}>
              Copy a direct link or download a visual share card
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            style={{ background: 'none', border: 'none', color: '#888', fontSize: '18px', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>

        {/* Card Theme Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '11px', color: '#888', fontWeight: '600' }}>CARD STYLE:</span>
          {Object.values(SHARE_CARD_THEMES).map((t) => {
            const active = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeId(t.id)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '14px',
                  border: active ? `1px solid ${t.accent}` : '1px solid #333',
                  background: active ? t.badgeBg : '#1e1e22',
                  color: active ? t.accent : '#ccc',
                  fontSize: '11px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Visual Share Card Preview */}
        <div
          aria-label="Share card preview"
          style={{
            background: `linear-gradient(135deg, ${theme.bgStart}, ${theme.bgEnd})`,
            border: `1px solid ${theme.border}`,
            borderRadius: '16px',
            padding: '18px',
            marginBottom: '16px',
            boxShadow: '0 10px 26px rgba(0,0,0,0.45)'
          }}
        >
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            {coverUrl ? (
              <img
                src={coverUrl}
                alt=""
                style={{ width: '92px', height: '92px', borderRadius: '12px', objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <div style={{
                width: '92px',
                height: '92px',
                borderRadius: '12px',
                background: `linear-gradient(135deg, ${theme.accent}, #151515)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '36px',
                flexShrink: 0
              }}>
                {type === 'playlist' ? '🎶' : '🎵'}
              </div>
            )}

            <div style={{ minWidth: 0, flex: 1 }}>
              <span style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: '10px',
                background: theme.badgeBg,
                border: `1px solid ${theme.border}`,
                color: theme.accent,
                fontSize: '10px',
                fontWeight: '800',
                letterSpacing: '0.5px',
                marginBottom: '6px'
              }}>
                {type === 'playlist' ? 'SMARTPLAY PLAYLIST' : 'SMARTPLAY TRACK'}
              </span>
              <div style={{
                fontSize: '18px',
                fontWeight: '800',
                color: '#fff',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                {title}
              </div>
              <div style={{
                fontSize: '12px',
                color: '#b4b4be',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: '3px'
              }}>
                {subtitle}
              </div>
              {/* Decorative mini waveform */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', marginTop: '10px', height: '16px' }}>
                {[8, 14, 11, 16, 9, 15, 12, 7, 14, 10, 16, 11].map((h, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: '4px',
                      height: `${h}px`,
                      borderRadius: '2px',
                      background: idx % 2 === 0 ? theme.accent : `${theme.accent}77`
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div style={{
            borderTop: '1px solid rgba(255,255,255,0.08)',
            marginTop: '14px',
            paddingTop: '10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            fontSize: '11px'
          }}>
            <span style={{ color: theme.accent, fontWeight: '700' }}>SmartPlay Music</span>
            <span style={{
              color: '#888',
              fontFamily: 'monospace',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}>
              {shareUrl.replace(/^https?:\/\//, '')}
            </span>
          </div>
        </div>

        {/* Shareable Link Input + Copy */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
          <input
            id="smartplay-share-url-input"
            type="text"
            readOnly
            value={shareUrl}
            onFocus={(e) => e.target.select()}
            aria-label="Shareable URL"
            style={{
              flex: 1,
              padding: '9px 12px',
              background: '#1c1c20',
              border: '1px solid #333',
              borderRadius: '8px',
              color: '#ddd',
              fontSize: '12px',
              fontFamily: 'monospace'
            }}
          />
          <button
            type="button"
            onClick={handleCopyLink}
            style={{
              padding: '9px 14px',
              background: copied ? '#1db954' : '#25252a',
              color: copied ? '#000' : '#fff',
              border: copied ? 'none' : '1px solid #3a3a40',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: '700',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            {copied ? '✓ Copied!' : '📋 Copy Link'}
          </button>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleDownloadCard}
            disabled={downloadingCard}
            style={{
              flex: 1,
              padding: '10px 14px',
              background: theme.accent,
              color: '#000',
              border: 'none',
              borderRadius: '10px',
              fontWeight: '700',
              fontSize: '13px',
              cursor: downloadingCard ? 'not-allowed' : 'pointer'
            }}
          >
            {downloadingCard ? 'Generating Card...' : '🖼 Download Card (PNG)'}
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            style={{
              padding: '10px 16px',
              background: '#222',
              color: '#fff',
              border: '1px solid #383838',
              borderRadius: '10px',
              fontWeight: '600',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            📤 Share Now
          </button>
        </div>

        {statusNotice && (
          <div style={{ marginTop: '10px', fontSize: '12px', color: '#1db954', textAlign: 'center', fontWeight: '600' }}>
            {statusNotice}
          </div>
        )}
      </div>
    </div>
  );
}
