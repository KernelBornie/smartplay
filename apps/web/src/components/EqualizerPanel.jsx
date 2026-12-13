import { useMemo, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';
import AudioSettingsCard from './AudioSettingsCard';

function formatGain(val) {
  const num = Number(val) || 0;
  const rounded = Math.round(num * 10) / 10;
  if (rounded > 0) return `+${rounded}`;
  return `${rounded}`;
}

export default function EqualizerPanel({ variant = 'inline', onClose, bottom = '96px' }) {
  const {
    eqEnabled,
    eqPreset,
    eqGains,
    eqBands,
    eqPresets,
    setEqEnabled,
    applyEqPreset,
    setEqBandGain,
    resetEq
  } = usePlayer();

  const [activeTab, setActiveTab] = useState('eq'); // 'eq' | 'audio'
  const presetNames = Object.keys(eqPresets);
  const isPopover = variant === 'popover';

  const curvePoints = useMemo(() => {
    const width = 260;
    const height = 56;
    const paddingX = 14;
    const usableW = width - paddingX * 2;
    const coords = eqGains.map((gain, idx) => {
      const effectiveGain = eqEnabled ? gain : 0;
      const x = paddingX + (idx / Math.max(1, eqGains.length - 1)) * usableW;
      const y = height / 2 - (effectiveGain / 12) * (height / 2 - 6);
      return { x, y };
    });

    const line = coords.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
    return { coords, line, area, width, height };
  }, [eqGains, eqEnabled]);

  const containerStyle = isPopover
    ? {
        position: 'fixed',
        bottom,
        right: '20px',
        width: '360px',
        maxWidth: 'calc(100vw - 32px)',
        background: '#141414',
        border: '1px solid #2e2e2e',
        borderRadius: '14px',
        padding: '16px',
        zIndex: 1002,
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.72)'
      }
    : {
        background: '#121212',
        border: '1px solid #262626',
        borderRadius: '14px',
        padding: '18px',
        textAlign: 'left',
        marginTop: '22px'
      };

  return (
    <div style={containerStyle} role="region" aria-label="Graphic Equalizer">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>Graphic Equalizer</span>
          <span style={{
            fontSize: '11px',
            fontWeight: '600',
            padding: '2px 8px',
            borderRadius: '10px',
            background: eqEnabled ? '#1db95422' : '#262626',
            color: eqEnabled ? '#1db954' : '#888',
            border: eqEnabled ? '1px solid #1db95455' : '1px solid #333'
          }}>
            {eqEnabled ? eqPreset : 'Bypassed'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setEqEnabled(!eqEnabled)}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: eqEnabled ? '1px solid #1db954' : '1px solid #333',
              background: eqEnabled ? '#1db954' : '#222',
              color: eqEnabled ? '#000' : '#bbb',
              fontSize: '11px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            {eqEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={resetEq}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #333',
              background: '#1e1e1e',
              color: '#ccc',
              fontSize: '11px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            Reset
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close equalizer"
              style={{
                background: 'none',
                border: 'none',
                color: '#888',
                fontSize: '15px',
                cursor: 'pointer',
                padding: '2px 4px'
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher: Equalizer vs Audio Settings */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        {[
          { id: 'eq', label: '🎚 Equalizer' },
          { id: 'audio', label: '🎛 Audio Settings' }
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: '8px',
                border: active ? '1px solid #1db954' : '1px solid #2e2e2e',
                background: active ? '#1db95422' : '#1a1a1a',
                color: active ? '#1db954' : '#ccc',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'audio' ? (
        <AudioSettingsCard compact />
      ) : (
        <>

      {/* Preset Profile Selector */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
        {presetNames.map((name) => {
          const active = eqEnabled && eqPreset === name;
          return (
            <button
              key={name}
              type="button"
              onClick={() => applyEqPreset(name)}
              style={{
                padding: '6px 11px',
                borderRadius: '16px',
                border: active ? '1px solid #1db954' : '1px solid #303030',
                background: active ? '#1db95422' : '#1b1b1b',
                color: active ? '#1db954' : '#d4d4d4',
                fontSize: '12px',
                fontWeight: active ? '700' : '500',
                cursor: 'pointer'
              }}
            >
              {name}
            </button>
          );
        })}
        {eqPreset === 'Custom' && (
          <span style={{
            padding: '6px 11px',
            borderRadius: '16px',
            border: '1px solid #f39c1255',
            background: '#f39c1218',
            color: '#f39c12',
            fontSize: '12px',
            fontWeight: '700'
          }}>
            Custom
          </span>
        )}
      </div>

      {/* Frequency Curve Preview */}
      <div style={{
        background: '#0d0d0d',
        border: '1px solid #222',
        borderRadius: '10px',
        padding: '8px',
        marginBottom: '14px'
      }}>
        <svg
          viewBox={`0 0 ${curvePoints.width} ${curvePoints.height}`}
          style={{ width: '100%', height: '56px', display: 'block' }}
          aria-hidden="true"
        >
          <line
            x1="8"
            y1={curvePoints.height / 2}
            x2={curvePoints.width - 8}
            y2={curvePoints.height / 2}
            stroke="#2a2a2a"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <path
            d={curvePoints.area}
            fill={eqEnabled ? 'rgba(29, 185, 84, 0.16)' : 'rgba(136, 136, 136, 0.10)'}
          />
          <path
            d={curvePoints.line}
            fill="none"
            stroke={eqEnabled ? '#1db954' : '#666'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {curvePoints.coords.map((pt, idx) => (
            <circle
              key={eqBands[idx].id}
              cx={pt.x}
              cy={pt.y}
              r="3.5"
              fill={eqEnabled ? '#1db954' : '#666'}
            />
          ))}
        </svg>
      </div>

      {/* 5-Band Gain Faders */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
        gap: '10px',
        opacity: eqEnabled ? 1 : 0.55
      }}>
        {eqBands.map((band, idx) => {
          const val = eqGains[idx] ?? 0;
          return (
            <div
              key={band.id}
              style={{
                background: '#1a1a1a',
                border: '1px solid #282828',
                borderRadius: '10px',
                padding: '10px 6px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <span style={{
                fontSize: '11px',
                fontWeight: '700',
                color: val !== 0 && eqEnabled ? '#1db954' : '#bbb'
              }}>
                {formatGain(val)} dB
              </span>

              <div style={{
                height: '110px',
                width: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={val}
                  onChange={(e) => setEqBandGain(idx, parseFloat(e.target.value))}
                  aria-label={`${band.label} equalizer gain`}
                  style={{
                    width: '102px',
                    height: '6px',
                    transform: 'rotate(-90deg)',
                    accentColor: '#1db954',
                    padding: 0,
                    border: 'none',
                    background: '#333',
                    cursor: 'pointer'
                  }}
                />
              </div>

              <span style={{ fontSize: '11px', color: '#888', fontWeight: '600' }}>
                {band.label}
              </span>
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
