/** WebAudio sound: pre-decoded effects plus a crossfading music bed. Everything degrades silently. */
export type Sfx =
  | 'turn0' | 'turn1' | 'turn2' | 'clasp' | 'bell' | 'tap' | 'star0' | 'star1' | 'star2' | 'hint'
  | 'conch' | 'gong' | 'roar' | 'strike' | 'parry' | 'hurt' | 'victory' | 'slain' | 'error';
export type Track = 'siege' | 'raid' | 'legend';

const SFX: Sfx[] = ['turn0', 'turn1', 'turn2', 'clasp', 'bell', 'tap', 'star0', 'star1', 'star2', 'hint', 'conch', 'gong', 'roar', 'strike', 'parry', 'hurt', 'victory', 'slain', 'error'];
const TRACK_GAIN: Record<Track, number> = { siege: 0.38, raid: 0.6, legend: 0.5 };
const TRACK_LOOP: Record<Track, boolean> = { siege: true, raid: true, legend: false };

export type Mode = 'all' | 'sfx' | 'off';
let mode: Mode = 'all';
try {
  const m = localStorage.getItem('cv-audio');
  if (m === 'all' || m === 'sfx' || m === 'off') mode = m;
} catch {
  /* storage can be unavailable */
}

let ctx: AudioContext | null = null;
let sfxGain: GainNode | null = null;
let musicGain: GainNode | null = null;
const buffers = new Map<Sfx, AudioBuffer>();
const tracks = new Map<Track, { el: HTMLAudioElement; gain: GainNode }>();
let current: Track | null = null;
let wanted: Track | null = null;
let ready = false;

export const getMode = (): Mode => mode;
export function cycleMode(): Mode {
  mode = mode === 'all' ? 'sfx' : mode === 'sfx' ? 'off' : 'all';
  try {
    localStorage.setItem('cv-audio', mode);
  } catch {
    /* ignore */
  }
  applyMode();
  return mode;
}
function applyMode(): void {
  if (musicGain) musicGain.gain.value = mode === 'all' ? 1 : 0;
  if (sfxGain) sfxGain.gain.value = mode === 'off' ? 0 : 1;
  if (mode === 'all' && wanted) music(wanted);
}

/** call from the first user gesture */
export function unlock(): void {
  if (ready) return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try {
    ctx = new AC();
    sfxGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain.connect(ctx.destination);
    musicGain.connect(ctx.destination);
    ready = true;
    void ctx.resume();
    applyMode();
    for (const n of SFX) {
      void fetch(`audio/${n}.mp3`)
        .then((r) => r.arrayBuffer())
        .then((b) => ctx?.decodeAudioData(b))
        .then((buf) => {
          if (buf) buffers.set(n, buf);
        })
        .catch(() => undefined);
    }
    if (wanted) music(wanted);
  } catch {
    ready = false;
  }
}

export function play(name: Sfx, volume = 0.6, rate = 1): void {
  if (!ctx || !sfxGain || mode === 'off') return;
  const b = buffers.get(name);
  if (!b) return;
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = volume;
  s.connect(g).connect(sfxGain);
  s.start();
}
export const pick = (base: 'turn', n: number): Sfx => `${base}${Math.floor(Math.random() * n)}` as Sfx;

function trackNode(t: Track): { el: HTMLAudioElement; gain: GainNode } | null {
  if (!ctx || !musicGain) return null;
  let n = tracks.get(t);
  if (!n) {
    const el = new Audio(`music/${t}.mp3`);
    el.loop = TRACK_LOOP[t];
    el.preload = 'auto';
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(musicGain);
    n = { el, gain };
    tracks.set(t, n);
  }
  return n;
}
function ramp(g: GainNode, to: number, secs: number): void {
  if (!ctx) return;
  const now = ctx.currentTime;
  g.gain.cancelScheduledValues(now);
  g.gain.setValueAtTime(g.gain.value, now);
  g.gain.linearRampToValueAtTime(to, now + secs);
}

/** crossfade to a track (null fades everything out) */
export function music(t: Track | null, secs = 1.6): void {
  wanted = t;
  if (!ctx || !ready) return;
  if (t === current && t !== null) {
    const n = tracks.get(t);
    if (n && n.el.paused && mode === 'all') void n.el.play().catch(() => undefined);
    return;
  }
  for (const [k, n] of tracks) {
    if (k !== t) {
      ramp(n.gain, 0, secs);
      window.setTimeout(() => {
        if (current !== k) n.el.pause();
      }, secs * 1000 + 100);
    }
  }
  current = t;
  if (!t) return;
  const n = trackNode(t);
  if (!n) return;
  if (mode === 'all') {
    if (n.el.ended || t === 'legend') n.el.currentTime = n.el.ended ? 0 : n.el.currentTime;
    void n.el.play().catch(() => undefined);
  }
  ramp(n.gain, TRACK_GAIN[t], secs);
}

export function haptic(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
}
