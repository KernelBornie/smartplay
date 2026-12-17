import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { usePlayer } from '../context/PlayerContext';
import { downloadSongFile } from '../services/offlineStore';
import { resolveAssetUrl } from '../config';
import AudioVisualizer from './AudioVisualizer';
import EqualizerPanel from './EqualizerPanel';
import LiveLyricsPanel from './LiveLyricsPanel';
import SleepTimerPanel, { formatCountdown } from './SleepTimerPanel';
import AddToPlaylistModal from './AddToPlaylistModal';
import ShareModal from './ShareModal';

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function Player() {
  const {
    queue,
    currentTrack,
    currentIndex,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    isOfflineReady,
    loadingTrack,
    eqEnabled,
    eqPreset,
    playerViewMode,
    setPlayerViewMode,
    playbackRate,
    playbackRates,
    setPlaybackRate,
    videoViewMode,
    setVideoViewMode,
    isFullscreenVideo,
    toggleFullscreen,
    sleepTimerMode,
    sleepTimerRemainingSec,
    sleepTimerNotice,
    clearSleepTimerNotice,
    playerNotice,
    clearPlayerNotice,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    closePlayer,
    refreshOfflineFlag
  } = usePlayer();

  const [downloading, setDownloading] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showEq, setShowEq] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);

  useEffect(() => {
    if (!showQueue) return undefined;
    const autoCloseTimer = window.setTimeout(() => {
      setShowQueue(false);
    }, 60000);
    return () => window.clearTimeout(autoCloseTimer);
  }, [showQueue]);

  if (!currentTrack && !playerNotice) return null;

  const isMini = playerViewMode === 'mini';
  const isPill = playerViewMode === 'pill';
  const sleepActive = sleepTimerMode !== 'off';
  const sleepBadgeText =
    sleepTimerMode === 'end_of_track'
      ? 'End'
      : sleepTimerMode === 'duration'
      ? formatCountdown(sleepTimerRemainingSec)
      : '';
  const popoverBottom = isMini ? '176px' : isPill ? '82px' : '96px';
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const togglePopover = (target) => {
    setShowLyrics(target === 'lyrics' ? (v) => !v : false);
    setShowEq(target === 'eq' ? (v) => !v : false);
    setShowQueue(target === 'queue' ? (v) => !v : false);
    setShowSleepTimer(target === 'sleep' ? (v) => !v : false);
  };

  const cyclePlaybackRate = () => {
    const rates = Array.isArray(playbackRates) && playbackRates.length > 0 ? playbackRates : [0.75, 1, 1.25, 1.5, 2];
    const idx = rates.indexOf(playbackRate);
    const next = rates[(idx + 1) % rates.length];
    setPlaybackRate(next);
  };

  const isVideo =
    currentTrack?.mediaType === 'video' ||
    String(currentTrack?.mimeType || '').toLowerCase().startsWith('video/') ||
    /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp)(\?|$)/i.test(String(currentTrack?.fileUrl || currentTrack?.fileName || ''));
  const isPodcast = currentTrack?.mediaType === 'podcast';

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadSongFile(currentTrack);
      await refreshOfflineFlag(currentTrack._id);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      {playerNotice && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: currentTrack ? (isMini ? '176px' : isPill ? '82px' : '92px') : '24px',
            left: '20px',
            maxWidth: 'calc(100vw - 40px)',
            background: '#1a1510',
            border: '1px solid #f39c1266',
            color: '#f7c568',
            padding: '8px 12px',
            borderRadius: '10px',
            fontSize: '12px',
            fontWeight: '600',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            zIndex: 1005,
            boxShadow: '0 8px 24px rgba(0,0,0,0.55)'
          }}
        >
          <span>⏭ {playerNotice}</span>
          <button
            type="button"
            onClick={clearPlayerNotice}
            aria-label="Dismiss playback notice"
            style={{ background: 'none', border: 'none', color: '#f7c568', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {currentTrack && (
        <>
      {showEq && (
        <EqualizerPanel
          variant="popover"
          bottom={popoverBottom}
          onClose={() => setShowEq(false)}
        />
      )}

      {showLyrics && (
        <LiveLyricsPanel
          variant="popover"
          bottom={popoverBottom}
          onClose={() => setShowLyrics(false)}
        />
      )}

      {showSleepTimer && (
        <SleepTimerPanel
          variant="popover"
          bottom={popoverBottom}
          onClose={() => setShowSleepTimer(false)}
        />
      )}

      {playlistTarget && (
        <AddToPlaylistModal
          song={playlistTarget}
          onClose={() => setPlaylistTarget(null)}
        />
      )}

      {shareTarget && (
        <ShareModal
          item={shareTarget}
          type="track"
          onClose={() => setShareTarget(null)}
        />
      )}

      {showQueue && (
        <div style={{
          position: 'fixed',
          bottom: popoverBottom,
          right: '20px',
          width: '320px',
          maxWidth: 'calc(100vw - 40px)',
          maxHeight: '360px',
          overflowY: 'auto',
          background: '#161616',
          border: '1px solid #333',
          borderRadius: '12px',
          padding: '14px',
          zIndex: 1001,
          boxShadow: '0 12px 32px rgba(0,0,0,0.6)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <strong style={{ fontSize: '14px' }}>Up Next ({queue.length})</strong>
            <button onClick={() => setShowQueue(false)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {queue.map((song, idx) => {
              const active = song._id === currentTrack._id;
              return (
                <div
                  key={song._id || idx}
                  onClick={() => playTrack(song)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px',
                    borderRadius: '8px',
                    background: active ? '#1db95422' : '#1f1f1f',
                    border: active ? '1px solid #1db954' : '1px solid transparent',
                    cursor: 'pointer'
                  }}
                >
                  <span style={{ width: '20px', fontSize: '12px', color: active ? '#1db954' : '#888' }}>
                    {active ? (isPlaying ? '▶' : '⏸') : idx + 1}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {song.title}
                    </div>
                    <div style={{ fontSize: '11px', color: '#888', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {song.artistName || 'Unknown'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sleep Timer Expired Notice */}
      {sleepTimerNotice && (
        <div style={{
          position: 'fixed',
          bottom: isMini ? '176px' : isPill ? '82px' : '92px',
          right: '20px',
          background: '#1c1810',
          border: '1px solid #f39c1266',
          color: '#f39c12',
          padding: '8px 12px',
          borderRadius: '10px',
          fontSize: '12px',
          fontWeight: '600',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          zIndex: 1004,
          boxShadow: '0 8px 24px rgba(0,0,0,0.55)'
        }}>
          <span>🌙 {sleepTimerNotice}</span>
          <button
            type="button"
            onClick={clearSleepTimerNotice}
            style={{ background: 'none', border: 'none', color: '#f39c12', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Mode 3: Collapsed Ultra-Compact Floating Pill */}
      {isPill && (
        <div
          aria-label="Collapsed mini player"
          style={{
            position: 'fixed',
            bottom: '18px',
            right: '18px',
            zIndex: 1000,
            background: 'rgba(18, 18, 22, 0.96)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid #2e3530',
            borderRadius: '999px',
            padding: '6px 10px 6px 8px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            maxWidth: 'calc(100vw - 24px)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.65)'
          }}
        >
          {currentTrack.coverImage ? (
            <img
              src={resolveAssetUrl(currentTrack.coverImage)}
              alt=""
              style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1px solid #1db95466' }}
            />
          ) : (
            <div style={{
              width: '34px', height: '34px', borderRadius: '50%',
              background: '#1db954', color: '#000',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '15px', fontWeight: 'bold', flexShrink: 0
            }}>
              🎵
            </div>
          )}

          <Link
            to={`/player/${currentTrack._id}`}
            style={{
              color: '#fff',
              fontSize: '13px',
              fontWeight: '700',
              maxWidth: '140px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {currentTrack.title}
          </Link>

          {sleepActive && (
            <button
              type="button"
              onClick={() => togglePopover('sleep')}
              title="Sleep Timer active"
              style={{
                background: '#1db95422',
                border: '1px solid #1db95455',
                color: '#1db954',
                borderRadius: '10px',
                padding: '2px 7px',
                fontSize: '11px',
                fontWeight: '700',
                cursor: 'pointer',
                fontFamily: 'monospace'
              }}
            >
              🌙 {sleepBadgeText}
            </button>
          )}

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause' : 'Play'}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              background: '#1db954',
              color: '#000',
              fontSize: '14px',
              fontWeight: 'bold',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            {loadingTrack ? '⏳' : isPlaying ? '⏸' : '▶'}
          </button>

          <button
            type="button"
            onClick={() => setPlayerViewMode('mini')}
            aria-label="Expand mini player widget"
            title="Expand floating mini player"
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              border: '1px solid #333',
              background: '#222',
              color: '#fff',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            ▴
          </button>
        </div>
      )}

      {/* Mode 2: Floating Mini Player Widget Card */}
      {isMini && (
        <div
          aria-label="Floating mini player widget"
          style={{
            position: 'fixed',
            bottom: '18px',
            right: '18px',
            width: '344px',
            maxWidth: 'calc(100vw - 24px)',
            zIndex: 1000,
            background: 'rgba(18, 18, 22, 0.97)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid #2b2f2d',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 16px 40px rgba(0,0,0,0.72)'
          }}
        >
          {/* Slim Top Progress Track */}
          <div style={{ width: '100%', height: '3px', background: '#262626' }}>
            <div style={{
              width: `${progressPct}%`,
              height: '100%',
              background: '#1db954',
              transition: 'width 0.25s linear'
            }} />
          </div>

          <div style={{ padding: '10px 12px 12px' }}>
            {/* Top Utility Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px' }}>
              <span style={{ fontSize: '10px', fontWeight: '700', letterSpacing: '0.5px', color: '#1db954', textTransform: 'uppercase' }}>
                Mini Player {sleepActive ? `· 🌙 ${sleepBadgeText}` : ''}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {isVideo && (
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    title={isFullscreenVideo ? 'Exit Fullscreen' : 'Play Video Fullscreen'}
                    style={{
                      background: isFullscreenVideo ? '#1db95422' : '#222',
                      border: isFullscreenVideo ? '1px solid #1db954' : '1px solid #333',
                      color: isFullscreenVideo ? '#1db954' : '#ddd',
                      padding: '3px 7px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    ⛶
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => togglePopover('lyrics')}
                  title="Live Lyrics"
                  style={{
                    background: showLyrics ? '#1db95422' : '#222',
                    border: showLyrics ? '1px solid #1db954' : '1px solid #333',
                    color: showLyrics ? '#1db954' : '#ddd',
                    padding: '3px 7px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer'
                  }}
                >
                  📜
                </button>
                <button
                  type="button"
                  onClick={() => togglePopover('sleep')}
                  title="Sleep Timer"
                  style={{
                    background: showSleepTimer || sleepActive ? '#1db95422' : '#222',
                    border: showSleepTimer || sleepActive ? '1px solid #1db954' : '1px solid #333',
                    color: showSleepTimer || sleepActive ? '#1db954' : '#ddd',
                    padding: '3px 7px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer'
                  }}
                >
                  🌙
                </button>
                <button
                  type="button"
                  onClick={() => setShareTarget(currentTrack)}
                  aria-label="Share track"
                  title="Share Track"
                  style={{
                    background: '#222',
                    border: '1px solid #333',
                    color: '#ddd',
                    padding: '3px 7px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer'
                  }}
                >
                  🔗
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerViewMode('pill')}
                  aria-label="Collapse to pill"
                  title="Collapse mini player to pill"
                  style={{
                    background: '#222',
                    border: '1px solid #333',
                    color: '#ddd',
                    padding: '3px 7px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer'
                  }}
                >
                  ▾
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerViewMode('bar')}
                  aria-label="Expand to full bar"
                  title="Restore full player bar"
                  style={{
                    background: '#222',
                    border: '1px solid #333',
                    color: '#ddd',
                    padding: '3px 7px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    cursor: 'pointer'
                  }}
                >
                  ⤢
                </button>
                <button
                  type="button"
                  onClick={closePlayer}
                  aria-label="Close player"
                  title="Stop & close player"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#888',
                    fontSize: '14px',
                    padding: '2px 4px',
                    cursor: 'pointer'
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Track Info & Transport Row */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                {currentTrack.coverImage ? (
                  <img
                    src={resolveAssetUrl(currentTrack.coverImage)}
                    alt=""
                    style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <div style={{
                    width: '44px', height: '44px', background: '#1db954', borderRadius: '8px',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                  }}>
                    🎵
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <Link
                    to={`/player/${currentTrack._id}`}
                    style={{
                      color: '#fff',
                      fontWeight: '700',
                      fontSize: '13px',
                      display: 'block',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    {currentTrack.title}
                  </Link>
                  <div style={{ color: '#888', fontSize: '11px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentTrack.artistName || 'Unknown'}
                  </div>
                  <div style={{ color: '#666', fontSize: '10px', marginTop: '2px', fontFamily: 'monospace' }}>
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={prevTrack}
                  title="Previous track"
                  style={{ background: 'none', border: 'none', color: '#ddd', fontSize: '16px', cursor: 'pointer' }}
                >
                  ⏮
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  title={isPlaying ? 'Pause' : 'Play'}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    border: 'none',
                    background: '#1db954',
                    color: '#000',
                    fontSize: '16px',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer'
                  }}
                >
                  {loadingTrack ? '⏳' : isPlaying ? '⏸' : '▶'}
                </button>
                <button
                  type="button"
                  onClick={() => nextTrack(false)}
                  title="Next track"
                  style={{ background: 'none', border: 'none', color: '#ddd', fontSize: '16px', cursor: 'pointer' }}
                >
                  ⏭
                </button>
              </div>
            </div>

            {/* Interactive Scrubber & Compact Visualizer */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.5}
                value={Math.min(currentTime, duration || 0)}
                onChange={(e) => seek(parseFloat(e.target.value))}
                aria-label="Mini player seek"
                style={{
                  flex: 1,
                  accentColor: '#1db954',
                  height: '4px',
                  padding: 0,
                  border: 'none',
                  background: '#333',
                  cursor: 'pointer'
                }}
              />
              <div style={{ width: '64px', flexShrink: 0 }}>
                <AudioVisualizer variant="compact" height={18} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mode 1: Full Docked Player Bar */}
      {!isMini && !isPill && (
        <div style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'rgba(20, 20, 20, 0.98)',
          backdropFilter: 'blur(12px)',
          borderTop: '1px solid #2b2b2b',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
          zIndex: 1000
        }}>
          {/* Track Info */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: '180px', flex: '0 1 260px' }}>
            {currentTrack.coverImage ? (
              <img
                src={resolveAssetUrl(currentTrack.coverImage)}
                alt=""
                style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <div style={{
                width: '48px', height: '48px', background: '#1db954', borderRadius: '8px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }}>
                🎵
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <Link
                to={`/player/${currentTrack._id}`}
                style={{
                  color: '#fff', fontWeight: 'bold', fontSize: '14px', display: 'block',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                }}
              >
                {currentTrack.title}
              </Link>
              <div style={{ color: '#888', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {isVideo ? '🎬 Video · ' : isPodcast ? '🎙️ Podcast · ' : ''}
                {currentTrack.artistName || 'Unknown'}
                {currentTrack.isLocal ? (
                  <span style={{ color: '#1db954', marginLeft: '6px' }}>📱 Device</span>
                ) : isOfflineReady ? (
                  <span style={{ color: '#1db954', marginLeft: '6px' }}>● Offline</span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Center Transport + Progress Bar */}
          <div style={{ flex: '1 1 320px', maxWidth: '520px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <button
                onClick={toggleShuffle}
                title={isShuffle ? 'Shuffle On' : 'Shuffle Off'}
                style={{
                  background: 'none', border: 'none',
                  color: isShuffle ? '#1db954' : '#888',
                  fontSize: '16px', cursor: 'pointer'
                }}
              >
                🔀
              </button>
              <button
                onClick={prevTrack}
                title="Previous track"
                style={{ background: 'none', border: 'none', color: '#fff', fontSize: '20px', cursor: 'pointer' }}
              >
                ⏮
              </button>
              <button
                onClick={togglePlay}
                title={isPlaying ? 'Pause' : 'Play'}
                style={{
                  background: '#1db954', border: 'none', color: '#000',
                  borderRadius: '50%', width: '40px', height: '40px',
                  fontSize: '18px', cursor: 'pointer', fontWeight: 'bold',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
              >
                {loadingTrack ? '⏳' : isPlaying ? '⏸' : '▶'}
              </button>
              <button
                onClick={() => nextTrack(false)}
                title="Next track"
                style={{ background: 'none', border: 'none', color: '#fff', fontSize: '20px', cursor: 'pointer' }}
              >
                ⏭
              </button>
              <button
                onClick={cycleRepeat}
                title={`Repeat: ${repeatMode}`}
                style={{
                  background: 'none', border: 'none',
                  color: repeatMode !== 'off' ? '#1db954' : '#888',
                  fontSize: '16px', cursor: 'pointer'
                }}
              >
                {repeatMode === 'one' ? '🔂' : '🔁'}
              </button>
            </div>

            <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11px', color: '#888', minWidth: '34px', textAlign: 'right' }}>
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.5}
                value={Math.min(currentTime, duration || 0)}
                onChange={(e) => seek(parseFloat(e.target.value))}
                aria-label="Seek audio position"
                style={{
                  flex: 1,
                  accentColor: '#1db954',
                  height: '4px',
                  padding: 0,
                  border: 'none',
                  background: '#333',
                  cursor: 'pointer'
                }}
              />
              <span style={{ fontSize: '11px', color: '#888', minWidth: '34px' }}>
                {formatTime(duration)}
              </span>
            </div>
          </div>

          {/* Right Controls: Visualizer, Volume, Lyrics, Sleep Timer, EQ, Queue, Playlist, Download, Mini, Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ width: '96px', flexShrink: 0 }} title="Real-time audio frequency spectrum">
              <AudioVisualizer variant="compact" height={26} />
            </div>
            <button
              onClick={toggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              style={{ background: 'none', border: 'none', color: '#fff', fontSize: '16px', cursor: 'pointer' }}
            >
              {isMuted || volume === 0 ? '🔇' : volume < 0.5 ? '🔉' : '🔊'}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              aria-label="Volume"
              style={{
                width: '66px',
                accentColor: '#1db954',
                height: '4px',
                padding: 0,
                border: 'none',
                background: '#333',
                cursor: 'pointer'
              }}
            />
            {isVideo && (
              <>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title={isFullscreenVideo ? 'Exit Fullscreen' : 'Play video in full screen'}
                  style={{
                    background: isFullscreenVideo ? '#1db954' : '#1db95422',
                    border: '1px solid #1db954',
                    color: isFullscreenVideo ? '#000' : '#1db954',
                    padding: '6px 9px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  ⛶ Fullscreen
                </button>
                <button
                  type="button"
                  onClick={() => setVideoViewMode(videoViewMode === 'minimized' ? 'floating' : videoViewMode === 'floating' ? 'cinema' : 'floating')}
                  title="Toggle video screen (PiP / Theater)"
                  style={{
                    background: videoViewMode !== 'minimized' ? '#1db95422' : '#222',
                    border: videoViewMode !== 'minimized' ? '1px solid #1db954' : '1px solid #333',
                    color: videoViewMode !== 'minimized' ? '#1db954' : '#fff',
                    padding: '6px 9px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  🎬 {videoViewMode === 'cinema' ? 'PiP' : videoViewMode === 'minimized' ? 'Show Video' : 'Theater'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={cyclePlaybackRate}
              title="Playback speed"
              style={{
                background: playbackRate !== 1 ? '#1db95422' : '#222',
                border: playbackRate !== 1 ? '1px solid #1db954' : '1px solid #333',
                color: playbackRate !== 1 ? '#1db954' : '#ddd',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={() => togglePopover('lyrics')}
              title="Synchronized Live Lyrics"
              style={{
                background: showLyrics ? '#1db95422' : '#222',
                border: showLyrics ? '1px solid #1db954' : '1px solid #333',
                color: showLyrics ? '#1db954' : '#fff',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              📜 Lyrics
            </button>
            <button
              type="button"
              onClick={() => togglePopover('sleep')}
              title="Sleep Timer"
              style={{
                background: showSleepTimer || sleepActive ? '#1db95422' : '#222',
                border: showSleepTimer || sleepActive ? '1px solid #1db954' : '1px solid #333',
                color: showSleepTimer || sleepActive ? '#1db954' : '#fff',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              🌙 {sleepActive ? sleepBadgeText : 'Sleep'}
            </button>
            <button
              type="button"
              onClick={() => togglePopover('eq')}
              title={`Equalizer & Audio Settings (${eqEnabled ? eqPreset : 'Off'})`}
              style={{
                background: showEq || (eqEnabled && eqPreset !== 'Flat') ? '#1db95422' : '#222',
                border: showEq || (eqEnabled && eqPreset !== 'Flat') ? '1px solid #1db954' : '1px solid #333',
                color: showEq || (eqEnabled && eqPreset !== 'Flat') ? '#1db954' : '#fff',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              🎚 EQ{eqEnabled && eqPreset !== 'Flat' ? ` · ${eqPreset}` : ''}
            </button>
            <button
              onClick={() => togglePopover('queue')}
              title="Show queue"
              style={{
                background: showQueue ? '#1db95422' : '#222',
                border: showQueue ? '1px solid #1db954' : '1px solid #333',
                color: showQueue ? '#1db954' : '#fff',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              ☰ {currentIndex >= 0 ? `${currentIndex + 1}/${queue.length}` : queue.length}
            </button>
            <button
              type="button"
              onClick={() => setPlaylistTarget(currentTrack)}
              title="Add current track to custom playlist"
              style={{
                background: '#222',
                border: '1px solid #333',
                color: '#fff',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              ＋ Playlist
            </button>
            <button
              type="button"
              onClick={() => setShareTarget(currentTrack)}
              title="Share track link or visual card"
              style={{
                background: '#222',
                border: '1px solid #333',
                color: '#fff',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              🔗 Share
            </button>
            <button
              onClick={handleDownload}
              disabled={downloading}
              style={{
                background: '#3498db', border: 'none', color: '#fff',
                padding: '6px 9px', borderRadius: '6px', fontSize: '12px',
                fontWeight: 'bold', cursor: 'pointer'
              }}
            >
              {downloading ? '...' : '⬇'}
            </button>
            <button
              type="button"
              onClick={() => setPlayerViewMode('mini')}
              aria-label="Collapse to floating mini player"
              title="Collapse to floating mini player widget"
              style={{
                background: '#222',
                border: '1px solid #333',
                color: '#ddd',
                padding: '6px 9px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              ▾ Mini
            </button>
            <button
              onClick={closePlayer}
              title="Stop & close player"
              style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '18px' }}
            >
              ✕
            </button>
          </div>
        </div>
      )}
        </>
      )}
    </>
  );
}