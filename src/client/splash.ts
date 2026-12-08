import { requestExpandedMode } from '@devvit/web/client';
import { FORMATIONS, dayLabel, twistLabel } from '../shared/vyuh';
import { ASURAS, GUARDIANS } from '../shared/lore';
import type { SplashResponse } from '../shared/api';
import { api } from './api';
import { startBackground } from './fx';

startBackground(document.getElementById('bg') as HTMLCanvasElement);
const cv = document.getElementById('wheel') as HTMLCanvasElement;
const ctx = cv.getContext('2d');
const TAU = Math.PI * 2;
// which cells are open per ring (a fixed, pleasing pattern that rotates)
const OPEN = [[0], [3, 8], [5], [1, 6, 9], [4]];
let portrait: HTMLImageElement | null = null;
let accent = '#e0452f';

function draw(t: number): void {
  requestAnimationFrame(draw);
  if (!ctx) return;
  ctx.clearRect(0, 0, 560, 560);
  const cx = 280;
  const ro = 262;
  const bw = 40;
  const rc = 62;
  const g = ctx.createRadialGradient(cx, cx, rc, cx, cx, ro * 1.15);
  g.addColorStop(0, accent + '66');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 560, 560);
  for (let r = 0; r < 5; r++) {
    const outer = ro - r * bw;
    const spin = (t / 5000) * (r % 2 ? -1 : 1) * (1 + r * 0.25);
    const gd = GUARDIANS[r];
    for (let s = 0; s < 12; s++) {
      const open = (OPEN[r] ?? []).includes(s);
      const a = -Math.PI / 2 + spin + (s * TAU) / 12;
      ctx.beginPath();
      ctx.arc(cx, cx, outer, a - 0.25, a + 0.25);
      ctx.arc(cx, cx, outer - bw + 5, a + 0.25, a - 0.25, true);
      ctx.closePath();
      ctx.fillStyle = open ? 'rgba(255,205,100,0.35)' : (gd?.color ?? '#a8703a');
      ctx.fill();
      ctx.strokeStyle = open ? 'rgba(255,225,150,0.8)' : 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (!open) {
        const rad = outer - bw / 2;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * rad, cx + Math.sin(a) * rad);
        ctx.rotate(a + Math.PI / 2);
        ctx.font = '20px "Yatra One", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(gd?.glyphs[s] ?? '', 0, 1);
        ctx.restore();
      }
    }
  }
  // the asura at the heart of the wheel
  const pr = rc + 12;
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 24 + 8 * Math.sin(t / 400);
  ctx.beginPath();
  ctx.arc(cx, cx, pr, 0, TAU);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
  if (portrait && portrait.complete && portrait.naturalWidth) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cx, pr - 2, 0, TAU);
    ctx.clip();
    ctx.drawImage(portrait, cx - pr, cx - pr, pr * 2, pr * 2);
    ctx.restore();
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cx, pr, 0, TAU);
  ctx.stroke();
}
requestAnimationFrame(draw);

const go = document.getElementById('go') as HTMLButtonElement;
go.addEventListener('click', (e) => requestExpandedMode(e, 'game'));

void api<SplashResponse>('/api/splash').then((s) => {
  if (!s || typeof s.day !== 'number') return;
  const a = ASURAS[s.asura] ?? ASURAS[0];
  if (!a) return;
  accent = a.color;
  document.documentElement.style.setProperty('--asura', a.color);
  portrait = new Image();
  portrait.src = `asuras/${a.letter}.jpg`;
  const set = (id: string, text: string): void => {
    const n = document.getElementById(id);
    if (n) n.textContent = text;
  };
  set('meta', `Siege #${s.day} · ${dayLabel(s.day)}${s.subreddit ? ` · r/${s.subreddit}` : ''}`);
  const twist = twistLabel(s.twist);
  set('raider', `Today ${a.name} raids the ${FORMATIONS[s.title] ?? 'wheel'}${twist ? ` · Twist: ${twist}` : ''}`);
  const health = Math.max(0, 100 - Math.round(s.bossPct * 100));
  (document.querySelector('#hp i') as HTMLElement).style.width = `${health}%`;
  document.getElementById('hp')?.setAttribute('aria-valuenow', String(health));
  set('hpt', s.bossBroken ? `${a.name} has been slain` : `${health}% health left`);
  const stats = [
    s.solved ? `You: ${'★'.repeat(s.stars)}${'☆'.repeat(3 - s.stars)} in ${s.moves} moves` : `Par ${s.par}`,
    `${s.players} player${s.players === 1 ? '' : 's'} today`,
    s.streak > 0 ? `${s.streak}-day streak` : '',
  ].filter(Boolean);
  set('stats', stats.join(' · '));
  go.textContent = s.solved ? 'See your result' : 'Break the wall';
});
