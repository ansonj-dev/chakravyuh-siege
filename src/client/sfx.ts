export type Sfx = 'ui' | 'close' | 'gate' | 'victory' | 'pickup' | 'hit';

let muted = false;
try {
  muted = localStorage.getItem('cv-mute') === '1';
} catch {
  /* storage can be unavailable; sound simply defaults to on */
}
const cache = new Map<Sfx, HTMLAudioElement>();

export const isMuted = (): boolean => muted;
export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem('cv-mute', m ? '1' : '0');
  } catch {
    /* ignore */
  }
}
export function play(name: Sfx, volume = 0.5): void {
  if (muted) return;
  try {
    let a = cache.get(name);
    if (!a) {
      a = new Audio(`audio/sfx_${name}.ogg`);
      cache.set(name, a);
    }
    const n = a.cloneNode() as HTMLAudioElement;
    n.volume = volume;
    void n.play().catch(() => undefined);
  } catch {
    /* audio is decoration only */
  }
}
