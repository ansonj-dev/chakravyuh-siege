import { Hono } from 'hono';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { createSiegePost } from '../core/post';
import { reddit } from '@devvit/web/server';
import { ASURAS } from '../../shared/lore';
import { getBoss } from '../core/boss';
import { today } from '../core/daily';
import { removeForged } from '../core/forge';
import { K } from '../core/keys';
import { dayNumber } from '../../shared/vyuh';

export const internal = new Hono();

internal.post('/triggers/on-app-install', async (c) => {
  try {
    const r = await createSiegePost();
    return c.json<TriggerResponse>({ status: 'success', message: `Siege #${r.day} ready in r/${context.subredditName}` }, 200);
  } catch (e) {
    console.error('install post failed', e);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create the first siege post' }, 400);
  }
});

/** deleted siege post: drop its thread pointer so a fresh one can be made */
internal.post('/triggers/on-post-delete', async (c) => {
  try {
    const body = await c.req.json<{ postId?: string }>().catch(() => ({}) as { postId?: string });
    const day = dayNumber(Date.now());
    if (body.postId && (await redis.get(K.thread(day))) === body.postId) await redis.del(K.thread(day));
    return c.json<TriggerResponse>({ status: 'success', message: 'ok' }, 200);
  } catch {
    return c.json<TriggerResponse>({ status: 'error', message: 'failed' }, 400);
  }
});

internal.post('/cron/daily-siege', async (c) => {
  try {
    const r = await createSiegePost();
    return c.json({ status: 'ok', created: r.created, day: r.day }, 200);
  } catch (e) {
    console.error('daily siege failed', e);
    return c.json({ status: 'error' }, 500);
  }
});

internal.post('/menu/post-create', async (c) => {
  try {
    const r = await createSiegePost(true);
    return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${r.id.replace('t3_', '')}` }, 200);
  } catch (e) {
    console.error('menu post failed', e);
    return c.json<UiResponse>({ showToast: 'Failed to create the siege post' }, 400);
  }
});

/** moderator safety valve: wipe every community-forged Vyuh */
internal.post('/menu/reset-forge', async (c) => {
  try {
    const ids = (await redis.zRange(K.forgeNew, 0, -1, { by: 'rank' })).map((m) => m.member);
    await removeForged(ids);
    await redis.del(K.hall);
    return c.json<UiResponse>({ showToast: `Cleared ${ids.length} forged Vyuhs` }, 200);
  } catch (e) {
    console.error('reset forge failed', e);
    return c.json<UiResponse>({ showToast: 'Could not clear the forge' }, 400);
  }
});

/** a rally call in the day's thread, posted by the app (no user data involved) */
async function rally(kind: 'noon' | 'last'): Promise<{ ok: boolean }> {
  const day = today();
  const postId = await redis.get(K.thread(day));
  if (!postId) return { ok: false };
  const boss = await getBoss(day);
  if (boss.broken) return { ok: true };
  const a = ASURAS[boss.idx];
  const left = Math.max(0, boss.max - boss.dealt);
  const pct = Math.round((100 * left) / boss.max);
  const text =
    kind === 'noon'
      ? `**${a?.name ?? 'The asura'} still stands at ${pct}% health.** ${a?.taunt ?? ''}\n\nOpen the post, break the wall, and wound it. Every clear counts.`
      : `**Last call.** ${a?.name ?? 'The asura'} has ${left} HP left and the siege closes at midnight UTC. A few more clears will slay it for everyone.`;
  await reddit.submitComment({ id: postId as `t3_${string}`, text });
  return { ok: true };
}
internal.post('/cron/rally-noon', async (c) => {
  try {
    return c.json({ status: 'ok', ...(await rally('noon')) }, 200);
  } catch (e) {
    console.error('rally failed', e);
    return c.json({ status: 'error' }, 500);
  }
});
internal.post('/cron/rally-last', async (c) => {
  try {
    return c.json({ status: 'ok', ...(await rally('last')) }, 200);
  } catch (e) {
    console.error('last call failed', e);
    return c.json({ status: 'error' }, 500);
  }
});
