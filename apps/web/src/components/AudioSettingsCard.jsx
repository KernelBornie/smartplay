import { usePlayer } from '../context/PlayerContext';

export default function AudioSettingsCard({ compact = false }) {
  const {
    crossfadeSeconds,
    crossfadePresets,
    gaplessEnabled,
    isCrossfading,
    setCrossfadeSeconds,
    setGaplessEnabled
  } = usePlayer();

  return (
    <div
      style={{
        background: compact ? '#17171a' : '#121212',
        border: '1px solid #262626',
        borderRadius: '14px',
        padding: compact ? '14px' : '18px 20px',
        textAlign: 'left'
      }}
      role="region"
      aria-label="Audio Settings"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: compact ? '14px' : '17px', color: '#fff' }}>
            🎛 Audio Settings
          </h4>
          <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#888' }}>
            Configure smooth track crossfading and gapless transitions
          </p>
        </div>
        {isCrossfading && (
          <span style={{
            fontSize: '11px',
            fontWeight: '700',
            padding: '3px 9px',
            borderRadius: '12px',
            background: '#1db95422',
            color: '#1db954',
            border: '1px solid #1db95455'
          }}>
            ● Crossfading...
          </span>
        )}
      </div>

      {/* Crossfade Slider & Presets */}
      <div style={{
        background: '#1a1a1a',
        border: '1px solid #282828',
        borderRadius: '10px',
        padding: '12px 14px',
        marginBottom: '12px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <span style={{ fontSize: '13px', fontWeight: '700', color: '#fff' }}>
            Track Crossfade
          </span>
          <span style={{
            fontSize: '12px',
            fontWeight: '700',
            color: crossfadeSeconds > 0 ? '#1db954' : '#888'
          }}>
            {crossfadeSeconds > 0 ? `${crossfadeSeconds}s overlap` : 'Off'}
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={12}
          step={1}
          value={crossfadeSeconds}
          onChange={(e) => setCrossfadeSeconds(parseInt(e.target.value, 10))}
          aria-label="Crossfade duration in seconds"
          style={{
            width: '100%',
            accentColor: '#1db954',
            height: '5px',
            padding: 0,
            border: 'none',
            background: '#333',
            cursor: 'pointer',
            marginBottom: '10px'
          }}
        />

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {crossfadePresets.map((sec) => {
            const active = crossfadeSeconds === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => setCrossfadeSeconds(sec)}
                style={{
                  padding: '5px 10px',
                  borderRadius: '14px',
                  border: active ? '1px solid #1db954' : '1px solid #333',
                  background: active ? '#1db95422' : '#222',
                  color: active ? '#1db954' : '#ccc',
                  fontSize: '11px',
                  fontWeight: active ? '700' : '500',
                  cursor: 'pointer'
                }}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Gapless Playback Toggle */}
      <div style={{
        background: '#1a1a1a',
        border: '1px solid #282828',
        borderRadius: '10px',
        padding: '12px 14px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '12px'
      }}>
        <div>
          <div style={{ fontSize: '13px', fontWeight: '700', color: '#fff' }}>
            Gapless Playback
          </div>
          <div style={{ fontSize: '11px', color: '#888', marginTop: '2px' }}>
            Preloads the next track on the standby deck for zero-gap transitions
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={gaplessEnabled}
          aria-label="Toggle gapless playback"
          onClick={() => setGaplessEnabled(!gaplessEnabled)}
          style={{
            padding: '7px 14px',
            borderRadius: '18px',
            border: gaplessEnabled ? '1px solid #1db954' : '1px solid #383838',
            background: gaplessEnabled ? '#1db954' : '#262626',
            color: gaplessEnabled ? '#000' : '#ccc',
            fontSize: '12px',
            fontWeight: '700',
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          {gaplessEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
    </div>
  );
}
