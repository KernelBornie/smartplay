const CUSTOM_LYRICS_KEY = 'smartplay_custom_lyrics_v1';

// Built-in LRC lyrics for SmartPlay featured catalog tracks
const BUILT_IN_LRC_BY_ID = {
  '650000000000000000000301': `[00:00.00] ♪ Nshanakile — Slick Bowy feat. T-Low
[00:08.00] Late nights in the studio, keeping the rhythm pure
[00:15.50] Every melody carries what we had to endure
[00:23.00] Copperbelt sunrise shining over Lusaka streets
[00:30.50] Turn the volume higher, let the bassline repeat
[00:38.00] Nshanakile — we never give up on the sound
[00:46.00] From the ground up, watch the echo travel around
[00:54.00] Stay pure in the craft, keep the vision alive
[01:02.00] Every heartbeat syncing when the chorus arrives
[01:10.50] Smooth guitar lines floating in the midnight breeze
[01:18.50] Singing through the struggle till our spirits at ease
[01:27.00] T-Low on the hook bringing golden harmony
[01:35.00] Built for every listener across the city
[01:44.00] ♪ Instrumental Bridge — Feel the Groove
[01:54.00] Nshanakile — keep the frequency clear and bright
[02:03.00] Dancing in the glow till the morning light`,

  '650000000000000000000302': `[00:00.00] ♪ Ukulondolola Ukushupa — Slick Bowy
[00:07.50] Step by step, breaking down every heavy wall
[00:15.00] Stay Pure Forever — standing steady and tall
[00:22.50] Steady drum cadence locking into the flow
[00:30.00] Tell the truth on the mic so the people know
[00:38.00] Ukulondolola ukushupa, turning pressure to art
[00:46.00] Every verse carved straight from an honest heart
[00:54.00] Deep focus mode when the headphones drop
[01:02.00] Keep building the dream and we never stop
[01:10.00] Midnight synths humming under steady kick drums
[01:18.50] Ready for whatever tomorrow brings and comes
[01:27.00] Stay focused, stay patient, stay true to the name
[01:36.00] ♪ Outro Instrumental Fade`,

  '650000000000000000000303': `[00:00.00] ♪ Under The Rank — Slick Bowy
[00:07.00] Hands up in the building, feel the energy rise
[00:14.00] Neon lights flashing underneath the dark skies
[01:21.50] Moving from the rank straight up to the stage
[00:29.00] Writing every triumph on a brand new page
[00:36.50] Heavy 808s shaking through the speakers tonight
[00:44.00] Crowd singing loud when the hook hits right
[00:52.00] Under the rank where the hustle began
[01:00.00] Every beat knocking like a master plan
[01:08.50] Move to the rhythm, let the tempo ignite
[01:16.50] Celebrating life from the dusk till light
[01:25.00] Turn the equalizer up, let the low end roar
[01:34.00] ♪ Final Chorus & Crowd Fade`,

  '650000000000000000000201': `[00:00.00] ♪ Lusaka Nights — Wizzy Sandando
[00:09.00] City lights shimmering on warm evening rain
[00:18.00] Cool breeze rolling down Cairo Road again
[00:27.00] Acoustic chords drifting through the twilight haze
[00:36.00] Lost inside the magic of Lusaka nights and days
[00:45.00] Slow down the clock, let the saxophone breathe
[00:54.00] Everything we need is in the music underneath
[01:04.00] ♪ Warm Chill Instrumental`,

  '650000000000000000000202': `[00:00.00] ♪ Midnight Code — Kabombo Kangombe
[00:08.00] Screen glow steady while the city goes to sleep
[00:17.00] Clean lines flowing in the silence running deep
[00:26.00] Ambient pulses guiding every thought into place
[00:35.00] Finding pure clarity inside a quiet space
[00:45.00] Synth arpeggios shimmering across the stereo field
[00:55.00] Locked into the zone with focus unconcealed`,

  '650000000000000000000203': `[00:00.00] ♪ Zambezi Flow — Wizzy Sandando
[00:08.00] Rolling like the river with unstoppable pace
[00:16.00] Feel the pulse quicken as we pick up the race
[00:24.00] One more rep, keep the momentum alive
[00:32.00] Zambezi flow pushing every stride to thrive
[00:41.00] Drums hitting crisp, driving energy high
[00:50.00] Nothing holds us back beneath the open sky`,

  '650000000000000000000204': `[00:00.00] ♪ Morning Grace — Kabombo Kangombe
[00:09.00] First golden light breaking over quiet hills
[00:18.00] Gratitude rising as the gentle morning fills
[00:28.00] Soft piano chords lifting every heavy care
[00:38.00] Peace like a river flowing everywhere
[00:48.00] Morning grace shining bright and anew
[00:58.00] Harmony and hope in everything we do`,

  '650000000000000000000205': `[00:00.00] ♪ Highway Drive — Wizzy Sandando
[00:08.00] Windows rolled down on the Great East Road
[00:16.00] Leaving behind every yesterday load
[00:24.00] Horizon stretching wide under endless blue
[00:33.00] Soundtrack playing loud as the miles glide through
[00:42.00] Cruise control steady with the bass tuned clean
[00:51.00] Chasing sunset gold across every scene`
};

const LRC_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function formatLrcTimestamp(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}]`;
}

function loadCustomLyricsMap() {
  try {
    const raw = localStorage.getItem(CUSTOM_LYRICS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function notifyLyricsUpdated(trackId) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smartplay:lyrics-updated', { detail: { trackId } }));
  }
}

export function getCustomLyricsRaw(trackId) {
  if (!trackId) return '';
  const map = loadCustomLyricsMap();
  return typeof map[String(trackId)] === 'string' ? map[String(trackId)] : '';
}

export function saveCustomLyrics(trackId, rawText) {
  if (!trackId) return;
  const map = loadCustomLyricsMap();
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    delete map[String(trackId)];
  } else {
    map[String(trackId)] = trimmed;
  }
  try {
    localStorage.setItem(CUSTOM_LYRICS_KEY, JSON.stringify(map));
  } catch {}
  notifyLyricsUpdated(trackId);
}

export function clearCustomLyrics(trackId) {
  if (!trackId) return;
  const map = loadCustomLyricsMap();
  delete map[String(trackId)];
  try {
    localStorage.setItem(CUSTOM_LYRICS_KEY, JSON.stringify(map));
  } catch {}
  notifyLyricsUpdated(trackId);
}

export function buildGeneratedLyricsRaw(track) {
  const title = track?.title || 'SmartPlay Track';
  const artist = track?.artistName || 'Featured Artist';
  const genre = (track?.genre || 'music').toLowerCase();
  const album = track?.album ? `From the project "${track.album}"` : 'Pure studio soundwave';

  return [
    `♪ ${title} — ${artist}`,
    `${album} · ${genre.toUpperCase()} vibes`,
    'Feel the low frequencies settle into the groove',
    'Every bar rising clean in the stereo mix',
    'Catch the rhythm locking tight with the melody',
    'Turn the volume up and stay lost in the sound',
    'Harmonized layers building toward the main hook',
    `${title} resonating through the speakers`,
    'Instrumental pulse carrying the bridge forward',
    'Final chorus fading out cleanly — replay anytime'
  ].join('\n');
}

export function parseLyrics(rawText, trackDuration = 180) {
  const source = String(rawText || '').trim();
  if (!source) return { lines: [], isTimed: false };

  const rawLines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const timedLines = [];

  for (const line of rawLines) {
    const matches = Array.from(line.matchAll(LRC_TAG_REGEX));
    if (matches.length > 0) {
      const text = line.replace(LRC_TAG_REGEX, '').trim() || '♪';
      for (const m of matches) {
        const mins = Number(m[1]) || 0;
        const secs = Number(m[2]) || 0;
        const fracRaw = m[3] || '0';
        const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / 100;
        const time = mins * 60 + secs + frac;
        timedLines.push({ time: Number(time.toFixed(2)), text, isExplicitTime: true });
      }
    }
  }

  if (timedLines.length > 0) {
    timedLines.sort((a, b) => a.time - b.time);
    const maxTime = timedLines[timedLines.length - 1]?.time || 0;
    const validDuration = Number(trackDuration) > 3 ? Number(trackDuration) : 0;

    // If audio is a short offline preview blob (e.g. 8s WAV) scale timestamps proportionally so sync scrolling still sweeps smoothly
    if (validDuration > 3 && maxTime > validDuration + 2) {
      const scale = Math.max(0.05, (validDuration - 0.6) / maxTime);
      return {
        isTimed: true,
        lines: timedLines.map((item, idx) => ({
          id: `${idx}_${item.time}`,
          time: Number((item.time * scale).toFixed(2)),
          text: item.text
        }))
      };
    }

    return {
      isTimed: true,
      lines: timedLines.map((item, idx) => ({
        id: `${idx}_${item.time}`,
        time: item.time,
        text: item.text
      }))
    };
  }

  // Plain text lines: distribute evenly across track duration so auto-scroll & click-to-seek work seamlessly
  const effectiveDuration = Number(trackDuration) > 3 ? Number(trackDuration) : 180;
  const step = effectiveDuration / Math.max(1, rawLines.length);
  return {
    isTimed: false,
    lines: rawLines.map((text, idx) => ({
      id: `plain_${idx}`,
      time: Number((idx * step).toFixed(2)),
      text
    }))
  };
}

export function getLyricsForTrack(track, trackDuration = 180) {
  if (!track?._id) {
    return { lines: [], rawText: '', isCustom: false, isBuiltIn: false, isTimed: false };
  }

  const customRaw = getCustomLyricsRaw(track._id);
  const trackRaw = typeof track.lyrics === 'string' ? track.lyrics.trim() : '';
  const builtInRaw = BUILT_IN_LRC_BY_ID[String(track._id)] || '';

  let rawText = customRaw || trackRaw || builtInRaw;
  const isCustom = Boolean(customRaw);
  const isBuiltIn = !isCustom && Boolean(trackRaw || builtInRaw);

  if (!rawText) {
    rawText = buildGeneratedLyricsRaw(track);
  }

  const parsed = parseLyrics(rawText, trackDuration || track.duration || 180);
  return {
    lines: parsed.lines,
    rawText,
    isCustom,
    isBuiltIn,
    isTimed: parsed.isTimed
  };
}

export function getActiveLyricIndex(lines = [], currentTime = 0) {
  if (!Array.isArray(lines) || lines.length === 0) return -1;
  const t = Number(currentTime) || 0;
  let active = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].time <= t + 0.18) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}
