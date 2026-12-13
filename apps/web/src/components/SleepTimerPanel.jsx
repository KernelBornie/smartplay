import { useState } from 'react';
import { usePlayer } from '../context/PlayerContext';

export function formatCountdown(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function SleepTimerPanel({ variant = 'popover', onClose, bottom = '96px' }) {
  const {
    sleepTimerMode,
    sleepTimerMinutes,
    sleepTimerRemainingSec,
    sleepTimerNotice,
    sleepTimerPresets,
    startSleepTimer,
    extendSleepTimer,
    startSleepAfterTrack,
    cancelSleepTimer,
    clearSleepTimerNotice
  } = usePlayer();

  const [customMinutes, setCustomMinutes] = useState('20');

  const isPopover = variant === 'popover';
  const isActive = sleepTimerMode !== 'off';

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    const val = Number(customMinutes);
    if (!Number.isFinite(val) || val < 1) return;
    startSleepTimer(Math.min(240, Math.round(val)));
  };

  const containerStyle = isPopover
    ? {
        position: 'fixed',
        bottom,
        right: '20px',
        width: '330px',
        maxWidth: 'calc(100vw - 32px)',
        background: 'rgba(18, 18, 22, 0.98)',
        backdropFilter: 'blur(14px)',
        border: '1px solid #2f2f35',
        borderRadius: '14px',
        padding: '16px',
        zIndex: 1003,
        boxShadow: '0 16px 40px rgba(0,0,0,0.72)'
      }
    : {
        background: '#141414',
        border: '1px solid #262626',
        borderRadius: '14px',
        padding: '18px 20px',
        marginTop: '20px',
        textAlign: 'left'
      };

  return (
    <div style={containerStyle}>
      {/* Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '8px',
        marginBottom: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '14px', color: '#fff' }}>🌙 Sleep Timer</strong>
          {isActive && (
            <span style={{
              fontSize: '11px',
              fontWeight: '700',
              padding: '2px 8px',
              borderRadius: '10px',
              background: '#1db95422',
              color: '#1db954',
              border: '1px solid #1db95455'
            }}>
              {sleepTimerMode === 'end_of_track'
                ? 'Stops after track'
                : formatCountdown(sleepTimerRemainingSec)}
            </span>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sleep timer"
            style={{
              background: 'none',
              border: 'none',
              color: '#888',
              fontSize: '16px',
              cursor: 'pointer'
            }}
          >
            ✕
          </button>
        )}
      </div>

      {/* Active Countdown Banner */}
      {isActive && (
        <div style={{
          background: 'linear-gradient(135deg, #102418, #141a16)',
          border: '1px solid #1db95444',
          borderRadius: '10px',
          padding: '12px 14px',
          marginBottom: '14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap'
        }}>
          <div>
            <div style={{ fontSize: '11px', color: '#8fd1a6', fontWeight: '600' }}>
              {sleepTimerMode === 'end_of_track' ? 'STOPPING AFTER TRACK' : 'PLAYBACK STOPS IN'}
            </div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#fff', fontFamily: 'monospace' }}>
              {sleepTimerMode === 'end_of_track' ? 'End of Song' : formatCountdown(sleepTimerRemainingSec)}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            {sleepTimerMode === 'duration' && (
              <button
                type="button"
                onClick={() => extendSleepTimer(5)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: '#1db95422',
                  border: '1px solid #1db95466',
                  color: '#1db954',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                +5m
              </button>
            )}
            <button
              type="button"
              onClick={cancelSleepTimer}
              style={{
                padding: '6px 10px',
                borderRadius: '8px',
                background: '#2a1818',
                border: '1px solid #e74c3c44',
                color: '#e74c3c',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {sleepTimerNotice && !isActive && (
        <div style={{
          background: '#f39c1218',
          border: '1px solid #f39c1244',
          borderRadius: '8px',
          padding: '8px 10px',
          color: '#f39c12',
          fontSize: '12px',
          marginBottom: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px'
        }}>
          <span>{sleepTimerNotice}</span>
          <button
            type="button"
            onClick={clearSleepTimerNotice}
            style={{ background: 'none', border: 'none', color: '#f39c12', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Duration Presets */}
      <div style={{ fontSize: '11px', color: '#888', marginBottom: '8px', fontWeight: '600' }}>
        STOP PLAYBACK AFTER
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '10px' }}>
        {sleepTimerPresets.map((mins) => {
          const selected = sleepTimerMode === 'duration' && sleepTimerMinutes === mins;
          return (
            <button
              key={mins}
              type="button"
              onClick={() => startSleepTimer(mins)}
              style={{
                padding: '8px 6px',
                borderRadius: '8px',
                border: selected ? '1px solid #1db954' : '1px solid #2e2e2e',
                background: selected ? '#1db95422' : '#1d1d1d',
                color: selected ? '#1db954' : '#e5e5e5',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              {mins} min
            </button>
          );
        })}
        <button
          type="button"
          onClick={startSleepAfterTrack}
          style={{
            padding: '8px 6px',
            borderRadius: '8px',
            border: sleepTimerMode === 'end_of_track' ? '1px solid #1db954' : '1px solid #2e2e2e',
            background: sleepTimerMode === 'end_of_track' ? '#1db95422' : '#1d1d1d',
            color: sleepTimerMode === 'end_of_track' ? '#1db954' : '#e5e5e5',
            fontSize: '11px',
            fontWeight: '700',
            cursor: 'pointer'
          }}
        >
          End of Track
        </button>
      </div>

      {/* Custom Minutes Input */}
      <form onSubmit={handleCustomSubmit} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          type="number"
          min={1}
          max={240}
          value={customMinutes}
          onChange={(e) => setCustomMinutes(e.target.value)}
          aria-label="Custom sleep timer minutes"
          placeholder="Minutes (1-240)"
          style={{
            flex: 1,
            padding: '8px 10px',
            borderRadius: '8px',
            border: '1px solid #333',
            background: '#1c1c1c',
            color: '#fff',
            fontSize: '13px'
          }}
        />
        <button
          type="submit"
          style={{
            padding: '8px 14px',
            borderRadius: '8px',
            border: 'none',
            background: '#1db954',
            color: '#000',
            fontWeight: '700',
            fontSize: '12px',
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          Set Timer
        </button>
      </form>
    </div>
  );
}
