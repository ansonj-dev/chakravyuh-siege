import {
  FORMATIONS, R, SIGILS, TWIST_NAMES, applyMove, connected, dayLabel, depthTrail, findRoute, inverseMove, legalMove, lightDepth, mod, moveCode,
  moveDir, moveRing, popcount, solve, starsFor, trailText, tutorialPuzzle, twistKindForAsura, twistLabel, twistRule, validateForge,
} from '../shared/vyuh';
import type { Puzzle } from '../shared/vyuh';
import { ASURAS, FACTS, GUARDIANS, asuraOfDay } from '../shared/lore';
import type { Asura } from '../shared/lore';
import type { ForgedMeta, SolveResponse, StateResponse } from '../shared/api';
import { api } from './api';
import { Board } from './board';
import { haptic, isMusicOn, isSfxOn, music, pick, play, setMusic, setSfx, unlock } from './audio';
import type { Track } from './audio';
import { startBackground } from './fx';
import { $, alertBanner, btn, clearTip, el, fmtCountdown, fmtTime, modal, pickOne, tip, toast } from './ui';

type Kind = 'daily' | 'forged' | 'tutorial';
type Run = {
  kind: Kind; puzzle: Puzzle; off: number[]; moves: number[]; t0: number; hints: number; parries: number; done: boolean;
  ambush: number; plan: number[]; depth: number; stale: number; chainTold: boolean; overNoted: boolean;
};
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
const gname = (r: number): string => GUARDIANS[r]?.name ?? '';
/** speaks only when something changed or the player is circling: never the route itself */
function coach(ring: number, prev: number): void {
  if (!run) return;
  const d = run.depth;
  if (d > prev) play('bell', 0.45, 0.7 + d * 0.13);
  if (d >= R) return;
  run.stale = d === prev ? run.stale + 1 : 0;
  if (!tipsOn) return;
  const link = run.puzzle.links.find((l) => l[0] === ring || l[1] === ring);
  const partner = link ? (link[0] === ring ? link[1] : link[0]) : -1;
  const tw = run.puzzle.twist;
  const nextBound = tw?.kind === 'bound' && tw.ring === d;
  const over = run.moves.length - run.puzzle.par;
  if (over >= 5 && !run.overNoted) {
    run.overNoted = true;
    return tip('warn', `${over} over par. Reset gives a clean slate.`);
  }
  if (d > prev) {
    return tip('good', nextBound ? `Light reaches ring ${d}. Ring ${d + 1} is bound: turn ring ${d} to meet its gaps.` : `Light reaches ring ${d}. Next: ring ${d + 1}, ${gname(d)}.`);
  }
  if (d < prev) {
    return tip('warn', partner >= 0 ? `Light fell back to ring ${d}. Rings ${ring + 1} and ${partner + 1} are chained.` : `Light fell back to ring ${d}. That ring was carrying it.`);
  }
  if (partner >= 0 && !run.chainTold) {
    run.chainTold = true;
    return tip('info', `Chained: rings ${ring + 1} and ${partner + 1} turn ${tw?.kind === 'mirror' ? 'the same way (mirror clasps)' : 'opposite ways'}.`);
  }
  if (run.stale >= 4) {
    run.stale = 0;
    if (d === 0) tip('info', 'Gate still sealed. Turn ring 1 until a dark cell sits under the arrow.');
    else if (nextBound) tip('info', `Light stops at ring ${d}. Ring ${d + 1} is bound, so line ring ${d} up with its gaps.`);
    else tip('info', `Light stops at ring ${d}. Ring ${d + 1} (${gname(d)}) is in the way.`);
  }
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

// ------------------------------------------------------------------ the asura banner
function setAsura(idx: number): void {
  const a = A(idx);
  ($('portrait') as HTMLImageElement).src = `asuras/${a.letter}.jpg`;
  ($('portrait') as HTMLImageElement).alt = a.name;
  document.documentElement.style.setProperty('--asura', a.color);
  board.asuraColor = a.color;
  const img = new Image();
  img.src = `asuras/${a.letter}.jpg`;
  board.asuraImg = img;
  const n = $('aname');
  n.textContent = a.name;
  n.append(el('small', '', a.title));
}
function renderBanner(): void {
  if (!st) return;
  const b = st.boss;
  setAsura(b.idx);
  const left = Math.max(0, 100 - Math.min(100, (100 * b.dealt) / b.max));
  ($('hp').firstElementChild as HTMLElement).style.width = `${left}%`;
  $('hp').setAttribute('aria-label', `${A(b.idx).name} has ${Math.round(left)} percent health left`);
  $('hpt').replaceChildren(el('span', '', b.broken ? 'Slain' : `${st.players} fighting`), el('span', '', `${Math.max(0, b.max - b.dealt)} HP`));
  const sk = $('streak');
  sk.textContent = `${st.me.streak}-day streak`;
  sk.classList.toggle('hidden', st.me.streak < 2);
}
function updateGuard(ring: number): void {
  const g = GUARDIANS[ring];
  const box = $('guard');
  if (!g || board.mode === 'edit') return void box.replaceChildren();
  const head = el('div');
  const b = el('b', '', g.name);
  b.style.color = g.edge;
  head.append(`Ring ${ring + 1} · `, b, `, ${g.epithet}`);
  box.replaceChildren(head);
}

// ------------------------------------------------------------------ shell
function renderNav(): void {
  const nav = $('nav');
  nav.replaceChildren();
  const labels: Array<[Tab, string]> = [['siege', 'Siege'], ['dex', 'Asuras'], ['forge', 'Forge'], ['hall', 'Hall'], ['guide', 'Guide']];
  for (const [t, label] of labels) {
    const b = el('button', tab === t ? 'on' : '', label);
    if (tab === t) b.setAttribute('aria-current', 'page');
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
    return;
  }
  panel.classList.remove('hidden');
  panel.replaceChildren();
  panel.scrollTop = 0;
  if (t === 'dex') renderDex();
  else if (t === 'forge') void renderForge();
  else if (t === 'hall') renderHall();
  else renderGuide();
}

function toggleRow(label: string, on: boolean, set: (v: boolean) => void): HTMLElement {
  const row = el('div', 'row');
  const b = btn(on ? 'On' : 'Off', on ? 'on' : '', () => undefined);
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', String(on));
  b.setAttribute('aria-label', label);
  b.addEventListener('click', () => {
    const v = b.getAttribute('aria-checked') !== 'true';
    set(v);
    b.setAttribute('aria-checked', String(v));
    b.textContent = v ? 'On' : 'Off';
    b.classList.toggle('on', v);
  });
  row.append(el('div', 'grow name', label), b);
  return row;
}
function openOptions(): void {
  const card = el('div', 'card');
  card.append(el('h3', '', 'Options'));
  card.append(
    toggleRow('Music', isMusicOn(), setMusic),
    toggleRow('Sound effects', isSfxOn(), setSfx),
    toggleRow('Move tips', tipsOn, (v) => {
      tipsOn = v;
      try {
        localStorage.setItem('cv-tips', v ? '1' : '0');
      } catch {
        /* ignore */
      }
      if (!v) clearTip();
    }),
  );
  const row = el('div', 'btns');
  row.append(
    btn('Replay tutorial', '', () => {
      modal(null);
      startTutorial(0);
    }),
    btn('Close', 'gold', () => modal(null)),
  );
  card.append(row);
  modal(card);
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
  const plan = kind === 'daily' ? (st?.ambushes ?? [5]) : kind === 'forged' ? [5] : [];
  run = {
    kind, puzzle, off: puzzle.start.slice(), moves: [], t0: 0, hints: 0, parries: 0, done: false, ambush: 0, plan,
    depth: lightDepth(puzzle.open, puzzle.start), stale: 0, chainTold: false, overNoted: false,
  };
  board.mode = 'play';
  board.setPuzzle(puzzle, run.off);
  board.selected = 0;
  clearTip();
  setControls();
  updateGuard(0);
  hud();
  if (kind !== 'tutorial') {
    bgm('siege');
    if (puzzle.twist) $('msg').textContent = `Twist: ${twistRule(puzzle.twist)}`;
  }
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
function turn(ring: number, dir: 1 | -1): void {
  if (!run || run.done || board.locked) return;
  if (!legalMove(moveCode(ring, dir), run.puzzle.twist)) {
    board.shake(4);
    play('error', 0.3);
    haptic(20);
    toast(`Ring ${ring + 1} is bound and cannot turn. Turn the rings around it.`);
    return;
  }
  if (!run.t0) run.t0 = Date.now();
  const code = moveCode(ring, dir);
  run.off = applyMove(run.off, run.puzzle.links, code, run.puzzle.twist);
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
  const g = GUARDIANS[ring];
  for (let s = 0; s < 3; s++) board.burstCell(ring, Math.floor(Math.random() * 12), g?.edge ?? '#ffd080', 3);
  hud();
  coach(ring, prevDepth);
  if (connected(run.puzzle.open, run.off)) void finish();
  else {
    const next = run.plan[run.ambush];
    if (next !== undefined && run.moves.length >= next) ambushStart();
    if (run.moves.length >= 300) toast('That is a lot of moves. Reset for a fresh try.');
  }
}
function undo(): void {
  if (!run || run.done || run.moves.length === 0) return;
  const last = run.moves[run.moves.length - 1] as number;
  turn(moveRing(last), moveDir(inverseMove(last)));
}
function reset(): void {
  if (!run || run.done) return;
  run.off = run.puzzle.start.slice();
  run.moves = [];
  run.depth = lightDepth(run.puzzle.open, run.off);
  run.stale = 0;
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
    setControls();
    if (run.hints === 0) toast("Hints keep today's score off the ranked board.");
  }
  const s = solve(run.puzzle.open, run.puzzle.links, run.off, run.puzzle.twist);
  if (!s || s.first === null) return;
  play('hint', 0.5);
  board.hint = { ring: moveRing(s.first), dir: moveDir(s.first) };
  board.selected = moveRing(s.first);
  updateGuard(board.selected);
  if (run.kind !== 'tutorial') run.hints++;
}

// ------------------------------------------------------------------ the ambush: one tap, once a siege
function ambushStart(): void {
  if (!run || !st) return;
  const a = A(st.boss.idx);
  run.ambush++;
  board.target = { ring: Math.floor(Math.random() * R), sector: 1 + Math.floor(Math.random() * 11), t0: performance.now(), dur: 2600 };
  play('conch', 0.7);
  bgm('raid');
  bg.flash(a.color);
  haptic(30);
  alertBanner(`${a.name} strikes`, 'Tap the red mark', a.color);
  clearTimeout(ambushTimer);
  ambushTimer = window.setTimeout(() => {
    if (!board.target || !run || run.done) return;
    board.target = null;
    board.strike();
    play('strike', 0.8);
    haptic(60);
    window.setTimeout(() => !run?.done && bgm('siege'), 3500);
  }, 2600);
}
function parry(): void {
  if (!run) return;
  clearTimeout(ambushTimer);
  run.parries++;
  play('parry', 0.8);
  haptic(25);
  bg.flash('#ffe090');
  board.burstCore('#ffd070', 40);
  window.setTimeout(() => !run?.done && bgm('siege'), 3000);
}

// ------------------------------------------------------------------ finishing a run
async function finish(): Promise<void> {
  if (!run) return;
  const r = run;
  r.done = true;
  clearTip();
  board.locked = true;
  board.target = null;
  clearTimeout(ambushTimer);
  // a clear during an ambush must not leave the raid music running in the menus
  if (r.kind !== 'tutorial') bgm('siege');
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

const timeLeft = (): number => (st ? Math.max(0, st.msToNext - (Date.now() - stAt)) : 0);
const joinedKey = (): string => `cv-joined-${st?.subreddit ?? ''}`;
function hasJoined(): boolean {
  try {
    return localStorage.getItem(joinedKey()) === '1';
  } catch {
    return false;
  }
}

/** everything one result card needs, from a fresh solve or from today's saved result */
type ResultView = {
  kind: Kind;
  heading: string;
  stars: number;
  moves: number;
  par: number;
  hints: number;
  parries: number;
  trail: number[];
  animate: boolean;
  error?: string | undefined;
  rank?: number | null | undefined;
  streak?: number | undefined;
  damage?: number | undefined;
  boss?: StateResponse['boss'] | undefined;
  newDex?: boolean | undefined;
  rival?: StateResponse['rival'] | undefined;
  own?: boolean | undefined;
  forgedId?: string | undefined;
  shared?: boolean | undefined;
};

function resultCard(v: ResultView): HTMLElement {
  const card = el('div', 'card');
  card.append(el('h3', '', v.heading));
  if (v.error) card.append(el('p', '', v.error));

  const starRow = el('div', 'stars');
  starRow.setAttribute('role', 'img');
  starRow.setAttribute('aria-label', `${v.stars} of 3 stars`);
  for (let i = 0; i < 3; i++) starRow.append(el('span', '', '★'));
  card.append(starRow);
  for (let i = 0; i < v.stars; i++) {
    if (!v.animate) {
      starRow.children[i]?.classList.add('on');
      continue;
    }
    window.setTimeout(() => {
      starRow.children[i]?.classList.add('on');
      play(`star${i}` as 'star0' | 'star1' | 'star2', 0.7);
      haptic(12);
    }, 350 + i * 380);
  }
  const facts: string[] = [`${v.moves} moves, par ${v.par}`];
  if (v.hints) facts.push(`${v.hints} hint${v.hints > 1 ? 's' : ''}`);
  if (v.parries) facts.push(`${v.parries} parried`);
  card.append(el('p', '', facts.join(' · ')));
  if (v.trail.length) {
    const t = el('div', 'trail', trailText(v.trail));
    t.setAttribute('aria-label', `How far the light reached after each of your ${v.trail.length} moves`);
    card.append(t, el('div', 'trail-note', 'One square per move, coloured by how far the light reached.'));
  }

  if (v.kind === 'daily' && st) {
    const twist = twistLabel(st.puzzle.twist);
    if (v.hints > 0) card.append(el('p', '', 'Hints keep this off the ranked board.'));
    else if (v.rank) card.append(el('p', '', `Rank ${v.rank} today${v.streak && v.streak > 1 ? ` · ${v.streak}-day streak` : ''}${twist ? ` · ${twist}` : ''}`));

    const boss = v.boss;
    if (boss) {
      const a = A(boss.idx);
      if (v.damage) card.append(el('p', '', `${a.name} loses ${v.damage} HP.`));
      else if (v.animate) card.append(el('p', '', 'Already counted today.'));
      const hp = el('div', 'mini-hp');
      hp.setAttribute('role', 'img');
      const bar = el('i');
      hp.append(bar);
      card.append(hp);
      const after = Math.max(0, 100 - (100 * boss.dealt) / boss.max);
      hp.setAttribute('aria-label', `${a.name} has ${Math.round(after)} percent health left`);
      if (v.animate && v.damage) {
        bar.style.width = `${Math.max(0, 100 - (100 * Math.max(0, boss.dealt - v.damage)) / boss.max)}%`;
        window.setTimeout(() => (bar.style.width = `${after}%`), 200);
      } else bar.style.width = `${after}%`;
      if (boss.broken) {
        card.append(el('p', '', `${a.name} is slain, for everyone.`));
        if (v.animate) window.setTimeout(() => play('slain', 0.9), 1400);
      }
      if (v.newDex) {
        const dx = el('div', 'reveal');
        const im = el('img', 'big-portrait') as HTMLImageElement;
        im.src = `asuras/${a.letter}.jpg`;
        im.alt = a.name;
        dx.append(el('div', 'pill', 'Added to your Dex'), im);
        const f = el('div', 'fact');
        f.append(a.fact);
        dx.append(f);
        card.append(dx);
      }
    }

    if (!v.hints && v.rival && v.rank !== 1) {
      const gap = v.moves - v.rival.moves;
      card.append(el('div', 'rival', `u/${v.rival.name} is ahead at ${v.rival.moves} moves${gap > 0 ? `. ${gap} fewer passes them.` : '.'}`));
    }
    const cd = el('p', 'quiet', `Next raid in ${fmtCountdown(timeLeft())}`);
    card.append(cd);
    const tick = window.setInterval(() => {
      if (!cd.isConnected || $('modal').classList.contains('hidden')) return clearInterval(tick);
      cd.textContent = `Next raid in ${fmtCountdown(timeLeft())}`;
    }, 1000);
  }

  if (v.kind === 'forged' && v.own) card.append(el('p', 'quiet', 'Your own Vyuh: no score, no vote.'));

  const row = el('div', 'btns');
  if (v.kind === 'daily' && !v.error) {
    const share = btn(v.shared ? 'Shared' : 'Share', '', () => {
      share.disabled = true;
      void api<{ ok: boolean; error?: string; already?: boolean }>('/api/share', {}).then((out) => {
        if (out.ok) {
          share.textContent = 'Shared';
          if (st?.mine) st.mine.shared = true;
          toast(out.already ? 'Already shared.' : 'Posted to the thread.');
        } else {
          share.disabled = false;
          toast(out.error ?? 'Could not share.');
        }
      });
    });
    share.disabled = !!v.shared;
    row.append(share);
    if (st?.subreddit && !hasJoined()) {
      const sub = st.subreddit;
      const join = btn(`Join r/${sub}`, '', () => {
        join.disabled = true;
        void api<{ ok: boolean; error?: string }>('/api/subscribe', {}).then((out) => {
          if (out.ok) {
            join.textContent = 'Joined';
            try {
              localStorage.setItem(joinedKey(), '1');
            } catch {
              /* storage can be unavailable */
            }
            toast(`Joined r/${sub}. A new raid lands at midnight UTC.`);
          } else {
            join.disabled = false;
            toast(out.error ?? 'Could not join.');
          }
        });
      });
      row.append(join);
    }
  }
  if (v.kind === 'forged' && !v.own && !v.error && v.forgedId) {
    const id = v.forgedId;
    row.append(btn('Good', '', () => void vote(id, 1)), btn('Weak', '', () => void vote(id, -1)));
  }
  row.append(btn('Done', 'gold', closeResult(v.kind)));
  card.append(row);
  return card;
}

function showResult(r: Run, res: unknown): void {
  const rr = res as (SolveResponse & { own?: boolean }) | null;
  const failed = !!rr && rr.ok === false;
  if (failed) play('error', 0.3);
  if (r.kind === 'daily' && rr && !failed && st) {
    if (rr.me) st.me = rr.me;
    if (rr.boss) st.boss = rr.boss;
    renderBanner();
  }
  if (r.kind === 'forged' && !failed && st?.featured && st.featured.id === r.puzzle.id) st.featured.solved = true;
  modal(
    resultCard({
      kind: r.kind,
      heading: 'Cleared',
      stars: rr?.stars ?? starsFor(r.moves.length, r.puzzle.par),
      moves: r.moves.length,
      par: r.puzzle.par,
      hints: r.hints,
      parries: r.parries,
      trail: depthTrail(r.puzzle, r.moves),
      animate: true,
      error: failed ? String(rr?.error ?? 'Your score could not be saved.') : undefined,
      rank: rr?.rank,
      streak: rr?.me?.streak,
      damage: rr?.damage,
      boss: r.kind === 'daily' ? rr?.boss : undefined,
      newDex: rr?.newDex,
      rival: rr?.rival,
      own: rr?.own,
      forgedId: r.puzzle.id,
      shared: false,
    }),
  );
}

/** today's saved result, for players who already cleared the siege */
function openSummary(): void {
  if (!st?.mine) return;
  const m = st.mine;
  modal(
    resultCard({
      kind: 'daily',
      heading: `Siege #${st.day} · ${dayLabel(st.day)}`,
      stars: m.stars,
      moves: m.moves,
      par: st.puzzle.par,
      hints: m.hints,
      parries: m.parries ?? 0,
      trail: m.trail ?? [],
      animate: false,
      rank: st.myRank,
      streak: st.me.streak,
      boss: st.boss,
      rival: st.rival,
      shared: !!m.shared,
    }),
  );
}

/** after a clear the wheel is ready to play again straight away */
const closeResult = (kind: Kind) => () => {
  modal(null);
  if (kind === 'forged') return go('forge');
  board.locked = false;
  board.route = null;
  if (st) startRun('daily', st.puzzle);
  bestLine();
};

/** "Your best today: 9 moves · Result · Forge of the Day" under a replayable wheel */
function bestLine(): void {
  const m = $('msg');
  const best = st?.mine;
  if (!best) return;
  m.replaceChildren(`Your best today: ${best.moves} moves `);
  const res = el('button', 'link', 'Result');
  res.addEventListener('click', openSummary);
  m.append(res);
  const f = st?.featured;
  if (f && !f.mine && !f.solved) {
    const fd = el('button', 'link', 'Forge of the Day');
    fd.addEventListener('click', () => void playForged(f.id));
    m.append(fd);
  }
}
async function vote(id: string, v: 1 | -1): Promise<void> {
  const o = await api<{ ok: boolean; error?: string }>('/api/forge/vote', { id, v });
  toast(o.ok ? 'Vote counted.' : (o.error ?? 'Could not vote.'));
}

// ------------------------------------------------------------------ first run
function showStory(): void {
  bgm('legend');
  const card = el('div', 'card');
  card.append(
    el('h3', '', 'The thirteenth day'),
    el('p', '', 'Drona has closed the Chakravyuh around Abhimanyu. Five rings, five guardians. Turn the rings until a path opens to the core.'),
    el('p', '', 'Each day an asura raids the wheel. Every clear wounds it, for everyone.'),
  );
  const row = el('div', 'btns');
  row.append(btn('Skip', '', () => skipTutorial()), btn('Show me', 'gold', () => startTutorial(0)));
  card.append(row);
  modal(card);
}
const TUT = [
  'Drag a ring, or tap its left or right side, until gold light runs from the Gate to the core.',
  'Teal clasps chain two rings. Turning one turns the other the opposite way.',
  'Fewer moves, more stars. Use Hint if you are stuck.',
];
let tutStep = 0;
function setLesson(step: number): void {
  const m = $('msg');
  m.replaceChildren(`${step + 1}/3  ${TUT[step] ?? ''} `);
  const skip = el('button', 'link', 'Skip');
  skip.addEventListener('click', skipTutorial);
  m.append(skip);
}
function startTutorial(step = 0): void {
  tutStep = step;
  go('siege');
  modal(null);
  startRun('tutorial', tutorialPuzzle(step as 0 | 1 | 2));
  bgm('siege');
  setLesson(step);
}
function skipTutorial(): void {
  void api('/api/tutorial/done', {});
  if (st) st.me.tutorialDone = true;
  beginDaily();
}
function tutorialNext(): void {
  if (tutStep < 2) {
    play('bell', 0.5);
    return startTutorial(tutStep + 1);
  }
  void api('/api/tutorial/done', {});
  if (st) st.me.tutorialDone = true;
  const card = el('div', 'card');
  card.append(el('h3', '', 'Ready'), el('p', '', "Today's siege is waiting."));
  const bb = el('div', 'btns');
  bb.append(btn('Begin', 'gold', beginDaily));
  card.append(bb);
  modal(card);
}
function beginDaily(): void {
  modal(null);
  $('msg').textContent = '';
  if (!st) return;
  go('siege');
  startRun('daily', st.puzzle);
  if (st.mine) {
    // returning players see where they stand first, then can play on
    bestLine();
    openSummary();
    return;
  }
  // twist days announce the rule change as the raider arrives
  if (st.puzzle.twist) {
    const a = A(st.boss.idx);
    alertBanner(a.name, twistLabel(st.puzzle.twist), a.color);
    play('gong', 0.5);
  }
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
  p.append(el('h2', '', 'Asuras'), el('p', 'quiet', `Met ${met} of 25 · Slain ${slain}`));
  const grid = el('div', 'dex');
  ASURAS.forEach((a, i) => {
    const isMet = ((st!.me.dex >> i) & 1) === 1;
    const isKill = ((st!.me.kills >> i) & 1) === 1;
    const c = el('button', `dcard ${isMet ? 'met' : 'locked'} ${isKill ? 'slain' : ''} ${i === st!.boss.idx ? 'today' : ''}`);
    c.setAttribute('aria-label', isMet ? `${a.name}${isKill ? ', slain' : ''}` : 'Unmet asura');
    const im = el('img') as HTMLImageElement;
    im.src = `asuras/${a.letter}.jpg`;
    im.alt = '';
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
  im.alt = isMet ? a.name : '';
  if (!isMet) im.style.filter = 'brightness(0.14) contrast(1.3) saturate(0.4)';
  card.append(im, el('h3', '', isMet ? a.name : '???'), el('p', 'quiet', isMet ? a.title : 'Not met yet'));
  const d = daysUntil(i);
  const badges = el('div');
  badges.append(el('span', 'pill', d === 0 ? 'Raiding today' : `Returns in ${d} day${d > 1 ? 's' : ''}`));
  if (isKill) badges.append(el('span', 'pill', 'Slain ✦'));
  if (a.original) badges.append(el('span', 'pill', 'Original'));
  const tk = twistKindForAsura(i);
  if (tk !== 'none') badges.append(el('span', 'pill', TWIST_NAMES[tk]));
  card.append(badges);
  if (isMet) {
    const f = el('div', 'fact');
    f.append(a.fact);
    card.append(f);
  }
  const row = el('div', 'btns');
  row.append(btn('Close', 'gold', () => modal(null)));
  card.append(row);
  modal(card);
}

// ------------------------------------------------------------------ forge: list + editor
async function renderForge(sort: 'top' | 'new' = 'top'): Promise<void> {
  const p = $('panel');
  p.replaceChildren(el('h2', '', 'Forge'));
  const bar = el('div', 'seg');
  bar.append(
    btn('New Vyuh', 'gold', () => openEditor()),
    btn('Top', sort === 'top' ? 'on' : '', () => void renderForge('top')),
    btn('Newest', sort === 'new' ? 'on' : '', () => void renderForge('new')),
  );
  p.append(bar);
  const f = st?.featured;
  if (f) {
    const box = el('div', 'featured');
    const g = el('div', 'grow');
    g.append(
      el('div', 'tag', 'Forge of the Day'),
      el('div', 'name', `${FORMATIONS[f.title] ?? 'Vyuh'} by u/${f.creator}`),
      el('small', '', `par ${f.par} · ${f.solves} cleared · clears today hit the raider harder`),
    );
    const im = el('img') as HTMLImageElement;
    im.src = `asuras/${SIGILS[f.sigil] ?? 'A'}.jpg`;
    im.alt = '';
    box.append(im, g, btn(f.mine ? 'View' : f.solved ? 'Replay' : 'Play', 'gold', () => void playForged(f.id)));
    p.append(box);
  }
  const list = el('div');
  p.append(list);
  const out = await api<{ items?: ForgedMeta[] }>(`/api/forge/list?sort=${sort}`);
  const items = out.items ?? [];
  if (!items.length) list.append(el('p', 'quiet', 'No Vyuhs yet. Build the first one.'));
  for (const f of items) {
    const row = el('div', 'row');
    const g = el('div', 'grow');
    g.append(
      el('div', 'name', `${FORMATIONS[f.title] ?? 'Vyuh'} by u/${f.creator}`),
      el('small', '', `par ${f.par} · ${f.solves} cleared · +${f.up} −${f.down}${f.solved ? ' · done' : ''}`),
    );
    const im = el('img') as HTMLImageElement;
    im.src = `asuras/${SIGILS[f.sigil] ?? 'A'}.jpg`;
    im.alt = '';
    row.append(im, g, btn(f.mine ? 'View' : 'Play', 'gold', () => void playForged(f.id)));
    list.append(row);
  }
}
async function playForged(id: string): Promise<void> {
  const out = await api<{ ok: boolean; puzzle?: Puzzle; error?: string }>(`/api/forge/puzzle?id=${encodeURIComponent(id)}`);
  if (!out.ok || !out.puzzle) return void toast(out.error ?? 'Could not load that Vyuh.');
  go('siege');
  startRun('forged', out.puzzle);
  $('msg').textContent = `By u/${out.puzzle.creator ?? '?'}`;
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
  clearTip();
  board.mode = 'edit';
  board.setPuzzle(editor.puzzle, [0, 0, 0, 0, 0]);
  $('guard').replaceChildren();
  board.onToggle = (r, s) => {
    if (!editor) return;
    editor.puzzle.open[r] = (editor.puzzle.open[r] ?? 0) ^ (1 << s);
    play('tap', 0.4);
    renderEditor();
  };
  $('msg').textContent = 'Tap a cell to open or close it. Keep a route from the Gate to the core.';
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
  $('hud').replaceChildren(el('span', '', `Open ${total}/34`), el('span', '', ok ? 'Route found' : 'No route yet'));
  const c = $('controls');
  c.replaceChildren();
  const add = (...kids: HTMLElement[]) => kids.forEach((k) => c.append(k));
  add(
    btn('◀', '', () => { e.puzzle.title = mod(e.puzzle.title - 1, FORMATIONS.length); renderEditor(); }),
    btn(FORMATIONS[e.puzzle.title] ?? '', '', () => undefined),
    btn('▶', '', () => { e.puzzle.title = mod(e.puzzle.title + 1, FORMATIONS.length); renderEditor(); }),
    btn(`Sigil ${A(e.puzzle.sigil).name}`, '', () => { e.puzzle.sigil = mod(e.puzzle.sigil + 1, ASURAS.length); renderEditor(); }),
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
    btn('Clear', '', () => { e.puzzle.open = starterOpen(); renderEditor(); }),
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
  toast(`Published. Par ${out.par ?? v.puzzle.par}.`);
  editor = null;
  board.mode = 'play';
  go('forge');
}

// ------------------------------------------------------------------ hall
function scoreRows(p: HTMLElement, rows: Array<{ name: string; score: number }>, unit: string, me: string | null): void {
  if (!rows.length) p.append(el('p', 'quiet', 'Nobody yet.'));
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
  p.append(el('h2', '', 'Hall'));
  const seg = el('div', 'seg');
  (['today', 'week', 'legends', 'forgers'] as const).forEach((t) =>
    seg.append(btn({ today: 'Today', week: 'Week', legends: 'All time', forgers: 'Forgers' }[t], hallTab === t ? 'on' : '', () => {
      hallTab = t;
      p.replaceChildren();
      renderHall();
    })),
  );
  p.append(seg);
  if (hallTab === 'today') {
    if (st.rival && st.myRank !== 1) p.append(el('div', 'rival', st.myRank ? `Chase u/${st.rival.name}: ${st.rival.moves} moves.` : `To beat: u/${st.rival.name}, ${st.rival.moves} moves.`));
    st.board.forEach((r, i) => {
      const row = el('div', `row ${me && r.name.toLowerCase() === me.toLowerCase() ? 'me' : ''}`);
      const g = el('div', 'grow');
      g.append(el('div', 'name', `u/${r.name}`), el('small', '', `${r.moves} moves · ${fmtTime(r.ms)}`));
      row.append(el('div', 'pos', String(i + 1)), g, el('div', '', '★'.repeat(r.stars)));
      p.append(row);
    });
    if (!st.board.length) p.append(el('p', 'quiet', 'Nobody has cleared today yet.'));
    if (st.myRank) p.append(el('p', 'quiet', `You are rank ${st.myRank} of ${st.players}.`));
  } else if (hallTab === 'week') {
    scoreRows(p, st.weekly, 'pts', me);
    if (me) p.append(el('p', 'quiet', `Your week: ${Math.round(st.myWeekly)} pts`));
  } else if (hallTab === 'legends') scoreRows(p, st.legends, 'pts', me);
  else scoreRows(p, st.hall, 'clears', me);
}
// ------------------------------------------------------------------ guide
function renderGuide(): void {
  const p = $('panel');
  p.append(el('h2', '', 'How it works'));
  const rules = [
    'Open a path from the Gate at the top to the core. Dark cells are open, lettered cells are wall.',
    'Drag a ring, or tap its left or right side.',
    'Teal clasps chain two rings: they turn opposite ways.',
    'Fewer moves, more stars. A hint costs one token; you earn one per daily clear.',
    'Each day one asura raids the wheel. Your clear wounds it for everyone.',
  ];
  const ul = el('ul');
  rules.forEach((t) => ul.append(el('li', '', t)));
  p.append(ul, el('h2', '', 'Asura twists'));
  const tw = [
    'Most raiders bend one rule for their day. It shows on the post, the wheel and when you start.',
    'Bound ring: one ring is frozen. Line the others up around its gaps.',
    'Heavy ring: one ring moves two sectors per turn.',
    'Mirror clasps: chained rings turn the same way. Mirrored clasps glow gold.',
  ];
  const ul2 = el('ul');
  tw.forEach((t) => ul2.append(el('li', '', t)));
  p.append(ul2, el('h2', '', 'The five guardians'));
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
  const f = el('div', 'fact');
  f.append(pickOne(FACTS));
  p.append(f);
}

// ------------------------------------------------------------------ keyboard + boot
window.addEventListener('keydown', (e) => {
  if (!run || run.done || editor || !$('modal').classList.contains('hidden')) return;
  if (e.key === 'ArrowUp') board.selected = Math.max(0, board.selected - 1);
  else if (e.key === 'ArrowDown') board.selected = Math.min(R - 1, board.selected + 1);
  else if (e.key === 'ArrowLeft') turn(board.selected, -1);
  else if (e.key === 'ArrowRight') turn(board.selected, 1);
  else if (e.key === 'h') void hint();
  else if (e.key === 'r') reset();
  else if (e.key === 'u') undo();
  updateGuard(board.selected);
});
$('opts').addEventListener('click', openOptions);

async function boot(): Promise<void> {
  renderNav();
  const s = await api<StateResponse & { ok?: boolean }>('/api/state');
  if (!s || !s.puzzle) {
    $('msg').textContent = "Could not load today's siege. Close and reopen the post.";
    return;
  }
  st = s;
  stAt = Date.now();
  renderBanner();
  if (!s.me.tutorialDone) showStory();
  else beginDaily();
}
void boot();
