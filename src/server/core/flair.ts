import { context, reddit, redis, settings } from '@devvit/web/server';
import { K, TTL_USER } from './keys';

/** moderators switch this on in the app's install settings; it is off by default */
export const RANK_FLAIR_SETTING = 'rankFlair';

export const flairText = (rank: string, streak: number): string => (streak > 1 ? `${rank} · ${streak}-day streak` : rank);

/**
 * Give a player their rank as user flair in this subreddit.
 * Never overwrites flair the player or a moderator chose: we only replace flair that is empty
 * or that this app set last time. Any failure is logged and ignored so a clear always counts.
 */
export async function updateRankFlair(name: string, rank: string, streak: number): Promise<void> {
  try {
    if ((await settings.get<boolean>(RANK_FLAIR_SETTING)) !== true) return;
    const sub = context.subredditName;
    if (!sub) return;
    const text = flairText(rank, streak);
    const ours = (await redis.get(K.flairSet(name))) ?? '';
    const user = await reddit.getUserByUsername(name);
    if (!user) return;
    const current = (await user.getUserFlairBySubreddit(sub))?.flairText ?? '';
    if (current === text) return;
    if (current && current !== ours) return;
    await reddit.setUserFlair({ subredditName: sub, username: name, text, backgroundColor: '#e8b84a', textColor: 'dark' });
    await redis.set(K.flairSet(name), text);
    await redis.expire(K.flairSet(name), TTL_USER);
  } catch (e) {
    console.error('rank flair skipped', e);
  }
}
