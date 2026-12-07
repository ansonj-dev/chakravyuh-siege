import { redis } from '@devvit/web/server';
import type { Boss } from '../../shared/api';
import { ASURAS, asuraOfDay } from '../../shared/lore';
import { DAY_S, K } from './keys';

/** health scales with yesterday's turnout, so a small sub can win and a big one has to work */
async function maxHp(day: number): Promise<number> {
  const key = K.boss(day);
  const have = Number.parseInt((await redis.hGet(key, 'max')) ?? '0', 10);
  if (have > 0) return have;
  const yesterday = await redis.zCard(K.board(day - 1));
  const max = Math.max(600, Math.min(5000, 600 + yesterday * 35));
  await redis.hSet(key, { max: String(max) });
  await redis.expire(key, DAY_S * 14);
  return max;
}

export async function getBoss(day: number): Promise<Boss> {
  const idx = asuraOfDay(day);
  const max = await maxHp(day);
  const [h, top] = await Promise.all([
    redis.hGetAll(K.boss(day)),
    redis.zRange(K.bossTop(day), 0, 4, { by: 'rank', reverse: true }),
  ]);
  const dealt = Math.min(max, Number.parseInt(h.dealt ?? '0', 10) || 0);
  return {
    idx,
    name: ASURAS[idx]?.name ?? 'Asura',
    max,
    dealt,
    last: h.last ?? null,
    top: top.map((t) => ({ name: t.member, dmg: t.score })),
    broken: dealt >= max,
    day,
  };
}

export async function hitBoss(day: number, name: string, dmg: number): Promise<Boss> {
  const key = K.boss(day);
  await maxHp(day);
  await redis.hIncrBy(key, 'dealt', dmg);
  await redis.hSet(key, { last: name });
  await redis.expire(key, DAY_S * 14);
  await redis.zIncrBy(K.bossTop(day), name, dmg);
  await redis.expire(K.bossTop(day), DAY_S * 14);
  return getBoss(day);
}
