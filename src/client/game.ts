import {
  FORMATIONS, R, SIGILS, applyMove, connected, expand, findRoute, inverseMove, masksOf, mod, moveCode, moveDir, moveRing,
  popcount, solve, starsFor, tutorialPuzzle, validateForge,
} from '../shared/vyuh';
import type { Puzzle } from '../shared/vyuh';
import { ASURAS, FACTS, GUARDIANS, asuraOfDay } from '../shared/lore';
import type { Asura } from '../shared/lore';
import type { ForgedMeta, SolveResponse, StateResponse } from '../shared/api';
import { api } from './api';
import { Board } from './board';
import { cycleMode, getMode, haptic, music, pick, play, unlock } from './audio';
import type { Track } from './audio';
import { startBackground } from './fx';
import { $, alertBanner, btn, clearTip, el, fmtCountdown, fmtTime, modal, pickOne, tip, toast } from './ui';
import type { TipKind } from './ui';

type Kind = 'daily' | 'forged' | 'tutorial';
type Run = { kind: Kind; puzzle: Puzzle; off: number[]; moves: number[]; t0: number; hints: number; parries: number; done: boolean; ambush: number; plan: number[]; depth: number; overNoted: boolean };
type Tab = 'siege' | 'dex' | 'forge' | 'hall' | 'guide';

const A = (i: number): Asura => ASURAS[mod(i, ASURAS.length)] as Asura;
const bg = startBackground($<HTMLCanvasElement>('bg'));
const board = new Board($<HTMLCanvasElement>('cv'));
board.onTurn = (ring, dir) => turn(ring, dir);
board.onSelect = (ring) => updateGuard(ring);
board.onParry = () => parry();

let tipsOn = true;
try {
  tipsOn = localStorage.getItem('cv-tips') !== '0';
} catch {
  /* storage can be unavailable */
}
/** how many rings the gold light reaches from the gate (5 means the core is open) */
function lightDepth(open: number[], off: number[]): number {
  const m = masksOf(open, off);
  if (((m[0] ?? 0) & 1) === 0) return 0;
  let reach = expand(1, m[0] ?? 0);
  let d = 1;
  for (let r = 1; r < R; r++) {
    const inn = reach & (m[r] ?? 0);
    if (inn === 0) break;
    reach = expand(inn, m[r] ?? 0);
    d++;
  }
  return d;
}
const gname = (r: number): string => GUARDIANS[r]?.name ?? '';
/** a short, honest tip after every turn: what changed and where to look next, never the route itself */
function coach(ring: number, prev: number): void {
  if (!run) return;
  const d = run.depth;
  if (d > prev) play('bell', 0.45, 0.7 + d * 0.13);
  if (!tipsOn || d >= R) return;
  const link = run.puzzle.links.find((l) => l[0] === ring || l[1] === ring);
  const partner = link ? (link[0] === ring ? link[1] : link[0]) : -1;
  let t: [TipKind, string];
  if (d === 0) t = ['warn', `The Gate is sealed. Turn ring 1 (${gname(0)}) until an open cell sits under the gold arrow.`];
  else if (d > prev) t = ['good', `The light reaches ring ${d} (${gname(d - 1)}). Now bring an open cell on ring ${d + 1} (${gname(d)}) beside the glow.`];
  else if (d < prev) t = ['warn', partner >= 0 ? `The light fell back to ring ${d}. Rings ${ring + 1} and ${partner + 1} are chained, so one turn moved both.` : `The light fell back to ring ${d}: that ring was carrying it. Turn it back, or undo (costs a move).`];
  else if (partner >= 0) t = ['info', `Chained: turning ring ${ring + 1} also turned ring ${partner + 1} the other way.`];
  else if (ring === d) t = ['info', `Not lined up yet. Keep turning ring ${d + 1}, or try the other direction.`];
  else t = ['info', `The light stops at ring ${d}. Ring ${d + 1} (${gname(d)}) is the one in the way.`];
  const over = run.moves.length - run.puzzle.par;
  if (over >= 4 && !run.overNoted) {
    run.overNoted = true;
    t = ['warn', `${over} moves over par. Reset gives a clean slate; stars use your final move count.`];
  }
  tip(t[0], t[1]);
}

let st: StateResponse | null = null;
let stAt = 0;
let run: Run | null = null;
let tab: Tab = 'siege';
let hallTab: 'today' | 'week' | 'legends' | 'forgers' = 'today';
let editor: { puzzle: Puzzle; links: Array<[number, number]>; scramble: number } | null = null;
let ambushTimer = 0;

// ------------------------------------------------------------------ audio plumbing
let wantTrack: Track = 'siege';
const bgm = (t: Track): void => {
  wantTrack = t;
  music(t);
};
document.addEventListener(
  'pointerdown',
  () => {
    unlock();
    music(wantTrack);
  },
  { once: true },
);
const audioLabel = (): string => ({ all: '♪ music', sfx: '♪ fx only', off: '✕ mute' })[getMode()];

// ------------------------------------------------------------------ the asura banner
function setAsura(idx: number): void {
  const a = A(idx);
  ($('portrait') as HTMLImageElement).src = `asuras/${a.letter}.jpg`;
  document.documentElement.style.setProperty('--asura', a.color);
  board.asuraColor = a.color;
  const img = new Image();
  img.src = `asuras/${a.letter}.jpg`;
  board.asuraImg = img;
  const n = $('aname');
  n.textContent = a.name;
  n.append(el('small', '', a.title));
  $('ataunt').textContent = `"${a.taunt}"`;
}
function renderBanner(): void {
  if (!st) return;
  const b = st.boss;
  setAsura(b.idx);
  ($('hp').firstElementChild as HTMLElement).style.width = `${Math.max(0, 100 - Math.min(100, (100 * b.dealt) / b.max))}%`;
  $('hpt').replaceChildren(
    el('span', '', b.broken ? 'SLAIN by the community' : `${st.players} warrior${st.players === 1 ? '' : 's'} fighting`),
    el('span', '', `${Math.max(0, b.max - b.dealt)} / ${b.max} HP`),
  );
  const sk = $('streak');
  const streak = st.me.streak;
  sk.textContent = streak > 0 ? `${streak}-day streak` : st.me.rank;
  const tk = $('tokens');
  tk.replaceChildren('Darshan ', el('b', '', String(st.me.tokens)));
  tk.classList.toggle('hidden', !st.me.name);
  $('mute').textContent = audioLabel();
}
function updateGuard(ring: number): void {
  const g = GUARDIANS[ring];
  const box = $('guard');
  if (!g || board.mode === 'edit') return void box.replaceChildren();
  const head = el('div');
  const b = el('b', '', g.name);
  b.style.color = g.edge;
  head.append(`Ring ${ring + 1} · `, b, `, ${g.epithet}`);
  const lore = el('div', '', g.lore);
  lore.style.cssText = 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;opacity:.85';
  box.replaceChildren(head, lore);
}

// ------------------------------------------------------------------ shell
function renderNav(): void {
  const nav = $('nav');
  nav.replaceChildren();
  const labels: Array<[Tab, string]> = [['siege', 'Siege'], ['dex', 'Asuras'], ['forge', 'Forge'], ['hall', 'Hall'], ['guide', 'Lore']];
  for (const [t, label] of labels) {
    const b = el('button', tab === t ? 'on' : '', label);
    b.addEventListener('click', () => {
      play('tap', 0.4);
      go(t);
    });
    nav.appendChild(b);
  }
}
function go(t: Tab): void {
  tab = t;
  document.querySelectorAll('.alert').forEach((n) => n.remove());
  renderNav();
  const panel = $('panel');
  if (t === 'siege') {
    panel.classList.add('hidden');
    if (editor) leaveEditor();
    if (run && !run.done) bgm('siege');
    return;
  }
  bgm('siege');
  panel.classList.remove('hidden');
  panel.replaceChildren();
  panel.scrollTop = 0;
  if (t === 'dex') renderDex();
  else if (t === 'forge') void renderForge();
  else if (t === 'hall') renderHall();
  else renderGuide();
}

// ------------------------------------------------------------------ playing
function setControls(): void {
  const c = $('controls');
  const ccw = btn('↺', '', () => turn(board.selected, -1));
  ccw.setAttribute('aria-label', 'Turn the selected ring anticlockwise');
  const cw = btn('↻', '', () => turn(board.selected, 1));
  cw.setAttribute('aria-label', 'Turn the selected ring clockwise');
  c.replaceChildren(ccw, cw, btn('Undo', '', undo), btn('Reset', '', reset));
  const hb = btn('Hint', '', () => void hint());
  if (run?.kind === 'daily' && st?.me.name) hb.append(el('small', '', `(${st.me.tokens})`));
  c.append(hb);
}
function startRun(kind: Kind, puzzle: Puzzle): void {
  const plan = kind === 'daily' ? (st?.ambushes ?? [4, 9]) : kind === 'forged' ? [5] : [];
  run = { kind, puzzle, off: puzzle.start.slice(), moves: [], t0: 0, hints: 0, parries: 0, done: false, ambush: 0, plan, depth: lightDepth(puzzle.open, puzzle.start), overNoted: false };
  board.mode = 'play';
  board.setPuzzle(puzzle, run.off);
  board.selected = 0;
  setControls();
  updateGuard(0);
  hud();
  if (kind !== 'tutorial') {
    bgm('siege');
    if (tipsOn) tip('info', 'The gold light shows how far your path reaches. Tap the left or right side of a ring to push it.', 5200);
  } else clearTip();
}
function hud(): void {
  const h = $('hud');
  if (!run) return void h.replaceChildren();
  const ms = run.t0 ? Date.now() - run.t0 : 0;
  const a = el('span');
  a.append('Par ', el('b', '', String(run.puzzle.par)));
  const b = el('span');
  b.append('Moves ', el('b', '', String(run.moves.length)));
  const l = el('span');
  l.append('Light ', el('b', '', '●'.repeat(run.depth) + '○'.repeat(Math.max(0, R - run.depth))));
  l.setAttribute('aria-label', `The light reaches ring ${run.depth} of ${R}`);
  h.replaceChildren(a, b, l, el('span', '', fmtTime(ms)));
}
setInterval(() => {
  if (run && !run.done && tab === 'siege' && !editor) hud();
}, 500);
// idle taunts keep the asura present
setInterval(() => {
  if (!run || run.done || run.kind === 'tutorial' || tab !== 'siege' || editor || !st) return;
  const a = A(st.boss.idx);
  $('ataunt').textContent = `"${pickOne([a.taunt, `${a.name} circles the wheel...`, 'Your wall will fall.', 'Hurry, warrior.'])}"`;
  board.shake(5);
  play('roar', 0.18, 1.1);
}, 26000);

function turn(ring: number, dir: 1 | -1): void {
  if (!run || run.done || board.locked) return;
  if (!run.t0) run.t0 = Date.now();
  const code = moveCode(ring, dir);
  run.off = applyMove(run.off, run.puzzle.links, code);
  run.moves.push(code);
  board.setOffsets(run.off);
  board.hint = null;
  board.selected = ring;
  updateGuard(ring);
  const prevDepth = run.depth;
  run.depth = lightDepth(run.puzzle.open, run.off);
  play(pick('turn', 3), 0.55, 0.9 + Math.random() * 0.2);
  haptic(8);
  for (const [a, b] of run.puzzle.links) if (a === ring || b === ring) play('clasp', 0.25);
  // sparks on the turning ring(s)
  const g = GUARDIANS[ring];
  for (let s = 0; s < 3; s++) board.burstCell(ring, mod(Math.floor(Math.random() * 12), 12), g?.edge ?? '#ffd080', 3);
  hud();
  coach(ring, prevDepth);
  const wasConnected = connected(run.puzzle.open, run.off);
  if (wasConnected) void finish();
  else {
    const next = run.plan[run.ambush];
    if (next !== undefined && run.moves.length >= next) ambushStart();
    if (run.moves.length >= 300) toast('Too many moves. Hit Reset for a fresh try.');
  }
}
function undo(): void {
  if (!run || run.done || run.moves.length === 0) return;
  const last = run.moves[run.moves.length - 1] as number;
  toast('Undo counts as a move');
  turn(moveRing(last), moveDir(inverseMove(last)));
}
function reset(): void {
  if (!run || run.done) return;
  run.off = run.puzzle.start.slice();
  run.moves = [];
  run.depth = lightDepth(run.puzzle.open, run.off);
  run.overNoted = false;
  board.setOffsets(run.off);
  board.hint = null;
  clearTip();
  hud();
}
async function hint(): Promise<void> {
  if (!run || run.done) return;
  if (run.kind === 'daily' && st?.me.name) {
    const out = await api<{ ok: boolean; tokens?: number; error?: string }>('/api/hint', {});
    if (!out.ok) {
      play('error', 0.3);
      return void toast(out.error ?? 'No hint available.');
    }
    st.me.tokens = out.tokens ?? 0;
    renderBanner();
    setControls();
    if (run.hints === 0) toast('Hints keep you off the ranked board today.');
  }
  const s = solve(run.puzzle.open, run.puzzle.links, run.off);
  if (!s || s.first === null) return;
  play('hint', 0.5);
  board.hint = { ring: moveRing(s.first), dir: moveDir(s.first) };
  board.selected = moveRing(s.first);
  updateGuard(board.selected);
  if (run.kind !== 'tutorial') run.hints++;
}

// ------------------------------------------------------------------ asura ambush: a tap-to-parry moment
function ambushStart(): void {
  if (!run || !st) return;
  const a = A(st.boss.idx);
  run.ambush++;
  const sector = 1 + Math.floor(Math.random() * 11);
  const ring = Math.floor(Math.random() * R);
  board.target = { ring, sector, t0: performance.now(), dur: 2600 };
  play('conch', 0.7);
  bgm('raid');
  bg.flash(a.color);
  haptic(30);
  alertBanner(`${a.name.toUpperCase()} STRIKES!`, 'Tap the red mark to parry', a.color);
  $('ataunt').textContent = `"${a.taunt}"`;
  clearTimeout(ambushTimer);
  ambushTimer = window.setTimeout(() => {
    if (!board.target || !run || run.done) return;
    board.target = null;
    board.strike();
    bg.flash('#ff2010');
    play('strike', 0.8);
    haptic(60);
    toast(`${a.name} landed a blow. Your path is safe, but no bonus damage.`);
    window.setTimeout(() => !run?.done && bgm('siege'), 4000);
  }, 2600);
}
function parry(): void {
  if (!run || !st) return;
  clearTimeout(ambushTimer);
  run.parries++;
  play('parry', 0.8);
  haptic(25);
  bg.flash('#ffe090');
  board.burstCore('#ffd070', 40);
  board.shake(6);
  toast(`Parried! +40 damage to ${A(st.boss.idx).name}`);
  window.setTimeout(() => !run?.done && bgm('siege'), 3000);
}

// ------------------------------------------------------------------ finishing a run
async function finish(): Promise<void> {
  if (!run) return;
  const r = run;
  r.done = true;
  board.locked = true;
  board.target = null;
  clearTimeout(ambushTimer);
  board.startRoute(findRoute(r.puzzle.open, r.off));
  board.burstCore('#fff0b0', 50);
  bg.flash('#ffd878');
  play('gong', 0.45);
  haptic(40);
  const ms = Math.max(1000, Date.now() - (r.t0 || Date.now()));
  const pending =
    r.kind === 'daily'
      ? api<SolveResponse>('/api/daily/solve', { moves: r.moves, ms, hints: r.hints, parries: r.parries })
      : r.kind === 'forged'
        ? api<Record<string, unknown>>('/api/forge/solve', { id: r.puzzle.id, moves: r.moves })
        : Promise.resolve(null);
  await new Promise((res) => setTimeout(res, 1500));
  play('victory', 0.8);
  const res = await pending;
  if (r.kind === 'tutorial') return void tutorialNext();
  showResult(r, res);
  if (r.kind === 'daily') void refresh();
}
async function refresh(): Promise<void> {
  const s = await api<StateResponse>('/api/state');
  if (s && s.puzzle) {
    st = s;
    stAt = Date.now();
    renderBanner();
  }
}

function timeLeft(): number {
  return st ? Math.max(0, st.msToNext - (Date.now() - stAt)) : 0;
}
function factBox(): HTMLElement {
  const f = el('div', 'fact');
  f.append(el('span', '', 'Did you know'), pickOne(FACTS));
  return f;
}

function showResult(r: Run, res: unknown): void {
  const stars = starsFor(r.moves.length, r.puzzle.par);
  const card = el('div', 'card');
  const rr = res as (SolveResponse & Record<string, unknown>) | null;
  if (rr && rr.ok === false) {
    play('error', 0.3);
    card.append(el('h3', '', 'The wall is open'), el('p', '', String(rr.error ?? 'Could not save your score.')));
    card.append(factBox());
    const row = el('div', 'btns');
    row.append(btn('Close', '', closeResult(r)));
    card.append(row);
    return modal(card);
  }
  card.append(el('h3', '', 'Wall broken!'));
  const starRow = el('div', 'stars');
  for (let i = 0; i < 3; i++) starRow.append(el('span', '', '★'));
  card.append(starRow);
  [0, 1, 2].forEach((i) => {
    if (i < stars) {
      window.setTimeout(() => {
        starRow.children[i]?.classList.add('on');
        play(`star${i}` as 'star0' | 'star1' | 'star2', 0.7);
        haptic(12);
      }, 350 + i * 380);
    }
  });
  card.append(el('p', '', `${r.moves.length} moves · par ${r.puzzle.par}${r.hints ? ` · ${r.hints} hint${r.hints > 1 ? 's' : ''} (unranked)` : ''}${r.parries ? ` · ${r.parries} parr${r.parries > 1 ? 'ies' : 'y'}` : ''}`));

  if (r.kind === 'daily' && rr && st) {
    const boss = rr.boss;
    if (rr.me) st.me = rr.me;
    if (boss) st.boss = boss;
    renderBanner();
    const pills = el('div');
    if (rr.rank) pills.append(el('span', 'pill', `Rank #${rr.rank} today`));
    if (rr.points) pills.append(el('span', 'pill', `+${rr.points} glory`));
    if (rr.firstTime) pills.append(el('span', 'pill', '+1 Darshan token'));
    if (rr.me && rr.me.streak > 1) pills.append(el('span', 'pill', `${rr.me.streak}-day streak`));
    card.append(pills);
    if (boss) {
      const a = A(boss.idx);
      if (rr.damage) card.append(el('p', '', `You wounded ${a.name} for ${rr.damage}.`));
      else if (rr.firstTime === false && !rr.improved) card.append(el('p', '', 'Already counted today. Beat your best to climb.'));
      const hp = el('div', 'mini-hp');
      const bar = el('i');
      hp.append(bar);
      card.append(hp);
      window.setTimeout(() => (bar.style.width = `${Math.max(0, 100 - (100 * boss.dealt) / boss.max)}%`), 200);
      bar.style.width = `${Math.max(0, 100 - (100 * Math.max(0, boss.dealt - (rr.damage ?? 0))) / boss.max)}%`;
      if (boss.broken) {
        card.append(el('p', '', `${a.name} is SLAIN. The whole subreddit did this.`));
        window.setTimeout(() => {
          play('slain', 0.9);
          bg.flash('#ffd060');
        }, 1400);
      }
      if (rr.newDex) {
        const dx = el('div', 'reveal');
        const im = el('img', 'big-portrait') as HTMLImageElement;
        im.src = `asuras/${a.letter}.jpg`;
        dx.append(el('div', 'pill', 'New in your Asura Dex'), im, el('div', '', a.name));
        const f = el('div', 'fact');
        f.append(el('span', '', 'Secret unlocked'), a.fact);
        dx.append(f);
        card.append(dx);
      } else card.append(factBox());
    }
    if (rr.rival && rr.rank !== 1 && r.hints === 0) {
      card.append(el('div', 'rival', `Next rival: u/${rr.rival.name} (rank ${rr.rival.rank}, ${rr.rival.moves} moves). ${r.moves.length - rr.rival.moves > 0 ? `Beat them by ${r.moves.length - rr.rival.moves} move${r.moves.length - rr.rival.moves > 1 ? 's' : ''} to pass.` : 'Match their moves with a faster time to pass.'}`));
    } else if (rr.rank === 1) card.append(el('div', 'rival', 'You lead the board today. Hold on until midnight UTC.'));
    else if (r.hints > 0) card.append(el('div', 'rival', 'Hints keep you off the ranked board. Replay hint-free to enter it.'));
    // tomorrow teaser + countdown
    const tom = el('div', 'row');
    const timg = el('img') as HTMLImageElement;
    timg.src = `asuras/${A(st.tomorrow).letter}.jpg`;
    timg.style.filter = 'brightness(0.14) contrast(1.3) saturate(0.4)';
    const tg = el('div', 'grow');
    const cd = el('small', '', `in ${fmtCountdown(timeLeft())}`);
    tg.append(el('div', 'name', 'Tomorrow: ??? raids the wheel'), cd);
    tom.append(timg, tg);
    card.append(tom);
    const tick = window.setInterval(() => {
      if ($('modal').classList.contains('hidden')) return clearInterval(tick);
      cd.textContent = `in ${fmtCountdown(timeLeft())}`;
    }, 1000);
  }
  if (r.kind === 'forged' && rr) {
    if (rr.damage) card.append(el('p', '', `The asura takes ${String(rr.damage)}.`));
    if (rr.own) card.append(el('p', '', 'Your own Vyuh: no score, no vote.'));
    card.append(factBox());
  }
  const row = el('div', 'btns');
  if (r.kind === 'daily') {
    row.append(
      btn('Share result', 'gold', async () => {
        const out = await api<{ ok: boolean; error?: string; already?: boolean }>('/api/share', {});
        toast(out.ok ? (out.already ? 'Already shared today.' : 'Posted to the thread.') : (out.error ?? 'Could not share.'));
      }),
      btn('Asura Dex', '', () => {
        modal(null);
        go('dex');
      }),
      btn('Forge', '', () => {
        modal(null);
        go('forge');
        openEditor();
      }),
    );
  }
  if (r.kind === 'forged' && !(rr && rr.own)) {
    row.append(btn('▲ Worthy', 'gold', () => void vote(r.puzzle.id, 1)), btn('▼ Weak', '', () => void vote(r.puzzle.id, -1)));
  }
  row.append(btn('Close', '', closeResult(r)));
  card.append(row);
  modal(card);
}
const closeResult = (r: Run) => () => {
  modal(null);
  if (r.kind === 'forged') go('forge');
  else {
    board.locked = false;
    board.route = null;
    startRun('daily', st?.puzzle ?? r.puzzle);
    $('msg').textContent = 'Replay for a better score, or check the Hall.';
  }
};
async function vote(id: string, v: 1 | -1): Promise<void> {
  const o = await api<{ ok: boolean; error?: string }>('/api/forge/vote', { id, v });
  toast(o.ok ? 'Vote counted.' : (o.error ?? 'Could not vote.'));
}

// ------------------------------------------------------------------ story + tutorial
const STORY = [
  ['The Thirteenth Day', 'On the thirteenth day at Kurukshetra, Drona arranges the Chakravyuh: a wheel of warriors that turns and closes around anyone who enters.'],
  ['The Boy Who Knew Half', 'Young Abhimanyu knows the way in, but not the way out. The guardians of the five rings will not let him pass. You must turn their rings until a path opens to the core.'],
  ['The Asuras Come', 'The asuras of the old stories have joined the siege. One raids the wheel every day. Break the wall, wound the asura, and fight it together with everyone here.'],
];
let slide = 0;
function showStory(): void {
  bgm('legend');
  const s = STORY[slide];
  if (!s) return startTutorial(0);
  const card = el('div', 'card');
  card.append(el('h3', '', s[0] ?? ''), el('p', '', s[1] ?? ''));
  const dots = el('div');
  STORY.forEach((_, i) => dots.append(el('span', 'pill', i === slide ? '●' : '○')));
  card.append(dots);
  const row = el('div', 'btns');
  row.append(
    btn(slide === STORY.length - 1 ? 'Begin training' : 'Next', 'gold', () => {
      play('bell', 0.5);
      slide++;
      showStory();
    }),
  );
  card.append(row);
  modal(card);
}
const TUT = [
  'Turn the rings so the lit gold path runs from the Gate (top) to the glowing core. Drag a ring, or tap its left or right side to push that side down.',
  'Teal clasps chain two rings: turn one and its neighbour turns the other way. Plan for it.',
  'Two chains this time. Fewer moves earn more stars. Use Hint if stuck.',
];
let tutStep = 0;
function startTutorial(step = 0): void {
  tutStep = step;
  go('siege');
  modal(null);
  startRun('tutorial', tutorialPuzzle(step as 0 | 1 | 2));
  bgm('siege');
  $('msg').textContent = `Lesson ${step + 1}/3: ${TUT[step] ?? ''}`;
}
function tutorialNext(): void {
  if (tutStep < 2) {
    toast('Well turned!');
    play('bell', 0.5);
    startTutorial(tutStep + 1);
    return;
  }
  $('msg').textContent = '';
  void api('/api/tutorial/done', {});
  if (st) st.me.tutorialDone = true;
  const card = el('div', 'card');
  card.append(el('h3', '', 'You are ready'), el('p', '', "Today's siege awaits. Every clear wounds the raiding asura and climbs the board."));
  const bb = el('div', 'btns');
  bb.append(btn('Begin the siege', 'gold', beginDaily));
  card.append(bb);
  modal(card);
}
function beginDaily(): void {
  modal(null);
  $('msg').textContent = '';
  if (!st) return;
  go('siege');
  startRun('daily', st.puzzle);
  const a = A(st.boss.idx);
  alertBanner(`${a.name.toUpperCase()}`, `${a.title} raids the wheel`, a.color);
  play('gong', 0.5);
  if (st.mine) $('msg').textContent = `Cleared in ${st.mine.moves} moves ${'★'.repeat(st.mine.stars)}. Beat it to climb.`;
}

// ------------------------------------------------------------------ the Asura Dex
function daysUntil(idx: number): number {
  const d = st?.day ?? 1;
  for (let k = 0; k < ASURAS.length; k++) if (asuraOfDay(d + k) === idx) return k;
  return 0;
}
function renderDex(): void {
  const p = $('panel');
  if (!st) return;
  const met = ASURAS.filter((_, i) => (st!.me.dex >> i) & 1).length;
  const slain = ASURAS.filter((_, i) => (st!.me.kills >> i) & 1).length;
  p.append(el('h2', '', 'Asura Dex'), el('p', '', `Met ${met}/25 · Slain with the community ${slain}/25. One asura raids each day, in a fixed 25-day cycle. Clear its siege to add it.`));
  const grid = el('div', 'dex');
  ASURAS.forEach((a, i) => {
    const isMet = ((st!.me.dex >> i) & 1) === 1;
    const isKill = ((st!.me.kills >> i) & 1) === 1;
    const c = el('button', `dcard ${isMet ? 'met' : 'locked'} ${isKill ? 'slain' : ''} ${i === st!.boss.idx ? 'today' : ''}`);
    const im = el('img') as HTMLImageElement;
    im.src = `asuras/${a.letter}.jpg`;
    im.loading = 'lazy';
    c.append(im, el('i', '', isMet ? a.name : '???'));
    if (isKill) c.append(el('b', '', '✦'));
    c.addEventListener('click', () => {
      play('tap', 0.4);
      showAsura(i);
    });
    grid.append(c);
  });
  p.append(grid);
}
function showAsura(i: number): void {
  const a = A(i);
  const isMet = st ? ((st.me.dex >> i) & 1) === 1 : false;
  const isKill = st ? ((st.me.kills >> i) & 1) === 1 : false;
  const card = el('div', 'card');
  card.style.setProperty('--asura', a.color);
  const im = el('img', 'big-portrait') as HTMLImageElement;
  im.src = `asuras/${a.letter}.jpg`;
  if (!isMet) im.style.filter = 'brightness(0.14) contrast(1.3) saturate(0.4)';
  card.append(im, el('h3', '', isMet ? a.name : '???'), el('p', '', isMet ? a.title : 'An unknown raider'));
  const d = daysUntil(i);
  const badges = el('div');
  badges.append(el('span', 'pill', d === 0 ? 'Raiding today' : `Returns in ${d} day${d > 1 ? 's' : ''}`));
  if (isMet) badges.append(el('span', 'pill', 'Met'));
  if (isKill) badges.append(el('span', 'pill', 'Slain ✦'));
  if (a.original) badges.append(el('span', 'pill', 'Original'));
  card.append(badges);
  if (isMet) {
    const f = el('div', 'fact');
    f.append(el('span', '', 'Secret'), a.fact);
    card.append(f, el('p', '', `"${a.taunt}"`));
  } else card.append(el('p', '', 'Clear the siege on its raid day to learn its secret.'));
  const row = el('div', 'btns');
  row.append(btn('Close', '', () => modal(null)));
  card.append(row);
  modal(card);
}

// ------------------------------------------------------------------ forge: list + editor
async function renderForge(sort: 'top' | 'new' = 'top'): Promise<void> {
  const p = $('panel');
  p.replaceChildren(el('h2', '', 'The Forge'), el('p', '', 'Community-made Vyuhs, each stamped with an asura sigil. Clear one, then vote on it. The best forgers reach the Hall.'));
  const bar = el('div', 'seg');
  bar.append(
    btn('Forge a Vyuh', 'gold', () => openEditor()),
    btn('Top', sort === 'top' ? 'on' : '', () => void renderForge('top')),
    btn('New', sort === 'new' ? 'on' : '', () => void renderForge('new')),
  );
  p.append(bar);
  const list = el('div');
  list.append(el('p', '', 'Loading…'));
  p.append(list);
  const out = await api<{ items?: ForgedMeta[] }>(`/api/forge/list?sort=${sort}`);
  list.replaceChildren();
  const items = out.items ?? [];
  if (!items.length) list.append(el('p', '', 'Nothing forged yet. Be the first.'));
  for (const f of items) {
    const row = el('div', 'row');
    const g = el('div', 'grow');
    g.append(
      el('div', 'name', `${FORMATIONS[f.title] ?? 'Vyuh'} by u/${f.creator}`),
      el('small', '', `par ${f.par} · ${f.links} chain${f.links === 1 ? '' : 's'} · ${f.solves} cleared · +${f.up}/-${f.down}${f.solved ? ' · cleared' : ''}`),
    );
    const im = el('img') as HTMLImageElement;
    im.src = `asuras/${SIGILS[f.sigil] ?? 'A'}.jpg`;
    row.append(im, g, btn(f.mine ? 'View' : 'Play', 'gold', () => void playForged(f.id)));
    list.append(row);
  }
}
async function playForged(id: string): Promise<void> {
  const out = await api<{ ok: boolean; puzzle?: Puzzle; error?: string }>(`/api/forge/puzzle?id=${encodeURIComponent(id)}`);
  if (!out.ok || !out.puzzle) return void toast(out.error ?? 'Could not load that Vyuh.');
  go('siege');
  startRun('forged', out.puzzle);
  $('msg').textContent = `Forged by u/${out.puzzle.creator ?? '?'}. Clear it, then judge it.`;
}
function starterOpen(): number[] {
  return [0, 1, 2, 3, 4].map((r) => (1 | (1 << ((r * 3 + 4) % 12)) | (1 << ((r * 5 + 7) % 12))) & 0xfff);
}
function openEditor(): void {
  editor = {
    puzzle: { id: 'edit', kind: 'forged', open: starterOpen(), links: [], start: [0, 0, 0, 0, 0], par: 0, title: 0, sigil: st ? st.boss.idx : 0, seed: (Date.now() % 100000) + 7 },
    links: [],
    scramble: 10,
  };
  tab = 'siege';
  renderNav();
  $('panel').classList.add('hidden');
  run = null;
  board.mode = 'edit';
  board.setPuzzle(editor.puzzle, [0, 0, 0, 0, 0]);
  $('guard').replaceChildren();
  board.onToggle = (r, s) => {
    if (!editor) return;
    editor.puzzle.open[r] = (editor.puzzle.open[r] ?? 0) ^ (1 << s);
    play('tap', 0.4);
    renderEditor();
  };
  $('msg').textContent = 'Tap cells to carve open floor (dark) or raise walls. Keep a route from the gate to the core.';
  renderEditor();
}
function leaveEditor(): void {
  editor = null;
  board.mode = 'play';
  board.onToggle = () => undefined;
  $('msg').textContent = '';
  if (st) beginDaily();
}
function renderEditor(): void {
  if (!editor) return;
  const e = editor;
  const total = e.puzzle.open.reduce((n, m) => n + popcount(m), 0);
  const ok = connected(e.puzzle.open, [0, 0, 0, 0, 0]) && ((e.puzzle.open[0] ?? 0) & 1) === 1;
  $('hud').replaceChildren(el('span', '', `Open cells ${total}/34`), el('span', '', ok ? 'Route: yes' : 'Route: none'));
  const c = $('controls');
  c.replaceChildren();
  const add = (...kids: HTMLElement[]) => kids.forEach((k) => c.append(k));
  add(
    btn('◀', '', () => { e.puzzle.title = mod(e.puzzle.title - 1, FORMATIONS.length); renderEditor(); }),
    btn(FORMATIONS[e.puzzle.title] ?? '', '', () => undefined),
    btn('▶', '', () => { e.puzzle.title = mod(e.puzzle.title + 1, FORMATIONS.length); renderEditor(); }),
    btn(`Sigil: ${A(e.puzzle.sigil).name}`, '', () => { e.puzzle.sigil = mod(e.puzzle.sigil + 1, ASURAS.length); renderEditor(); }),
  );
  for (let a = 0; a < R - 1; a++) {
    const on = e.links.some((l) => l[0] === a);
    add(btn(`Chain ${a + 1}-${a + 2}`, on ? 'on' : '', () => {
      if (on) e.links = e.links.filter((l) => l[0] !== a);
      else if (e.links.length < 3) e.links.push([a, a + 1]);
      else toast('Three chains at most.');
      e.puzzle.links = e.links.slice().sort((x, y) => x[0] - y[0]);
      renderEditor();
    }));
  }
  add(
    btn(`Scramble ${e.scramble}`, '', () => { e.scramble = e.scramble >= 18 ? 6 : e.scramble + 2; renderEditor(); }),
    btn('Reset', '', () => { e.puzzle.open = starterOpen(); renderEditor(); }),
    btn('Publish', 'gold', () => void publish()),
    btn('Cancel', '', () => go('forge')),
  );
}
async function publish(): Promise<void> {
  if (!editor) return;
  const e = editor;
  const input = { open: e.puzzle.open.slice(), links: e.links.map((l) => [l[0], l[1]] as const), scramble: e.scramble, title: e.puzzle.title, sigil: e.puzzle.sigil, seed: e.puzzle.seed };
  const v = validateForge(input);
  if (!v.ok) return void toast(v.error);
  const out = await api<{ ok: boolean; id?: string; par?: number; error?: string }>('/api/forge/create', input);
  if (!out.ok) return void toast(out.error ?? 'The forge refused it.');
  play('victory', 0.6);
  toast(`Forged! Par ${out.par ?? v.puzzle.par}. Others can now try it.`);
  editor = null;
  board.mode = 'play';
  go('forge');
}

// ------------------------------------------------------------------ hall of fame
function scoreRows(p: HTMLElement, rows: Array<{ name: string; score: number }>, unit: string, me: string | null): void {
  if (!rows.length) p.append(el('p', '', 'Nobody yet. Be the first.'));
  rows.forEach((r, i) => {
    const row = el('div', `row ${me && r.name.toLowerCase() === me.toLowerCase() ? 'me' : ''}`);
    const g = el('div', 'grow');
    g.append(el('div', 'name', `u/${r.name}`));
    row.append(el('div', 'pos', String(i + 1)), g, el('div', '', `${Math.round(r.score)} ${unit}`));
    p.append(row);
  });
}
function renderHall(): void {
  const p = $('panel');
  if (!st) return;
  const me = st.me.name;
  p.append(el('h2', '', 'Hall of Warriors'));
  const seg = el('div', 'seg');
  (['today', 'week', 'legends', 'forgers'] as const).forEach((t) =>
    seg.append(btn({ today: 'Today', week: 'Week', legends: 'Legends', forgers: 'Forgers' }[t], hallTab === t ? 'on' : '', () => {
      hallTab = t;
      p.replaceChildren();
      renderHall();
    })),
  );
  p.append(seg);
  if (hallTab === 'today') {
    p.append(el('p', '', `${st.players} warrior${st.players === 1 ? '' : 's'} on today's board. Fewest moves, then fastest.`));
    if (st.rival && st.myRank !== 1) p.append(el('div', 'rival', st.myRank ? `Chase u/${st.rival.name}: rank ${st.rival.rank}, ${st.rival.moves} moves.` : `Target to beat: u/${st.rival.name} cleared it in ${st.rival.moves} moves.`));
    st.board.forEach((r, i) => {
      const row = el('div', `row ${me && r.name.toLowerCase() === me.toLowerCase() ? 'me' : ''}`);
      const g = el('div', 'grow');
      g.append(el('div', 'name', `u/${r.name}`), el('small', '', `${r.moves} moves · ${fmtTime(r.ms)}`));
      row.append(el('div', 'pos', String(i + 1)), g, el('div', '', '★'.repeat(r.stars)));
      p.append(row);
    });
    if (!st.board.length) p.append(el('p', '', "Nobody has broken today's wall yet. Be first."));
    if (st.myRank) p.append(el('p', '', `Your rank: #${st.myRank}`));
  } else if (hallTab === 'week') {
    p.append(el('p', '', `Glory earned this week: stars, hint-free clears, parries and streaks all count. Yours: ${Math.round(st.myWeekly)}.`));
    scoreRows(p, st.weekly, 'glory', me);
  } else if (hallTab === 'legends') {
    p.append(el('p', '', 'All-time glory. These warriors never miss a siege.'));
    scoreRows(p, st.legends, 'glory', me);
  } else {
    p.append(el('p', '', 'Forgers ranked by how many warriors cleared their Vyuhs.'));
    scoreRows(p, st.hall, 'clears', me);
  }
  p.append(el('h2', '', "Today's raiders"));
  if (!st.boss.top.length) p.append(el('p', '', 'The asura is untouched.'));
  st.boss.top.forEach((b) => {
    const row = el('div', 'row');
    row.append(el('div', 'grow name', `u/${b.name}`), el('div', '', `${b.dmg} dmg`));
    p.append(row);
  });
}

// ------------------------------------------------------------------ lore
function renderGuide(): void {
  const p = $('panel');
  p.append(
    el('h2', '', 'How to break the wall'),
    el('p', '', 'Dark cells are open floor; lettered cells are wall. Drag a ring, or tap its left or right side to push that side down, until a gold path joins the Gate at the top to the glowing core.'),
    el('p', '', 'Teal clasps chain two rings: turning one turns the other the opposite way.'),
    el('p', '', 'Fewer moves earn more stars. Hints cost a Darshan token (you earn one per daily clear) and keep you off the ranked board.'),
    el('p', '', 'Asura ambush: partway through, the raider strikes. Tap the red mark in time to parry and deal bonus damage.'),
  );
  p.append(el('h2', '', 'The five guardians'));
  GUARDIANS.forEach((g, i) => {
    const row = el('div', 'row');
    const dot = el('div', 'sig', String(i + 1));
    dot.style.color = g.edge;
    const body = el('div', 'grow');
    const nm = el('div', 'name', `${g.name}, ${g.epithet}`);
    nm.style.color = g.edge;
    body.append(nm, el('small', '', g.lore));
    row.append(dot, body);
    p.append(row);
  });
  p.append(el('h2', '', 'Did you know'));
  const fb = el('div');
  const showFact = () => fb.replaceChildren(factBox());
  showFact();
  p.append(fb, btn('Another fact', 'gold', () => { play('tap', 0.4); showFact(); }), el('p', '', ''));
  p.append(btn('Replay the story and tutorial', '', () => { slide = 0; go('siege'); showStory(); }));
}

// ------------------------------------------------------------------ keyboard, sound toggle, boot
window.addEventListener('keydown', (e) => {
  if (!run || run.done || editor) return;
  if (e.key === 'ArrowUp') board.selected = Math.max(0, board.selected - 1);
  else if (e.key === 'ArrowDown') board.selected = Math.min(R - 1, board.selected + 1);
  else if (e.key === 'ArrowLeft') turn(board.selected, -1);
  else if (e.key === 'ArrowRight') turn(board.selected, 1);
  else if (e.key === 'h') void hint();
  else if (e.key === 'r') reset();
  else if (e.key === 'u') undo();
  updateGuard(board.selected);
});
function renderTipsBtn(): void {
  const b = $('tipsbtn');
  b.setAttribute('aria-pressed', String(tipsOn));
  b.textContent = tipsOn ? 'Tips on' : 'Tips off';
}
renderTipsBtn();
$('tipsbtn').addEventListener('click', () => {
  tipsOn = !tipsOn;
  try {
    localStorage.setItem('cv-tips', tipsOn ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (!tipsOn) clearTip();
  renderTipsBtn();
});
$('mute').addEventListener('click', () => {
  cycleMode();
  $('mute').textContent = audioLabel();
});

async function boot(): Promise<void> {
  renderNav();
  $('mute').textContent = audioLabel();
  const s = await api<StateResponse & { ok?: boolean }>('/api/state');
  if (!s || !s.puzzle) {
    $('msg').textContent = "Could not load today's siege. Close and reopen the post.";
    return;
  }
  st = s;
  stAt = Date.now();
  renderBanner();
  if (!s.me.tutorialDone) {
    slide = 0;
    showStory();
  } else beginDaily();
}
void boot();
