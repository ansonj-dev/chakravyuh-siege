import { reduced } from './ui';

const TAU = Math.PI * 2;

/** the living backdrop: stars, a slow temple yantra, rising embers */
export function startBackground(cv: HTMLCanvasElement): { flash: (c: string) => void } {
  const ctx = cv.getContext('2d');
  if (!ctx) return { flash: () => undefined };
  let w = 0;
  let h = 0;
  let dpr = 1;
  let flashC = '';
  let flashT = 0;
  const stars = Array.from({ length: 28 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.3 + 0.2, p: Math.random() * TAU }));
  const embers = Array.from({ length: 18 }, () => ({ x: Math.random(), y: Math.random(), v: 0.02 + Math.random() * 0.05, s: Math.random() * 2 + 0.6, p: Math.random() * TAU }));
  const resize = (): void => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    cv.width = w * dpr;
    cv.height = h * dpr;
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  };
  resize();
  window.addEventListener('resize', resize);
  let last = 0;
  const frame = (t: number): void => {
    requestAnimationFrame(frame);
    if (t - last < (reduced ? 400 : 33)) return;
    last = t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1d1410');
    g.addColorStop(0.55, '#150e0b');
    g.addColorStop(1, '#0a0605');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // yantra
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    const R = Math.min(w, h) * 0.62;
    ctx.rotate(t / 90000);
    ctx.strokeStyle = 'rgba(230,180,100,0.05)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 + (k * Math.PI) / 3 + (k % 2 ? Math.PI / 3 : 0);
        ctx.lineTo(Math.cos(a) * R * (1 - k * 0.18), Math.sin(a) * R * (1 - k * 0.18));
      }
      ctx.closePath();
      ctx.stroke();
    }
    for (let i = 0; i < 16; i++) {
      ctx.save();
      ctx.rotate((i * TAU) / 16);
      ctx.beginPath();
      ctx.ellipse(R * 0.86, 0, R * 0.13, R * 0.045, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.7, 0, TAU);
    ctx.stroke();
    ctx.restore();
    // stars
    for (const s of stars) {
      ctx.globalAlpha = 0.12 + 0.16 * Math.sin(t / 2400 + s.p);
      ctx.fillStyle = '#ffeacc';
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, TAU);
      ctx.fill();
    }
    // embers
    for (const e of embers) {
      e.y -= e.v * 0.033;
      if (e.y < -0.05) {
        e.y = 1.05;
        e.x = Math.random();
      }
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t / 400 + e.p);
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.arc(e.x * w + Math.sin(t / 1500 + e.p) * 12, e.y * h, e.s, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // vignette + flash
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
    if (flashT > 0) {
      ctx.globalAlpha = Math.min(0.5, flashT);
      ctx.fillStyle = flashC;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      flashT -= 0.04;
    }
  };
  requestAnimationFrame(frame);
  return {
    flash: (c: string) => {
      if (reduced) return;
      flashC = c;
      flashT = 0.6;
    },
  };
}
