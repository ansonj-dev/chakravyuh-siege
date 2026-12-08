import { redis } from '@devvit/web/server';
import { dailyPuzzle, dayNumber, twistKindForAsura } from '../../shared/vyuh';
import { asuraOfDay } from '../../shared/lore';
import type { Puzzle } from '../../shared/vyuh';
import type { BoardRow, DailyResult, Rival } from '../../shared/api';
import { K, TTL_DAILY } from './keys';

export const today = (): number => dayNumber(Date.now());

export async function getDaily(day: number): Promise<Puzzle> {
  const cached = await redis.get(K.daily(day));
  if (cached) {
    try {
      return JSON.parse(cached) as Puzzle;
    } catch {
      /* regenerate below */
    }
  }
  const p = dailyPuzzle(day, twistKindForAsura(asuraOfDay(day)));
  await redis.set(K.daily(day), JSON.stringify(p));
  await redis.expire(K.daily(day), TTL_DAILY);
  return p;
}

/** lower is better: moves first, then speed */
export const boardScore = (moves: number, ms: number): number => moves * 1_000_000 + Math.min(999_999, Math.max(0, Math.round(ms)));

export async function getBoard(day: number, name: string | null): Promise<{ rows: BoardRow[]; myRank: number | null; players: number; rival: Rival }> {
  const [top, players, myRankRaw] = await Promise.all([
    redis.zRange(K.board(day), 0, 9, { by: 'rank' }),
    redis.zCard(K.board(day)),
    name ? redis.zRank(K.board(day), name) : Promise.resolve(undefined),
  ]);
  const raw = top.length ? await redis.hGetAll(K.results(day)) : {};
  const rows: BoardRow[] = top.map((t) => {
    const r = parseResult(raw[t.member]);
    return { name: t.member, moves: r?.moves ?? Math.floor(t.score / 1_000_000), ms: r?.ms ?? 0, stars: r?.stars ?? 1 };
  });
  const myRank = myRankRaw === undefined ? null : myRankRaw + 1;
  // the rival is whoever sits one place above you (or the leader if you have not played)
  let rival: Rival = null;
  const rivalRank = myRank === null ? 1 : myRank - 1;
  if (rivalRank >= 1 && players > 0) {
    const r = await redis.zRange(K.board(day), rivalRank - 1, rivalRank - 1, { by: 'rank' });
    const m = r[0];
    if (m) rival = { name: m.member, moves: Math.floor(m.score / 1_000_000), rank: rivalRank };
  }
  return { rows, myRank, players, rival };
}

export const parseResult = (s: string | undefined): DailyResult | null => {
  if (!s) return null;
  try {
    return JSON.parse(s) as DailyResult;
  } catch {
    return null;
  }
};

export async function getMyResult(day: number, name: string | null): Promise<DailyResult | null> {
  if (!name) return null;
  return parseResult(await redis.hGet(K.results(day), name));
}
