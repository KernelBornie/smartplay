import { useState, useEffect, useMemo, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import {
  getLyricsForTrack,
  getActiveLyricIndex,
  saveCustomLyrics,
  clearCustomLyrics,
  formatLrcTimestamp
} from '../services/lyricsService';

function formatShortTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function LiveLyricsPanel({ variant = 'popover', onClose, bottom = '96px' }) {
  const { currentTrack, currentTime, duration, isPlaying, seek } = usePlayer();

  const [lyricsVersion, setLyricsVersion] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [userScrolledAway, setUserScrolledAway] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');

  const scrollContainerRef = useRef(null);
  const lineRefs = useRef([]);
  const textareaRef = useRef(null);
  const programmaticScrollRef = useRef(false);

  useEffect(() => {
    const onLyricsUpdated = (e) => {
      if (!e?.detail?.trackId || e.detail.trackId === currentTrack?._id) {
        setLyricsVersion((v) => v + 1);
      }
    };
    window.addEventListener('smartplay:lyrics-updated', onLyricsUpdated);
    return () => window.removeEventListener('smartplay:lyrics-updated', onLyricsUpdated);
  }, [currentTrack?._id]);

  // Reset scroll & editor when track changes
  useEffect(() => {
    setEditing(false);
    setUserScrolledAway(false);
    setAutoScroll(true);
    lineRefs.current = [];
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [currentTrack?._id]);

  const lyricsData = useMemo(() => {
    void lyricsVersion;
    return getLyricsForTrack(currentTrack, duration);
  }, [currentTrack, duration, lyricsVersion]);

  const activeIndex = useMemo(
    () => getActiveLyricIndex(lyricsData.lines, currentTime),
    [lyricsData.lines, currentTime]
  );

  const scrollActiveLineToCenter = (behavior = 'smooth') => {
    const container = scrollContainerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    programmaticScrollRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior
    });
    window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 350);
  };

  // Auto-scroll smoothly whenever the active lyric line advances
  useEffect(() => {
    if (!autoScroll || userScrolledAway || editing || activeIndex < 0) return;
    scrollActiveLineToCenter('smooth');
  }, [activeIndex, autoScroll, userScrolledAway, editing]);

  const handleManualScrollInteraction = () => {
    if (programmaticScrollRef.current) return;
    if (autoScroll) {
      setUserScrolledAway(true);
    }
  };

  const handleResyncScroll = () => {
    setAutoScroll(true);
    setUserScrolledAway(false);
    scrollActiveLineToCenter('smooth');
  };

  const handleOpenEditor = () => {
    setDraftText(lyricsData.rawText || '');
    setEditing(true);
  };

  const handleStampTimestamp = () => {
    const stamp = formatLrcTimestamp(currentTime);
    const el = textareaRef.current;
    if (!el) {
      setDraftText((prev) => `${stamp} ${prev}`.trim());
      return;
    }

    const start = el.selectionStart || 0;
    const value = draftText;
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndRaw = value.indexOf('\n', start);
    const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw;
    const existingLine = value.slice(lineStart, lineEnd).replace(/^(\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]\s*)+/, '');
    const updated = `${value.slice(0, lineStart)}${stamp} ${existingLine}${value.slice(lineEnd)}`;
    setDraftText(updated);
  };

  const handleSaveLyrics = (e) => {
    e.preventDefault();
    if (!currentTrack?._id) return;
    saveCustomLyrics(currentTrack._id, draftText);
    setEditing(false);
    setUserScrolledAway(false);
    setAutoScroll(true);
  };

  const handleResetDefault = () => {
    if (!currentTrack?._id) return;
    clearCustomLyrics(currentTrack._id);
    setEditing(false);
    setUserScrolledAway(false);
    setAutoScroll(true);
  };

  if (!currentTrack) return null;

  const isPopover = variant === 'popover';

  const containerStyle = isPopover
    ? {
        position: 'fixed',
        bottom,
        right: '20px',
        width: '360px',
        maxWidth: 'calc(100vw - 32px)',
        background: 'rgba(18, 18, 22, 0.98)',
        backdropFilter: 'blur(14px)',
        border: '1px solid #2f2f35',
        borderRadius: '14px',
        padding: '14px 16px',
        zIndex: 1002,
        boxShadow: '0 16px 40px rgba(0,0,0,0.72)'
      }
    : {
        background: '#141414',
        border: '1px solid #262626',
        borderRadius: '14px',
        padding: '18px 20px',
        marginTop: '24px',
        textAlign: 'left'
      };

  const viewportHeight = isPopover ? '270px' : '290px';

  return (
    <div style={containerStyle}>
      {/* Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '8px',
        flexWrap: 'wrap',
        marginBottom: '12px'
      }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '14px', color: '#fff' }}>📜 Live Lyrics</strong>
            <span style={{
              fontSize: '10px',
              fontWeight: '700',
              padding: '2px 7px',
              borderRadius: '10px',
              background: isPlaying ? '#1db95422' : '#262626',
              color: isPlaying ? '#1db954' : '#999',
              border: isPlaying ? '1px solid #1db95455' : '1px solid #333'
            }}>
              {lyricsData.isCustom ? 'Custom LRC' : lyricsData.isTimed ? '● Synced' : 'Auto-Timed'}
            </span>
          </div>
          <div style={{
            fontSize: '11px',
            color: '#888',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            marginTop: '2px'
          }}>
            {currentTrack.title} · {currentTrack.artistName || 'Unknown Artist'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {!editing && (
            <button
              type="button"
              onClick={() => {
                if (autoScroll && !userScrolledAway) {
                  setAutoScroll(false);
                } else {
                  handleResyncScroll();
                }
              }}
              title="Toggle auto-scrolling with song playback"
              style={{
                padding: '4px 9px',
                borderRadius: '12px',
                fontSize: '11px',
                fontWeight: '600',
                background: autoScroll && !userScrolledAway ? '#1db95422' : '#222',
                border: autoScroll && !userScrolledAway ? '1px solid #1db954' : '1px solid #383838',
                color: autoScroll && !userScrolledAway ? '#1db954' : '#ccc',
                cursor: 'pointer'
              }}
            >
              {autoScroll && !userScrolledAway ? 'Auto-Scroll On' : 'Auto-Scroll Off'}
            </button>
          )}
          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : handleOpenEditor())}
            style={{
              padding: '4px 9px',
              borderRadius: '12px',
              fontSize: '11px',
              background: '#222',
              border: '1px solid #383838',
              color: '#ddd',
              cursor: 'pointer'
            }}
          >
            {editing ? 'View' : '✎ Edit'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close live lyrics"
              style={{
                background: 'none',
                border: 'none',
                color: '#888',
                fontSize: '16px',
                cursor: 'pointer',
                padding: '0 2px'
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form onSubmit={handleSaveLyrics} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', color: '#888' }}>
              Supports LRC tags like [00:15.00] or plain lines
            </span>
            <button
              type="button"
              onClick={handleStampTimestamp}
              style={{
                padding: '4px 10px',
                borderRadius: '8px',
                background: '#1db95422',
                border: '1px solid #1db95455',
                color: '#1db954',
                fontSize: '11px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              ⏱ Stamp {formatLrcTimestamp(currentTime)}
            </button>
          </div>

          <textarea
            ref={textareaRef}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={9}
            placeholder="[00:00.00] First line of lyrics..."
            style={{
              width: '100%',
              background: '#1c1c1c',
              border: '1px solid #333',
              borderRadius: '10px',
              color: '#fff',
              padding: '10px',
              fontSize: '12px',
              fontFamily: 'monospace',
              lineHeight: 1.5,
              resize: 'vertical'
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            {lyricsData.isCustom ? (
              <button
                type="button"
                onClick={handleResetDefault}
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  background: '#2a1818',
                  border: '1px solid #e74c3c44',
                  color: '#e74c3c',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                Reset Default
              </button>
            ) : (
              <span />
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setEditing(false)}
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  background: '#222',
                  border: '1px solid #333',
                  color: '#ccc',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  background: '#1db954',
                  border: 'none',
                  color: '#000',
                  fontWeight: '700',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                Save Lyrics
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div style={{ position: 'relative' }}>
          <div
            ref={scrollContainerRef}
            onWheel={handleManualScrollInteraction}
            onTouchMove={handleManualScrollInteraction}
            style={{
              height: viewportHeight,
              overflowY: 'auto',
              padding: '28px 6px',
              background: 'linear-gradient(180deg, rgba(16,24,19,0.55), rgba(14,14,16,0.95))',
              borderRadius: '10px',
              border: '1px solid #232824',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              position: 'relative',
              scrollBehavior: 'smooth'
            }}
          >
            {lyricsData.lines.length === 0 ? (
              <div style={{ color: '#888', textAlign: 'center', marginTop: '60px', fontSize: '13px' }}>
                No lyrics available yet. Click Edit to add synchronized lyrics.
              </div>
            ) : (
              lyricsData.lines.map((line, idx) => {
                const isActive = idx === activeIndex;
                const isPast = idx < activeIndex;
                return (
                  <button
                    key={line.id}
                    ref={(el) => {
                      lineRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => {
                      seek(line.time);
                      setUserScrolledAway(false);
                      setAutoScroll(true);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: '10px',
                      textAlign: 'left',
                      width: '100%',
                      padding: isActive ? '10px 12px' : '7px 12px',
                      borderRadius: '8px',
                      border: isActive ? '1px solid #1db95444' : '1px solid transparent',
                      background: isActive ? 'rgba(29, 185, 84, 0.14)' : 'transparent',
                      color: isActive ? '#ffffff' : isPast ? '#666' : '#b8b8b8',
                      fontSize: isActive ? '15px' : '13px',
                      fontWeight: isActive ? '700' : '500',
                      lineHeight: 1.45,
                      cursor: 'pointer',
                      transition: 'all 0.22s ease',
                      transform: isActive ? 'scale(1.01)' : 'scale(1)'
                    }}
                    title={`Jump to ${formatShortTime(line.time)}`}
                  >
                    <span style={{
                      fontSize: '10px',
                      fontFamily: 'monospace',
                      color: isActive ? '#1db954' : '#555',
                      flexShrink: 0,
                      minWidth: '34px'
                    }}>
                      {formatShortTime(line.time)}
                    </span>
                    <span style={{
                      textShadow: isActive ? '0 0 14px rgba(29, 185, 84, 0.35)' : 'none'
                    }}>
                      {line.text}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {userScrolledAway && (
            <button
              type="button"
              onClick={handleResyncScroll}
              style={{
                position: 'absolute',
                bottom: '12px',
                right: '14px',
                padding: '6px 12px',
                borderRadius: '16px',
                background: '#1db954',
                color: '#000',
                border: 'none',
                fontSize: '11px',
                fontWeight: '700',
                boxShadow: '0 4px 14px rgba(0,0,0,0.5)',
                cursor: 'pointer'
              }}
            >
              ↻ Sync to Active Line
            </button>
          )}
        </div>
      )}

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: '8px',
        fontSize: '11px',
        color: '#777'
      }}>
        <span>Tap any line to seek</span>
        <span>{formatShortTime(currentTime)} / {formatShortTime(duration)}</span>
      </div>
    </div>
  );
}
