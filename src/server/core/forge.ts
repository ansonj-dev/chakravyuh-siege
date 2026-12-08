import { redis } from '@devvit/web/server';
import { weekNumber } from '../../shared/vyuh';
import type { Puzzle } from '../../shared/vyuh';
import type { ForgedMeta } from '../../shared/api';
import { DAY_S, K, TTL_FORGE } from './keys';
import { addPoints } from './user';

const POOL_MAX = 200;
const n = (v: string | undefined): number => (v ? Number.parseInt(v, 10) || 0 : 0);

export const newId = (): string => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export async function saveForged(p: Puzzle, creator: string): Promise<void> {
  const stored: Puzzle = { ...p, creator };
  await redis.hSet(K.forgePuz, { [p.id]: JSON.stringify(stored) });
  await redis.hSet(K.forgeMeta(p.id), {
    creator,
    title: String(p.title),
    sigil: String(p.sigil),
    par: String(p.par),
    links: String(p.links.length),
    solves: '0',
    up: '0',
    down: '0',
    createdAt: String(Date.now()),
  });
  await redis.expire(K.forgeMeta(p.id), TTL_FORGE);
  await redis.zAdd(K.forgeNew, { member: p.id, score: Date.now() });
  await redis.zAdd(K.forgeTop, { member: p.id, score: 0 });
  await redis.expire(K.forgePuz, TTL_FORGE);
  await redis.expire(K.forgeNew, TTL_FORGE);
  await redis.expire(K.forgeTop, TTL_FORGE);
  await trimPool();
}

/** keep the newest POOL_MAX; forget the rest (and their data) */
async function trimPool(): Promise<void> {
  const total = await redis.zCard(K.forgeNew);
  if (total <= POOL_MAX) return;
  const old = await redis.zRange(K.forgeNew, 0, total - POOL_MAX - 1, { by: 'rank' });
  const ids = old.map((o) => o.member);
  if (!ids.length) return;
  await removeForged(ids);
}

export async function removeForged(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await redis.zRem(K.forgeNew, ids);
  await redis.zRem(K.forgeTop, ids);
  await redis.hDel(K.forgePuz, ids);
  for (const id of ids) await redis.del(K.forgeMeta(id), K.forgeSolved(id), K.forgeVotes(id));
}

export async function getForged(id: string): Promise<Puzzle | null> {
  const s = await redis.hGet(K.forgePuz, id);
  if (!s) return null;
  try {
    return JSON.parse(s) as Puzzle;
  } catch {
    return null;
  }
}

async function metaFor(id: string, name: string | null): Promise<ForgedMeta | null> {
  const m = await redis.hGetAll(K.forgeMeta(id));
  if (!m.creator) return null;
  const solved = name ? (await redis.zScore(K.forgeSolved(id), name)) !== undefined : false;
  const vote = name ? n(await redis.hGet(K.forgeVotes(id), name)) : 0;
  return {
    id,
    creator: m.creator,
    title: n(m.title),
    sigil: n(m.sigil),
    par: n(m.par),
    links: n(m.links),
    solves: n(m.solves),
    up: n(m.up),
    down: n(m.down),
    mine: !!name && m.creator.toLowerCase() === name.toLowerCase(),
    solved,
    vote,
    createdAt: n(m.createdAt),
  };
}

export async function listForged(sort: 'top' | 'new', name: string | null): Promise<ForgedMeta[]> {
  const key = sort === 'top' ? K.forgeTop : K.forgeNew;
  const rows = await redis.zRange(key, 0, 14, { by: 'rank', reverse: true });
  const out: ForgedMeta[] = [];
  for (const r of rows) {
    const meta = await metaFor(r.member, name);
    if (meta) out.push(meta);
  }
  return out;
}

/** glory for a forger whose Vyuh is picked as Forge of the Day */
export const FEATURED_GLORY = 100;

/**
 * Forge of the Day: the best-rated community Vyuh (clears + votes) that has not been featured
 * before. Picked lazily on the first request of the day and then fixed for everyone.
 */
export async function getFeatured(day: number, name: string | null): Promise<ForgedMeta | null> {
  let id = await redis.get(K.featured(day));
  if (!id) {
    const seen = new Set((await redis.zRange(K.featuredSeen, 0, -1, { by: 'rank' })).map((m) => m.member));
    const top = await redis.zRange(K.forgeTop, 0, 19, { by: 'rank', reverse: true });
    const pick = top.find((t) => t.score > 0 && !seen.has(t.member));
    if (!pick) return null;
    // only the first request of the day claims the pick and rewards the forger
    const claim = await redis.incrBy(`${K.featured(day)}:claim`, 1);
    await redis.expire(`${K.featured(day)}:claim`, DAY_S * 3);
    if (claim !== 1) {
      id = await redis.get(K.featured(day));
      return id ? metaFor(id, name) : null;
    }
    id = pick.member;
    await redis.set(K.featured(day), id);
    await redis.expire(K.featured(day), DAY_S * 3);
    await redis.zAdd(K.featuredSeen, { member: id, score: day });
    await redis.expire(K.featuredSeen, TTL_FORGE);
    const creator = (await redis.hGet(K.forgeMeta(id), 'creator')) ?? '';
    if (creator) await addPoints(creator, weekNumber(day), FEATURED_GLORY);
  }
  return metaFor(id, name);
}
