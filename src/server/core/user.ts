import { redis } from '@devvit/web/server';
import { rankFor } from '../../shared/vyuh';
import type { Me } from '../../shared/api';
import { DAY_S, K, TTL_USER } from './keys';

export const START_TOKENS = 3;
const num = (v: string | undefined): number => (v ? Number.parseInt(v, 10) || 0 : 0);

export async function getMe(name: string | null): Promise<Me> {
  if (!name) {
    return { name: null, streak: 0, bestStreak: 0, solves: 0, stars: 0, rank: rankFor(0), tutorialDone: true, tokens: 0, dex: 0, kills: 0, points: 0 };
  }
  const h = await redis.hGetAll(K.user(name));
  const stars = num(h.stars);
  return {
    name,
    streak: num(h.streak),
    bestStreak: num(h.best),
    solves: num(h.solves),
    stars,
    rank: rankFor(stars),
    tutorialDone: h.tut === '1',
    tokens: h.tokens === undefined ? START_TOKENS : num(h.tokens),
    dex: num(h.dex),
    kills: num(h.kills),
    points: num(h.points),
  };
}

/** streak only moves on the first scored solve of a day */
export async function recordDailySolve(name: string, day: number, stars: number, asura: number): Promise<Me> {
  const key = K.user(name);
  const h = await redis.hGetAll(key);
  const last = num(h.last);
  let streak = num(h.streak);
  if (last === day - 1) streak += 1;
  else if (last !== day) streak = 1;
  const best = Math.max(num(h.best), streak);
  // a Darshan token for every first clear, a bonus every third day of a streak
  const tokens = Math.min(9, (h.tokens === undefined ? START_TOKENS : num(h.tokens)) + 1 + (streak % 3 === 0 ? 1 : 0));
  await redis.hSet(key, {
    tokens: String(tokens),
    dex: String(num(h.dex) | (1 << asura)),
    streak: String(streak),
    best: String(best),
    last: String(day),
    solves: String(num(h.solves) + 1),
    stars: String(num(h.stars) + stars),
  });
  await redis.expire(key, TTL_USER);
  return getMe(name);
}

export async function addStars(name: string, stars: number): Promise<void> {
  const key = K.user(name);
  await redis.hIncrBy(key, 'stars', stars);
  await redis.expire(key, TTL_USER);
}

export async function markTutorial(name: string): Promise<void> {
  await redis.hSet(K.user(name), { tut: '1' });
  await redis.expire(K.user(name), TTL_USER);
}

/** spend one hint token; false when the purse is empty */
export async function spendToken(name: string): Promise<{ ok: boolean; tokens: number }> {
  const key = K.user(name);
  const h = await redis.hGetAll(key);
  const have = h.tokens === undefined ? START_TOKENS : num(h.tokens);
  if (have <= 0) return { ok: false, tokens: 0 };
  await redis.hSet(key, { tokens: String(have - 1) });
  await redis.expire(key, TTL_USER);
  return { ok: true, tokens: have - 1 };
}

export async function addPoints(name: string, week: number, pts: number): Promise<void> {
  if (pts <= 0) return;
  await redis.hIncrBy(K.user(name), 'points', pts);
  await redis.zIncrBy(K.weekly(week), name, pts);
  await redis.expire(K.weekly(week), DAY_S * 21);
  await redis.zIncrBy(K.legends, name, pts);
  await redis.expire(K.legends, DAY_S * 120);
}

export async function markKill(name: string, asura: number): Promise<void> {
  const key = K.user(name);
  const cur = num(await redis.hGet(key, 'kills'));
  if ((cur >> asura) & 1) return;
  await redis.hSet(key, { kills: String(cur | (1 << asura)) });
  await redis.expire(key, TTL_USER);
}

export async function topScores(zkey: string, n: number): Promise<Array<{ name: string; score: number }>> {
  const t = await redis.zRange(zkey, 0, n - 1, { by: 'rank', reverse: true });
  return t.map((x) => ({ name: x.member, score: x.score }));
}
