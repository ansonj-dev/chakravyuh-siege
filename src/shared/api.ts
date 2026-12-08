import type { Link, Puzzle, Twist } from './vyuh';

export type BoardRow = { name: string; moves: number; ms: number; stars: number };

/** the asura raiding today's siege (shared community health bar) */
export type Boss = {
  idx: number;
  name: string;
  max: number;
  dealt: number;
  last: string | null;
  top: Array<{ name: string; dmg: number }>;
  broken: boolean;
  day: number;
};

export type Me = {
  name: string | null;
  streak: number;
  bestStreak: number;
  solves: number;
  stars: number;
  rank: string;
  tutorialDone: boolean;
  tokens: number;
  /** bitmask of asuras met (cleared on their day) and slain with the community */
  dex: number;
  kills: number;
  points: number;
};

export type DailyResult = { moves: number; ms: number; stars: number; hints: number; parries?: number; shared?: boolean; trail?: number[] };
export type Rival = { name: string; moves: number; rank: number } | null;
export type Score = { name: string; score: number };

export type StateResponse = {
  day: number;
  puzzle: Puzzle;
  me: Me;
  mine: DailyResult | null;
  boss: Boss;
  board: BoardRow[];
  myRank: number | null;
  players: number;
  rival: Rival;
  hall: Score[];
  weekly: Score[];
  myWeekly: number;
  legends: Score[];
  tomorrow: number;
  msToNext: number;
  ambushes: number[];
  subreddit: string;
  /** Forge of the Day: a community Vyuh picked for everyone */
  featured: ForgedMeta | null;
};

export type SplashResponse = {
  day: number;
  title: number;
  par: number;
  players: number;
  asura: number;
  bossPct: number;
  bossBroken: boolean;
  solved: boolean;
  stars: number;
  moves: number;
  streak: number;
  subreddit: string;
  twist?: Twist;
};

export type SolveRequest = { moves: number[]; ms: number; hints: number; parries: number };
export type SolveResponse = {
  ok: boolean;
  error?: string;
  stars?: number;
  moves?: number;
  par?: number;
  rank?: number | null;
  damage?: number;
  boss?: Boss;
  me?: Me;
  firstTime?: boolean;
  improved?: boolean;
  points?: number;
  newDex?: boolean;
  tokens?: number;
  rival?: Rival;
  trail?: number[];
};

export type ForgedMeta = {
  id: string;
  creator: string;
  title: number;
  sigil: number;
  par: number;
  links: number;
  solves: number;
  up: number;
  down: number;
  mine: boolean;
  solved: boolean;
  vote: number;
  createdAt: number;
};

export type ForgeCreateRequest = {
  open: number[];
  links: Link[];
  scramble: number;
  title: number;
  sigil: number;
  seed: number;
};
