import { context, reddit, redis } from '@devvit/web/server';
import { FORMATIONS, twistLabel, twistRule } from '../../shared/vyuh';
import { ASURAS, asuraOfDay } from '../../shared/lore';
import { getDaily, today } from './daily';
import { getFeatured } from './forge';
import { DAY_S, K } from './keys';

/** one custom post per Siege day; the id is remembered so we never double-post */
export async function createSiegePost(force = false) {
  const day = today();
  const existing = await redis.get(K.thread(day));
  if (existing && !force) return { id: existing, created: false as const, day };
  const puzzle = await getDaily(day);
  const asura = ASURAS[asuraOfDay(day)]?.name ?? 'An asura';
  const twist = twistLabel(puzzle.twist);
  const post = await reddit.submitCustomPost({
    title: `Chakravyuh Siege #${day} | ${asura} raids the ${FORMATIONS[puzzle.title]}${twist ? ` | ${twist}` : ''} | Par ${puzzle.par}`,
    entry: 'default',
    postData: { day },
    textFallback: {
      text: `Chakravyuh Siege #${day}: ${asura} attacks. Rotate the rings until a path opens from the gate to the core.${puzzle.twist ? ` Today's twist: ${twistRule(puzzle.twist)}` : ''} Par ${puzzle.par}. Play it in the Reddit app or on new Reddit.`,
    },
  });
  await redis.set(K.thread(day), post.id);
  await redis.expire(K.thread(day), DAY_S * 10);
  console.log(`siege post ${post.id} created for r/${context.subredditName}`);
  await announceFeatured(day, post.id);
  return { id: post.id, created: true as const, day };
}

/** credit today's Forge of the Day maker in the new thread (posted by the app, never blocks the post) */
async function announceFeatured(day: number, postId: `t3_${string}`): Promise<void> {
  try {
    const f = await getFeatured(day, null);
    if (!f) return;
    const text = [
      `**Forge of the Day:** ${FORMATIONS[f.title] ?? 'a Vyuh'} by u/${f.creator} · par ${f.par} · cleared ${f.solves} time${f.solves === 1 ? '' : 's'}.`,
      '',
      'Open the siege, then the Forge tab to play it. Clears of the Forge of the Day hit the raider harder.',
    ].join('\n');
    await reddit.submitComment({ id: postId, text });
  } catch (e) {
    console.error('featured announcement skipped', e);
  }
}
