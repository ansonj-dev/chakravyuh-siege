import { R, S, expand, masksOf, mod } from '../shared/vyuh';
import type { Puzzle } from '../shared/vyuh';
import { GUARDIANS } from '../shared/lore';
import { reduced } from './ui';

export type BoardMode = 'play' | 'edit';
export type Target = { ring: number; sector: number; t0: number; dur: number };
type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string };

const TAU = Math.PI * 2;
const SECTOR = TAU / S;

export class Board {
  puzzle: Puzzle | null = null;
  off: number[] = [0, 0, 0, 0, 0];
  vis: number[] = [0, 0, 0, 0, 0];
  selected = 0;
  mode: BoardMode = 'play';
  hint: { ring: number; dir: 1 | -1 } | null = null;
  locked = false;
  route: Array<[number, number]> | null = null;
  routeStart = 0;
  target: Target | null = null;
  asuraImg: HTMLImageElement | null = null;
  asuraColor = '#e0452f';
  onTurn: (ring: number, dir: 1 | -1) => void = () => undefined;
  onToggle: (ring: number, sector: number) => void = () => undefined;
  onSelect: (ring: number) => void = () => undefined;
  onParry: () => void = () => undefined;

  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private cx = 0;
  private cy = 0;
  private ro = 0;
  private rc = 0;
  private bw = 0;
  private shakeAmp = 0;
  private strikeT = 0;
  private routeShown = 0;
  private parts: P[] = [];
  private lastT = 0;
  private drag: { ring: number; last: number; acc: number; sx: number; sy: number; moved: boolean } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d');
    if (!c) throw new Error('canvas unavailable');
    this.ctx = c;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', () => (this.drag = null));
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
  }

  setPuzzle(p: Puzzle, off: number[]): void {
    this.puzzle = p;
    this.setOffsets(off, true);
    this.route = null;
    this.routeShown = 0;
    this.hint = null;
    this.target = null;
    this.locked = false;
  }
  setOffsets(off: number[], snap = false): void {
    this.off = off.slice();
    if (snap) this.vis = off.slice();
  }
  shake(amp: number): void {
    if (reduced) return;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }
  strike(): void {
    this.strikeT = 1;
    this.shake(14);
  }
  startRoute(route: Array<[number, number]> | null): void {
    this.route = route;
    this.routeStart = performance.now();
    this.routeShown = 0;
  }

  // ---- geometry
  private resize(): void {
    const box = (this.canvas.parentElement ?? this.canvas).getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(160, Math.floor(box.width));
    this.h = Math.max(160, Math.floor(box.height));
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    const size = Math.min(this.w, this.h);
    this.cx = this.w / 2;
    this.cy = this.h / 2 + 4;
    this.ro = size * 0.455;
    this.rc = size * 0.1;
    this.bw = (this.ro - this.rc) / R;
  }
  private ringAt(x: number, y: number): number {
    const d = Math.hypot(x - this.cx, y - this.cy);
    for (let r = 0; r < R; r++) {
      const outer = this.ro - r * this.bw;
      if (d <= outer + 3 && d > outer - this.bw) return r;
    }
    return -1;
  }
  private angleOf(x: number, y: number): number {
    return Math.atan2(y - this.cy, x - this.cx);
  }
  private sectorAt(x: number, y: number): number {
    const ang = (this.angleOf(x, y) * 180) / Math.PI;
    return mod(Math.round(mod(ang + 90, 360) / 30), S);
  }
  private pt(e: PointerEvent): [number, number] {
    const b = this.canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  /** centre of a screen-space cell */
  cellCenter(ring: number, sector: number): [number, number] {
    const a = -Math.PI / 2 + (sector * TAU) / S;
    const rad = this.ro - ring * this.bw - this.bw * 0.5;
    return [this.cx + Math.cos(a) * rad, this.cy + Math.sin(a) * rad];
  }
  private hitsTarget(x: number, y: number): boolean {
    const t = this.target;
    if (!t) return false;
    const [tx, ty] = this.cellCenter(t.ring, t.sector);
    return Math.hypot(x - tx, y - ty) < Math.max(this.bw * 1.25, 26);
  }
  burst(x: number, y: number, color: string, n = 14, speed = 90): void {
    const count = reduced ? Math.ceil(n * 0.25) : n;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.35 + Math.random() * 0.9);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life: 0, max: 0.5 + Math.random() * 0.7, size: 1.5 + Math.random() * 2.5, color });
    }
  }
  burstCell(ring: number, sector: number, color: string, n = 12): void {
    const [x, y] = this.cellCenter(ring, sector);
    this.burst(x, y, color, n);
  }
  burstCore(color: string, n = 60): void {
    this.burst(this.cx, this.cy, color, n, 220);
  }

  // ---- input
  private down(e: PointerEvent): void {
    if (!this.puzzle) return;
    const [x, y] = this.pt(e);
    if (this.mode === 'play' && this.hitsTarget(x, y)) {
      this.target = null;
      this.onParry();
      return;
    }
    if (this.locked) return;
    const ring = this.ringAt(x, y);
    if (ring < 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = { ring, last: this.angleOf(x, y), acc: 0, sx: x, sy: y, moved: false };
  }
  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || this.mode === 'edit') return;
    const [x, y] = this.pt(e);
    if (Math.hypot(x - d.sx, y - d.sy) > 10) d.moved = true;
    const a = this.angleOf(x, y);
    let da = a - d.last;
    if (da > Math.PI) da -= TAU;
    if (da < -Math.PI) da += TAU;
    d.last = a;
    d.acc += da;
    if (Math.abs(d.acc) >= SECTOR * 0.8) {
      const dir: 1 | -1 = d.acc > 0 ? 1 : -1;
      d.acc = 0;
      this.selected = d.ring;
      this.onSelect(d.ring);
      this.onTurn(d.ring, dir);
    }
  }
  private up(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d || d.moved) return;
    const [x, y] = this.pt(e);
    if (this.mode === 'edit') {
      this.onToggle(d.ring, this.sectorAt(x, y));
      return;
    }
    this.selected = d.ring;
    this.onSelect(d.ring);
    // tap on the left half pushes the ring anticlockwise, the right half clockwise
    this.onTurn(d.ring, x < this.cx ? -1 : 1);
  }

  // ---- drawing
  private frame(t: number): void {
    const dt = Math.min(0.05, (t - this.lastT) / 1000 || 0.016);
    this.lastT = t;
    for (let r = 0; r < R; r++) {
      const diff = mod((this.off[r] ?? 0) - (this.vis[r] ?? 0) + S / 2, S) - S / 2;
      this.vis[r] = Math.abs(diff) < 0.01 ? (this.off[r] ?? 0) : (this.vis[r] ?? 0) + diff * 0.3;
    }
    this.shakeAmp *= 0.9;
    this.strikeT = Math.max(0, this.strikeT - dt * 1.6);
    this.parts = this.parts.filter((p) => (p.life += dt) < p.max);
    for (const p of this.parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    this.draw(t);
    requestAnimationFrame((n) => this.frame(n));
  }

  private cellPath(r: number, c: number, vis: number, shrink = 0.06): void {
    const ctx = this.ctx;
    const outer = this.ro - r * this.bw - this.bw * 0.04;
    const inner = outer - this.bw * 0.92;
    const a = -Math.PI / 2 + ((c + vis) * TAU) / S;
    const a0 = a - SECTOR / 2 + shrink * SECTOR * 0.5;
    const a1 = a + SECTOR / 2 - shrink * SECTOR * 0.5;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, outer, a0, a1);
    ctx.arc(this.cx, this.cy, inner, a1, a0, true);
    ctx.closePath();
  }

  private draw(t: number): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const p = this.puzzle;
    if (!p) return;
    const sx = this.shakeAmp > 0.3 ? (Math.random() - 0.5) * this.shakeAmp : 0;
    const sy = this.shakeAmp > 0.3 ? (Math.random() - 0.5) * this.shakeAmp : 0;
    ctx.translate(sx, sy);

    // asura looming behind the wheel
    this.drawAsura(t);

    // outer rim: dial ticks and gold rings
    const rim = this.ro + 5;
    ctx.strokeStyle = 'rgba(255,214,130,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, rim, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,130,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, rim + 5, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 48; i++) {
      const a = (i * TAU) / 48 + t / 60000;
      const len = i % 4 === 0 ? 7 : 3;
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(255,224,160,0.6)' : 'rgba(255,224,160,0.25)';
      ctx.beginPath();
      ctx.moveTo(this.cx + Math.cos(a) * (rim + 7), this.cy + Math.sin(a) * (rim + 7));
      ctx.lineTo(this.cx + Math.cos(a) * (rim + 7 + len), this.cy + Math.sin(a) * (rim + 7 + len));
      ctx.stroke();
    }

    const m = masksOf(p.open, this.off);
    const lit: number[] = [0, 0, 0, 0, 0];
    if (((m[0] ?? 0) & 1) !== 0) {
      let reach = expand(1, m[0] ?? 0);
      lit[0] = reach;
      for (let r = 1; r < R; r++) {
        const inn = reach & (m[r] ?? 0);
        if (inn === 0) break;
        reach = expand(inn, m[r] ?? 0);
        lit[r] = reach;
      }
    }
    const coreLit = (lit[R - 1] ?? 0) !== 0;
    const routeSet = new Set<number>();
    if (this.route) {
      const n = Math.max(0, Math.floor((t - this.routeStart) / 110));
      this.route.slice(0, n).forEach(([r, s]) => routeSet.add(r * S + s));
      while (this.routeShown < Math.min(n, this.route.length)) {
        const cell = this.route[this.routeShown];
        if (cell) this.burstCell(cell[0], cell[1], '#fff0b0', 10);
        this.routeShown++;
      }
    }

    for (let r = 0; r < R; r++) {
      const g = GUARDIANS[r];
      const diff = mod((this.off[r] ?? 0) - (this.vis[r] ?? 0) + S / 2, S) - S / 2;
      if (Math.abs(diff) > 0.15) this.drawRing(r, (this.vis[r] ?? 0) - diff * 0.7, 0.22, lit, routeSet, t);
      this.drawRing(r, this.vis[r] ?? 0, 1, lit, routeSet, t);
      // ring seam
      const outer = this.ro - r * this.bw;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, outer - this.bw, 0, TAU);
      ctx.stroke();
      if (g && r === this.selected && this.mode === 'play') {
        ctx.save();
        ctx.shadowColor = g.edge;
        ctx.shadowBlur = 12;
        ctx.strokeStyle = g.edge;
        ctx.globalAlpha = 0.75 + 0.2 * Math.sin(t / 250);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, outer + 1, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, outer - this.bw + 1, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    this.drawTwist(t);

    // tap hint on the selected ring: tap a side and that side is pushed down
    const tw = p.twist;
    if (this.mode === 'play' && !this.locked && !(tw?.kind === 'bound' && tw.ring === this.selected)) {
      const rad = this.ro - this.selected * this.bw - this.bw * 0.5;
      ctx.fillStyle = `rgba(255,240,190,${0.4 + 0.35 * Math.sin(t / 300)})`;
      for (const side of [1, -1]) {
        const x = this.cx + side * rad;
        const y = this.cy;
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 5);
        ctx.lineTo(x + 6, y - 5);
        ctx.lineTo(x, y + 8);
        ctx.closePath();
        ctx.fill();
      }
    }

    // chain clasps (gold when the asura has mirrored them)
    const clasp = p.twist?.kind === 'mirror' ? '#ffcf5a' : '#4fe0cc';
    for (const [a, b] of p.links) {
      const ra = this.ro - a * this.bw - this.bw * 0.5;
      const rb = this.ro - b * this.bw - this.bw * 0.5;
      ctx.save();
      ctx.shadowColor = clasp;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = clasp;
      ctx.lineWidth = Math.max(4, this.bw * 0.2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.cx, this.cy + ra);
      ctx.lineTo(this.cx, this.cy + rb);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#d8fff8';
      for (const rr of [ra, rb]) {
        ctx.beginPath();
        ctx.arc(this.cx, this.cy + rr, Math.max(3, this.bw * 0.13), 0, TAU);
        ctx.fill();
      }
    }

    // hint
    if (this.hint && !this.locked) {
      const rad = this.ro - this.hint.ring * this.bw - this.bw * 0.5;
      const k = 0.5 + 0.5 * Math.sin(t / 220);
      const dir = this.hint.dir;
      const a0 = -Math.PI / 2 - dir * 0.5;
      const a1 = -Math.PI / 2 + dir * 0.5;
      ctx.save();
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * k})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, rad, a0, a1, dir < 0);
      ctx.stroke();
      const hx = this.cx + Math.cos(a1) * rad;
      const hy = this.cy + Math.sin(a1) * rad;
      const tg = a1 + (dir * Math.PI) / 2;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(tg) * 11, hy + Math.sin(tg) * 11);
      ctx.lineTo(hx + Math.cos(tg + 2.5) * 9, hy + Math.sin(tg + 2.5) * 9);
      ctx.lineTo(hx + Math.cos(tg - 2.5) * 9, hy + Math.sin(tg - 2.5) * 9);
      ctx.fill();
      ctx.restore();
    }

    this.drawGate(t);
    this.drawCore(t, coreLit);

    // ambush reticle
    if (this.target) {
      const tg = this.target;
      const [x, y] = this.cellCenter(tg.ring, tg.sector);
      const k = Math.max(0, 1 - (performance.now() - tg.t0) / tg.dur);
      ctx.save();
      ctx.shadowColor = this.asuraColor;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#ff5040';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 12 + k * 34, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,70,50,${0.35 + 0.3 * Math.sin(t / 70)})`;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 9, y);
      ctx.lineTo(x + 9, y);
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x, y + 9);
      ctx.stroke();
      ctx.restore();
    }

    // particles
    for (const q of this.parts) {
      ctx.globalAlpha = 1 - q.life / q.max;
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** the asura's rule change, drawn on the ring it touches */
  private drawTwist(t: number): void {
    const tw = this.puzzle?.twist;
    if (!tw || tw.kind === 'none' || tw.kind === 'mirror' || this.mode !== 'play') return;
    const ctx = this.ctx;
    const outer = this.ro - tw.ring * this.bw;
    const mid = outer - this.bw * 0.5;
    const tagA = (-3 * Math.PI) / 4; // upper left, clear of the gate, the side arrows and the clasps
    ctx.save();
    if (tw.kind === 'bound') {
      // dashed binding cords around the frozen ring
      ctx.strokeStyle = this.asuraColor;
      ctx.globalAlpha = 0.75 + 0.2 * Math.sin(t / 400);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      for (const rad of [outer - 2, outer - this.bw + 2]) {
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, rad, 0, TAU);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    } else {
      // heavy: a thick brass band
      ctx.strokeStyle = 'rgba(255,214,130,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, outer - 1.5, 0, TAU);
      ctx.stroke();
    }
    // a small tag naming the rule
    const label = tw.kind === 'bound' ? 'BOUND' : '×2';
    const x = this.cx + Math.cos(tagA) * mid;
    const y = this.cy + Math.sin(tagA) * mid;
    ctx.globalAlpha = 1;
    ctx.font = `700 ${Math.max(10, Math.round(this.bw * 0.34))}px Rajdhani, sans-serif`;
    const w = ctx.measureText(label).width + 10;
    const h = Math.max(14, this.bw * 0.46);
    ctx.fillStyle = tw.kind === 'bound' ? this.asuraColor : '#e8b84a';
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = tw.kind === 'bound' ? '#fff' : '#25140a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }

  private drawAsura(t: number): void {
    const ctx = this.ctx;
    const R0 = this.ro * 1.02;
    const pulse = 0.5 + 0.5 * Math.sin(t / 900);
    // aura
    const ag = ctx.createRadialGradient(this.cx, this.cy, R0 * 0.55, this.cx, this.cy, R0 * 1.25);
    ag.addColorStop(0, 'rgba(0,0,0,0)');
    ag.addColorStop(0.7, this.asuraColor + (this.strikeT > 0 ? 'aa' : '38'));
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.fillRect(0, 0, this.w, this.h);
    if (this.asuraImg && this.asuraImg.complete && this.asuraImg.naturalWidth) {
      const s = R0 * 2 * (1.04 + this.strikeT * 0.12);
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, R0, 0, TAU);
      ctx.clip();
      ctx.globalAlpha = 0.2 + 0.06 * pulse + this.strikeT * 0.3;
      ctx.drawImage(this.asuraImg, this.cx - s / 2, this.cy - s / 2 + Math.sin(t / 1300) * 3, s, s);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    const base = ctx.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, R0);
    base.addColorStop(0, 'rgba(14,8,5,0.55)');
    base.addColorStop(1, 'rgba(14,8,5,0.25)');
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, R0, 0, TAU);
    ctx.fill();
  }

  private drawRing(r: number, vis: number, alpha: number, lit: number[], routeSet: Set<number>, t: number): void {
    const ctx = this.ctx;
    const p = this.puzzle;
    if (!p) return;
    const g = GUARDIANS[r];
    const outer = this.ro - r * this.bw;
    ctx.globalAlpha = alpha;
    for (let c = 0; c < S; c++) {
      const s = mod(c + (this.off[r] ?? 0), S);
      const isOpen = (((p.open[r] ?? 0) >> c) & 1) === 1;
      this.cellPath(r, c, vis);
      if (isOpen) {
        const onRoute = routeSet.has(r * S + s);
        const isLit = (((lit[r] ?? 0) >> s) & 1) === 1;
        if (onRoute) {
          ctx.fillStyle = '#fff4c8';
        } else if (isLit) {
          ctx.fillStyle = `rgba(255,205,100,${0.42 + 0.18 * Math.sin(t / 260 - (r * 2 + s) * 0.7)})`;
        } else {
          ctx.fillStyle = 'rgba(18,11,8,0.9)';
        }
        ctx.fill();
        ctx.strokeStyle = onRoute ? '#fff' : isLit ? 'rgba(255,224,150,0.95)' : 'rgba(255,255,255,0.07)';
        ctx.lineWidth = onRoute ? 2.5 : isLit ? 1.5 : 1;
        ctx.stroke();
        if (!isLit && !onRoute && alpha === 1) {
          const a = -Math.PI / 2 + ((c + vis) * TAU) / S;
          const rad = outer - this.bw * 0.5;
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.beginPath();
          ctx.arc(this.cx + Math.cos(a) * rad, this.cy + Math.sin(a) * rad, 1.6, 0, TAU);
          ctx.fill();
        }
      } else {
        const a = -Math.PI / 2 + ((c + vis) * TAU) / S;
        const rad = outer - this.bw * 0.5;
        const px = this.cx + Math.cos(a) * rad;
        const py = this.cy + Math.sin(a) * rad;
        const gr = ctx.createRadialGradient(px, py, 1, px, py, this.bw * 0.9);
        gr.addColorStop(0, lighten(g?.color ?? '#a8703a', 0.22));
        gr.addColorStop(1, darken(g?.color ?? '#a8703a', 0.35));
        ctx.fillStyle = gr;
        ctx.fill();
        // bevel: bright outer lip, dark inner lip
        const outerR = outer - this.bw * 0.04;
        const innerR = outerR - this.bw * 0.92;
        const a0 = a - SECTOR / 2 + 0.03;
        const a1 = a + SECTOR / 2 - 0.03;
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = (g?.edge ?? '#ffe0a0') + 'aa';
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, outerR - 0.5, a0, a1);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, innerR + 0.5, a0, a1);
        ctx.stroke();
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a + Math.PI / 2);
        ctx.font = `${Math.round(this.bw * 0.5)}px "Yatra One", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const glyph = g?.glyphs[c] ?? '*';
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillText(glyph, 1, 1.5);
        ctx.fillStyle = lighten(g?.edge ?? '#ffe0a0', 0.0);
        ctx.globalAlpha = alpha * (0.68 + 0.3 * Math.sin(t / 700 + c * 0.9 + r * 1.7));
        ctx.fillText(glyph, 0, 0.5);
        ctx.restore();
        ctx.globalAlpha = alpha;
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawGate(t: number): void {
    const ctx = this.ctx;
    const x = this.cx;
    const y = this.cy - this.ro - 12;
    ctx.save();
    ctx.shadowColor = '#ffb040';
    ctx.shadowBlur = 14 + 6 * Math.sin(t / 250);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 6);
    ctx.quadraticCurveTo(x, y - 20 - 3 * Math.sin(t / 200), x + 11, y - 6);
    ctx.lineTo(x, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawCore(t: number, lit: boolean): void {
    const ctx = this.ctx;
    const rr = this.rc * 1.15;
    ctx.save();
    ctx.translate(this.cx, this.cy);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, rr * 1.7);
    glow.addColorStop(0, lit ? 'rgba(255,230,150,0.95)' : 'rgba(190,150,100,0.5)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 1.7, 0, TAU);
    ctx.fill();
    ctx.rotate(t / (lit ? 1500 : 5000));
    const petals = 8;
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate((i * TAU) / petals);
      const pg = ctx.createLinearGradient(0, 0, rr, 0);
      pg.addColorStop(0, lit ? '#fff2c0' : '#8a6cc8');
      pg.addColorStop(1, lit ? '#f0a030' : '#3a2268');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(rr * 0.55, 0, rr * 0.5, rr * 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = lit ? '#ffffff' : '#d8c8ff';
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, rr * (0.22 + 0.03 * Math.sin(t / 300)), 0, TAU);
    ctx.fill();
    if (lit) {
      // sunrays
      ctx.save();
      ctx.translate(this.cx, this.cy);
      ctx.rotate(-t / 2500);
      ctx.strokeStyle = 'rgba(255,230,160,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.beginPath();
        ctx.moveTo(rr * 1.2, 0);
        ctx.lineTo(rr * 1.8, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function hex(c: string): [number, number, number] {
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lighten(c: string, k: number): string {
  const [r, g, b] = hex(c);
  const f = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function darken(c: string, k: number): string {
  const [r, g, b] = hex(c);
  const f = (v: number) => Math.round(v * (1 - k));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
