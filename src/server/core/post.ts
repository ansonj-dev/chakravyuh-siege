import { context, reddit, redis } from '@devvit/web/server';
import { FORMATIONS } from '../../shared/vyuh';
import { ASURAS, asuraOfDay } from '../../shared/lore';
import { getDaily, today } from './daily';
import { DAY_S, K } from './keys';

/** one custom post per Siege day; the id is remembered so we never double-post */
export async function createSiegePost(force = false) {
  const day = today();
  const existing = await redis.get(K.thread(day));
  if (existing && !force) return { id: existing, created: false as const, day };
  const puzzle = await getDaily(day);
  const post = await reddit.submitCustomPost({
    title: `Chakravyuh Siege #${day} | ${ASURAS[asuraOfDay(day)]?.name ?? 'An asura'} raids the ${FORMATIONS[puzzle.title]} | Par ${puzzle.par}`,
    entry: 'default',
    postData: { day },
    textFallback: {
      text: `Chakravyuh Siege #${day}: ${ASURAS[asuraOfDay(day)]?.name ?? 'An asura'} attacks. Rotate the rings until a path opens from the gate to the core. Par ${puzzle.par}. Play it in the Reddit app or on new Reddit.`,
    },
  });
  await redis.set(K.thread(day), post.id);
  await redis.expire(K.thread(day), DAY_S * 10);
  console.log(`siege post ${post.id} created for r/${context.subredditName}`);
  return { id: post.id, created: true as const, day };
}
