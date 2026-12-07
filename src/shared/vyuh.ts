/**
 * Chakravyuh rules engine. Pure functions only, shared by the client (play, hints, animation)
 * and the server (puzzle generation, par calculation, replay validation).
 *
 * The board: R concentric rings of S sectors. Every ring is a bitmask of "open" cells (a gap in
 * the wall of letters). Rings can be rotated one sector at a time. Linked ring pairs are geared:
 * turning one turns its partner the opposite way. The puzzle is solved when a continuous open
 * route runs from the gate (ring 0, sector 0, top of the board) to the core.
 */

export const R = 5;
export const S = 12;
export const FULL = (1 << S) - 1;
export const STATES = S ** R;

export type Link = readonly [number, number];

export type Puzzle = {
  id: string;
  kind: 'daily' | 'forged' | 'tutorial';
  /** open-cell masks in the SOLVED orientation (offsets all zero) */
  open: number[];
  links: Link[];
  /** scrambled starting rotation of every ring */
  start: number[];
  /** optimal number of moves (computed by breadth-first search) */
  par: number;
  title: number;
  sigil: number;
  /** seed for the wall letters */
  seed: number;
  creator?: string;
};

export const FORMATIONS = [
  'Padma Vyuh',
  'Garuda Vyuh',
  'Makara Vyuh',
  'Shakata Vyuh',
  'Krauncha Vyuh',
  'Suchi Vyuh',
  'Mandala Vyuh',
] as const;

export const SIGILS = 'ABCDEFGHIJKLMNOPQRSTUVWXY'.split('');
export const EN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const DEV = 'अआइईउऊऋएऐओऔकखगघचछजझटठडढतथदधनपफबभमयरलवशषसह';

// ------------------------------------------------------------------ small helpers
export const mod = (n: number, m: number): number => ((n % m) + m) % m;

export const rotl = (m: number, k: number): number => {
  const kk = mod(k, S);
  return kk === 0 ? m & FULL : ((m << kk) | (m >> (S - kk))) & FULL;
};

export const popcount = (m: number): number => {
  let c = 0;
  for (let x = m; x; x &= x - 1) c++;
  return c;
};

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hash32 = (n: number): number => {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
};

// ------------------------------------------------------------------ connectivity
/** grow `seed` bits along runs of open cells (the ring is circular) */
export function expand(seed: number, open: number): number {
  let x = seed & open;
  for (;;) {
    const nx = (x | rotl(x, 1) | rotl(x, -1)) & open;
    if (nx === x) return x;
    x = nx;
  }
}

export const masksOf = (open: readonly number[], off: readonly number[]): number[] =>
  open.map((m, r) => rotl(m, off[r] ?? 0));

/** is there a route gate -> core for these ring masks? */
export function connectedMasks(m: readonly number[]): boolean {
  let reach = expand(1, m[0] ?? 0);
  if (reach === 0) return false;
  for (let r = 1; r < R; r++) {
    const mr = m[r] ?? 0;
    const inn = reach & mr;
    if (inn === 0) return false;
    reach = expand(inn, mr);
  }
  return reach !== 0;
}

export const connected = (open: readonly number[], off: readonly number[]): boolean =>
  connectedMasks(masksOf(open, off));

/** the cells of one gate->core route as [ring, sector] pairs (for the victory animation) */
export function findRoute(open: readonly number[], off: readonly number[]): Array<[number, number]> | null {
  const m = masksOf(open, off);
  if ((m[0]! & 1) === 0) return null;
  const key = (r: number, s: number) => r * S + s;
  const prev = new Map<number, number>();
  const queue: Array<[number, number]> = [[0, 0]];
  prev.set(key(0, 0), -1);
  let goal: [number, number] | null = null;
  while (queue.length) {
    const [r, s] = queue.shift()!;
    if (r === R - 1) {
      goal = [r, s];
      break;
    }
    const next: Array<[number, number]> = [
      [r, mod(s + 1, S)],
      [r, mod(s - 1, S)],
      [r + 1, s],
    ];
    if (r > 0) next.push([r - 1, s]);
    for (const [nr, ns] of next) {
      if (nr >= R) continue;
      if (((m[nr]! >> ns) & 1) === 0) continue;
      const k = key(nr, ns);
      if (prev.has(k)) continue;
      prev.set(k, key(r, s));
      queue.push([nr, ns]);
    }
  }
  if (!goal) return null;
  const out: Array<[number, number]> = [];
  let k = key(goal[0], goal[1]);
  while (k !== -1) {
    out.push([Math.floor(k / S), k % S]);
    k = prev.get(k) ?? -1;
  }
  return out.reverse();
}

// ------------------------------------------------------------------ moves
/** a move code: ring * 2 + (clockwise ? 1 : 0) */
export const moveCode = (ring: number, dir: 1 | -1): number => ring * 2 + (dir > 0 ? 1 : 0);
export const moveRing = (code: number): number => code >> 1;
export const moveDir = (code: number): 1 | -1 => ((code & 1) === 1 ? 1 : -1);

export function applyMove(off: readonly number[], links: readonly Link[], code: number): number[] {
  const ring = moveRing(code);
  const dir = moveDir(code);
  const out = off.slice();
  out[ring] = mod((out[ring] ?? 0) + dir, S);
  for (const [a, b] of links) {
    if (a === ring) out[b] = mod((out[b] ?? 0) - dir, S);
    else if (b === ring) out[a] = mod((out[a] ?? 0) - dir, S);
  }
  return out;
}

export const inverseMove = (code: number): number => code ^ 1;

// ------------------------------------------------------------------ solver (BFS over 12^5 states)
const encode = (off: readonly number[]): number => {
  let n = 0;
  for (let r = R - 1; r >= 0; r--) n = n * S + (off[r] ?? 0);
  return n;
};

const decode = (n: number): number[] => {
  const o: number[] = [];
  for (let r = 0; r < R; r++) {
    o.push(n % S);
    n = Math.floor(n / S);
  }
  return o;
};

export type Solution = { par: number; first: number | null };

/** shortest number of moves to solve from `start`, plus the first move of an optimal line */
export function solve(open: readonly number[], links: readonly Link[], start: readonly number[]): Solution | null {
  if (connected(open, start)) return { par: 0, first: null };
  const dist = new Int16Array(STATES).fill(-1);
  const firstMove = new Int8Array(STATES).fill(-1);
  const queue = new Int32Array(STATES);
  let head = 0;
  let tail = 0;
  const s0 = encode(start);
  dist[s0] = 0;
  queue[tail++] = s0;
  while (head < tail) {
    const cur = queue[head++]!;
    const off = decode(cur);
    for (let code = 0; code < R * 2; code++) {
      const nxt = applyMove(off, links, code);
      const ni = encode(nxt);
      if (dist[ni] !== -1) continue;
      dist[ni] = (dist[cur] ?? 0) + 1;
      firstMove[ni] = cur === s0 ? code : firstMove[cur] ?? -1;
      if (connected(open, nxt)) {
        const f = firstMove[ni] ?? -1;
        return { par: dist[ni] ?? 0, first: f < 0 ? null : f };
      }
      queue[tail++] = ni;
    }
  }
  return null;
}

// ------------------------------------------------------------------ generation
export type Tier = {
  links: number;
  scramble: number;
  minPar: number;
  extraOpen: number;
};

/** Monday is gentle, Sunday is the siege proper */
export const TIERS: Tier[] = [
  { links: 0, scramble: 7, minPar: 4, extraOpen: 3 }, // Mon
  { links: 0, scramble: 9, minPar: 5, extraOpen: 3 }, // Tue
  { links: 1, scramble: 9, minPar: 5, extraOpen: 3 }, // Wed
  { links: 1, scramble: 11, minPar: 6, extraOpen: 2 }, // Thu
  { links: 2, scramble: 11, minPar: 7, extraOpen: 2 }, // Fri
  { links: 2, scramble: 13, minPar: 8, extraOpen: 2 }, // Sat
  { links: 3, scramble: 15, minPar: 9, extraOpen: 1 }, // Sun
];

/** carve a guaranteed route gate -> core, then sprinkle decoy gaps */
function carve(rng: () => number, extraOpen: number): number[] {
  const open = new Array<number>(R).fill(0);
  let cur = 0;
  for (let r = 0; r < R; r++) {
    open[r]! |= 1 << cur;
    if (r < R - 1) {
      const run = Math.floor(rng() * 3); // 0..2 tangential cells
      const dir = rng() < 0.5 ? 1 : -1;
      for (let i = 0; i < run; i++) {
        cur = mod(cur + dir, S);
        open[r]! |= 1 << cur;
      }
    }
  }
  for (let r = 0; r < R; r++) {
    const want = (rng() < 0.45 ? 1 : 0) + (extraOpen >= 3 ? 1 : 0);
    let guard = 0;
    let added = 0;
    while (added < want && guard++ < 40) {
      const bit = 1 << Math.floor(rng() * S);
      if ((open[r]! & bit) === 0) {
        open[r]! |= bit;
        added++;
      }
    }
    if (popcount(open[r]!) > S - 3) open[r] = (open[r]! & ((1 << (S - 3)) - 1)) | 1;
  }
  return open;
}

function pickLinks(rng: () => number, count: number): Link[] {
  const out: Link[] = [];
  const used = new Set<number>();
  let guard = 0;
  while (out.length < count && guard++ < 30) {
    const a = Math.floor(rng() * (R - 1));
    if (used.has(a)) continue;
    used.add(a);
    out.push([a, a + 1]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

/** random walk away from the solved orientation */
export function scramble(rng: () => number, links: readonly Link[], steps: number): number[] {
  let off = new Array<number>(R).fill(0);
  let last = -1;
  for (let i = 0; i < steps; i++) {
    let code = Math.floor(rng() * R * 2);
    if (last >= 0 && code === inverseMove(last)) code = (code + 2) % (R * 2);
    off = applyMove(off, links, code);
    last = code;
  }
  return off;
}

export function buildPuzzle(opts: {
  id: string;
  kind: Puzzle['kind'];
  seed: number;
  tier: Tier;
  title?: number;
  sigil?: number;
  open?: number[];
  links?: Link[];
  scrambleSteps?: number;
  minPar?: number;
}): Puzzle | null {
  const minPar = opts.minPar ?? opts.tier.minPar;
  let best: Puzzle | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const rng = mulberry32(hash32(opts.seed + attempt * 7919));
    const open = opts.open ?? carve(rng, opts.tier.extraOpen);
    const links = opts.links ?? pickLinks(rng, opts.tier.links);
    const start = scramble(rng, links, opts.scrambleSteps ?? opts.tier.scramble);
    const sol = solve(open, links, start);
    if (!sol) continue;
    const cand: Puzzle = {
      id: opts.id,
      kind: opts.kind,
      open,
      links,
      start,
      par: sol.par,
      title: opts.title ?? Math.floor(rng() * FORMATIONS.length),
      sigil: opts.sigil ?? Math.floor(rng() * SIGILS.length),
      seed: hash32(opts.seed),
    };
    if (sol.par >= minPar) return cand;
    if (!best || cand.par > best.par) best = cand;
  }
  // user-forged boards must meet the bar; generated ones keep the hardest found
  return opts.open ? null : best;
}

// ------------------------------------------------------------------ calendar
/** Siege #1 is 2026-12-01 (UTC) */
const EPOCH = Date.UTC(2026, 11, 1);
export const dayNumber = (ms: number): number => Math.floor((ms - EPOCH) / 86400000) + 1;
export const weekNumber = (day: number): number => Math.floor((day - 1) / 7);
export const dayOfWeek = (day: number): number => mod(day - 1 + 1, 7); // 2026-12-01 is a Tuesday -> index 1 (Mon=0)

export function dailyPuzzle(day: number): Puzzle {
  const tier = TIERS[dayOfWeek(day)] ?? TIERS[0]!;
  const p = buildPuzzle({ id: `d${day}`, kind: 'daily', seed: 1000003 * day + 17, tier });
  if (!p) throw new Error('daily puzzle generation failed');
  return p;
}

/** three short, hand-seeded lessons for first-time players */
export function tutorialPuzzle(step: 0 | 1 | 2): Puzzle {
  const tiers: Tier[] = [
    { links: 0, scramble: 3, minPar: 2, extraOpen: 3 },
    { links: 1, scramble: 5, minPar: 3, extraOpen: 3 },
    { links: 2, scramble: 7, minPar: 4, extraOpen: 3 },
  ];
  const t = tiers[step]!;
  const p = buildPuzzle({ id: `t${step}`, kind: 'tutorial', seed: 424242 + step * 31, tier: t });
  if (!p) throw new Error('tutorial generation failed');
  return p;
}

// ------------------------------------------------------------------ results
export function replay(puzzle: Puzzle, moves: readonly number[]): { ok: boolean; offsets: number[] } {
  let off = puzzle.start.slice();
  for (const m of moves) {
    if (!Number.isInteger(m) || m < 0 || m >= R * 2) return { ok: false, offsets: off };
    off = applyMove(off, puzzle.links, m);
  }
  return { ok: connected(puzzle.open, off), offsets: off };
}

export const starsFor = (moves: number, par: number): 1 | 2 | 3 => (moves <= par ? 3 : moves <= par + 3 ? 2 : 1);

export const RANKS = [
  { min: 0, name: 'Sainik' },
  { min: 5, name: 'Yoddha' },
  { min: 20, name: 'Rathi' },
  { min: 50, name: 'Atirathi' },
  { min: 100, name: 'Maharathi' },
  { min: 200, name: 'Chakradhari' },
] as const;

export const rankFor = (totalStars: number): string => {
  let name: string = RANKS[0].name;
  for (const r of RANKS) if (totalStars >= r.min) name = r.name;
  return name;
};

/** the letter on a wall cell */
export function wallLetter(seed: number, ring: number, base: number): string {
  const h = hash32(seed + ring * 131 + base * 17);
  return ring % 2 === 0 ? (EN[h % EN.length] ?? 'A') : (DEV[h % DEV.length] ?? 'अ');
}

// ------------------------------------------------------------------ forging
export type ForgeInput = {
  open: number[];
  links: Link[];
  scramble: number;
  title: number;
  sigil: number;
  seed: number;
};

export function validateForge(input: ForgeInput): { ok: true; puzzle: Puzzle } | { ok: false; error: string } {
  if (!Array.isArray(input.open) || input.open.length !== R) return { ok: false, error: 'bad board' };
  for (const m of input.open) {
    if (!Number.isInteger(m) || m < 0 || m > FULL) return { ok: false, error: 'bad board' };
  }
  if (((input.open[0] ?? 0) & 1) === 0) return { ok: false, error: 'The gate (top of the outer ring) must be open.' };
  let total = 0;
  for (const m of input.open) {
    const c = popcount(m);
    if (c < 1 || c > S - 3) return { ok: false, error: 'Every ring needs a wall: keep each ring between 1 and 9 open cells.' };
    total += c;
  }
  if (total > 34) return { ok: false, error: 'Too many open cells (max 34).' };
  if (!connected(input.open, [0, 0, 0, 0, 0])) {
    return { ok: false, error: 'Your Vyuh has no route from the gate to the core. Carve one open path first.' };
  }
  if (!Array.isArray(input.links) || input.links.length > 3) return { ok: false, error: 'bad links' };
  const seen = new Set<number>();
  for (const l of input.links) {
    const [a, b] = l;
    if (!Number.isInteger(a) || !Number.isInteger(b) || b !== a + 1 || a < 0 || b >= R || seen.has(a)) {
      return { ok: false, error: 'bad links' };
    }
    seen.add(a);
  }
  if (!Number.isInteger(input.title) || input.title < 0 || input.title >= FORMATIONS.length) return { ok: false, error: 'bad title' };
  if (!Number.isInteger(input.sigil) || input.sigil < 0 || input.sigil >= SIGILS.length) return { ok: false, error: 'bad sigil' };
  const steps = Math.max(6, Math.min(18, Math.floor(input.scramble)));
  const p = buildPuzzle({
    id: 'forge',
    kind: 'forged',
    seed: Math.floor(input.seed) % 2147483647,
    tier: { links: 0, scramble: steps, minPar: 4, extraOpen: 0 },
    open: input.open.slice(),
    links: input.links.map((l) => [l[0], l[1]] as Link),
    title: input.title,
    sigil: input.sigil,
    scrambleSteps: steps,
    minPar: 4,
  });
  if (!p) return { ok: false, error: 'Too easy: the best solution is under 4 moves. Add walls or more scramble.' };
  if (p.par > 40) return { ok: false, error: 'Too punishing (par over 40).' };
  return { ok: true, puzzle: p };
}
