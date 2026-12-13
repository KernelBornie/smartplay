import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { usePlayer } from '../context/PlayerContext';
import { downloadSongFile } from '../services/offlineStore';
import { resolveAssetUrl } from '../config';
import AudioVisualizer from './AudioVisualizer';
import EqualizerPanel from './EqualizerPanel';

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

  useEffect(() => {
    if (!showQueue) return undefined;
    const autoCloseTimer = window.setTimeout(() => {
      setShowQueue(false);
    }, 60000);
    return () => window.clearTimeout(autoCloseTimer);
  }, [showQueue]);

  if (!currentTrack) return null;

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
      {showEq && (
        <EqualizerPanel
          variant="popover"
          onClose={() => setShowEq(false)}
        />
      )}

      {showQueue && (
        <div style={{
          position: 'fixed',
          bottom: '96px',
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

        {/* Right Controls: Visualizer, Volume, Queue, Download, Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ width: '104px', flexShrink: 0 }} title="Real-time audio frequency spectrum">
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
              width: '72px',
              accentColor: '#1db954',
              height: '4px',
              padding: 0,
              border: 'none',
              background: '#333',
              cursor: 'pointer'
            }}
          />
          <button
            type="button"
            onClick={() => {
              setShowEq((v) => !v);
              setShowQueue(false);
            }}
            title={`Equalizer (${eqEnabled ? eqPreset : 'Off'})`}
            style={{
              background: showEq || (eqEnabled && eqPreset !== 'Flat') ? '#1db95422' : '#222',
              border: showEq || (eqEnabled && eqPreset !== 'Flat') ? '1px solid #1db954' : '1px solid #333',
              color: showEq || (eqEnabled && eqPreset !== 'Flat') ? '#1db954' : '#fff',
              padding: '6px 10px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            🎚 EQ{eqEnabled && eqPreset !== 'Flat' ? ` · ${eqPreset}` : ''}
          </button>
          <button
            onClick={() => {
              setShowQueue((v) => !v);
              setShowEq(false);
            }}
            title="Show queue"
            style={{
              background: showQueue ? '#1db95422' : '#222',
              border: showQueue ? '1px solid #1db954' : '1px solid #333',
              color: showQueue ? '#1db954' : '#fff',
              padding: '6px 10px',
              borderRadius: '6px',
              fontSize: '12px',
              cursor: 'pointer'
            }}
          >
            ☰ {currentIndex >= 0 ? `${currentIndex + 1}/${queue.length}` : queue.length}
          </button>
          <button
            onClick={handleDownload}
            disabled={downloading}
            style={{
              background: '#3498db', border: 'none', color: '#fff',
              padding: '6px 10px', borderRadius: '6px', fontSize: '12px',
              fontWeight: 'bold', cursor: 'pointer'
            }}
          >
            {downloading ? '...' : '⬇'}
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
    </>
  );
}