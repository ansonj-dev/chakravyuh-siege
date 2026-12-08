import { Hono } from 'hono';
import type { Context } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { FORMATIONS, dayLabel, depthTrail, replay, starsFor, trailText, twistLabel, validateForge, weekNumber } from '../../shared/vyuh';
import { ASURAS, asuraOfDay } from '../../shared/lore';
import type {
  DailyResult,
  ForgeCreateRequest,
  ForgedMeta,
  SolveRequest,
  SolveResponse,
  SplashResponse,
  StateResponse,
} from '../../shared/api';
import { getBoss, hitBoss } from '../core/boss';
import { boardScore, getBoard, getDaily, getMyResult, today } from '../core/daily';
import { getFeatured, getForged, listForged, newId, saveForged } from '../core/forge';
import { updateRankFlair } from '../core/flair';
import { DAY_S, K, TTL_DAILY } from '../core/keys';
import { addPoints, addStars, getMe, markKill, markTutorial, recordDailySolve, spendToken, topScores } from '../core/user';

export const api = new Hono();

const username = async (): Promise<string | null> => (await reddit.getCurrentUsername()) ?? null;
const bad = (c: Context, message: string, code: 400 | 401 | 404 | 429 = 400) => c.json({ ok: false, error: message }, code);

const sanitizeMoves = (v: unknown): number[] | null => {
  if (!Array.isArray(v) || v.length > 400) return null;
  const out: number[] = [];
  for (const m of v) {
    if (typeof m !== 'number' || !Number.isInteger(m)) return null;
    out.push(m);
  }
  return out;
};
const clampInt = (v: unknown, lo: number, hi: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : lo;
  return Math.max(lo, Math.min(hi, n));
};
const msToNext = (): number => 86400000 - (Date.now() % 86400000);
/** when in the puzzle the asura ambushes: one strike, at the same move count for everyone that day */
const ambushPlan = (day: number): number[] => [4 + (day % 4)];

// ---------------------------------------------------------------- state for the splash card (cheap)
api.get('/splash', async (c) => {
  const day = today();
  const [puzzle, boss, name] = await Promise.all([getDaily(day), getBoss(day), username()]);
  const [players, mine, me] = await Promise.all([redis.zCard(K.board(day)), getMyResult(day, name), getMe(name)]);
  return c.json<SplashResponse>({
    day,
    title: puzzle.title,
    par: puzzle.par,
    players,
    asura: boss.idx,
    bossPct: Math.min(1, boss.dealt / boss.max),
    bossBroken: boss.broken,
    solved: !!mine,
    stars: mine?.stars ?? 0,
    moves: mine?.moves ?? 0,
    streak: me.streak,
    subreddit: context.subredditName ?? '',
    ...(puzzle.twist ? { twist: puzzle.twist } : {}),
  });
});

// ---------------------------------------------------------------- full state for the game
api.get('/state', async (c) => {
  const day = today();
  const name = await username();
  const [puzzle, mine, boss, board, hallRaw, weekly, legends] = await Promise.all([
    getDaily(day),
    getMyResult(day, name),
    getBoss(day),
    getBoard(day, name),
    redis.zRange(K.hall, 0, 4, { by: 'rank', reverse: true }),
    topScores(K.weekly(weekNumber(day)), 8),
    topScores(K.legends, 8),
  ]);
  // anyone who fought a slain asura gets the kill, even if they cleared before the last blow
  if (name && mine && boss.broken) await markKill(name, boss.idx);
  const me = await getMe(name);
  const myWeekly = name ? ((await redis.zScore(K.weekly(weekNumber(day)), name)) ?? 0) : 0;
  const featured = await getFeatured(day, name);
  return c.json<StateResponse>({
    day,
    puzzle,
    me,
    mine,
    boss,
    board: board.rows,
    myRank: board.myRank,
    players: board.players,
    rival: board.rival,
    hall: hallRaw.map((h) => ({ name: h.member, score: h.score })),
    weekly,
    myWeekly,
    legends,
    tomorrow: asuraOfDay(day + 1),
    msToNext: msToNext(),
    ambushes: ambushPlan(day),
    subreddit: context.subredditName ?? '',
    featured,
  });
});

api.post('/tutorial/done', async (c) => {
  const name = await username();
  if (name) await markTutorial(name);
  return c.json({ ok: true });
});

/** a hint costs one Darshan token (earned by clearing the siege) */
api.post('/hint', async (c) => {
  const name = await username();
  if (!name) return c.json({ ok: true, tokens: 99 });
  const r = await spendToken(name);
  return c.json(r.ok ? { ok: true, tokens: r.tokens } : { ok: false, error: 'No Darshan tokens left. Clear a siege to earn more.', tokens: 0 });
});

// ---------------------------------------------------------------- the daily siege
api.post('/daily/solve', async (c) => {
  const name = await username();
  if (!name) return bad(c, 'Log in to Reddit to save your score.', 401);
  const body = await c.req.json<Partial<SolveRequest>>().catch(() => ({}) as Partial<SolveRequest>);
  const moves = sanitizeMoves(body.moves);
  if (!moves || moves.length === 0) return bad(c, 'bad moves');
  const ms = clampInt(body.ms, 1000, 6 * 3600 * 1000);
  const hints = clampInt(body.hints, 0, 99);
  const parries = clampInt(body.parries, 0, ambushPlan(today()).length);

  const day = today();
  const puzzle = await getDaily(day);
  const check = replay(puzzle, moves);
  if (!check.ok) return bad(c, 'That move list does not break the wall.');

  const stars = hints > 0 ? Math.min(2, starsFor(moves.length, puzzle.par)) : starsFor(moves.length, puzzle.par);
  const prev = await getMyResult(day, name);
  const trail = depthTrail(puzzle, moves);
  const result: DailyResult = { moves: moves.length, ms, stars, hints, parries, trail };

  let improved = false;
  let damage = 0;
  let points = 0;
  let newDex = false;
  let me = await getMe(name);
  const asura = asuraOfDay(day);
  if (!prev) {
    await redis.hSet(K.results(day), { [name]: JSON.stringify(result) });
    await redis.expire(K.results(day), TTL_DAILY);
    if (hints === 0) {
      await redis.zAdd(K.board(day), { member: name, score: boardScore(moves.length, ms) });
      await redis.expire(K.board(day), TTL_DAILY);
    }
    newDex = ((me.dex >> asura) & 1) === 0;
    me = await recordDailySolve(name, day, stars, asura);
    await updateRankFlair(name, me.rank, me.streak);
    damage = 100 + stars * 60 + Math.min(me.streak, 10) * 10 + parries * 40;
    points = stars * 100 + (hints === 0 ? 50 : 0) + parries * 25 + Math.min(me.streak, 10) * 10;
    await addPoints(name, weekNumber(day), points);
  } else if (hints === 0 && (moves.length < prev.moves || (prev.hints > 0 && moves.length <= prev.moves))) {
    improved = true;
    await redis.hSet(K.results(day), { [name]: JSON.stringify(result) });
    await redis.zAdd(K.board(day), { member: name, score: boardScore(moves.length, ms) });
    await redis.expire(K.board(day), TTL_DAILY);
    if (stars > prev.stars) {
      await addStars(name, stars - prev.stars);
      points = (stars - prev.stars) * 100;
      await addPoints(name, weekNumber(day), points);
    }
  }
  const boss = damage > 0 ? await hitBoss(day, name, damage) : await getBoss(day);
  if (boss.broken) await markKill(name, boss.idx);
  me = await getMe(name);
  const board = await getBoard(day, name);
  return c.json<SolveResponse>({
    ok: true,
    stars,
    moves: moves.length,
    par: puzzle.par,
    rank: board.myRank,
    damage,
    boss,
    me,
    firstTime: !prev,
    improved,
    points,
    newDex,
    tokens: me.tokens,
    rival: board.rival,
    trail,
  });
});

// ---------------------------------------------------------------- share (explicit, user-initiated comment)
api.post('/share', async (c) => {
  const name = await username();
  const postId = context.postId;
  if (!name || !postId) return bad(c, 'Open the post while logged in to share.', 401);
  const day = today();
  const mine = await getMyResult(day, name);
  if (!mine) return bad(c, "Clear today's siege first.");
  const puzzle = await getDaily(day);
  if (mine.shared) return c.json({ ok: true, already: true });
  const me = await getMe(name);
  const stars = '★'.repeat(mine.stars) + '☆'.repeat(3 - mine.stars);
  const asura = ASURAS[asuraOfDay(day)];
  const secs = Math.round(mine.ms / 1000);
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const extras = [
    mine.hints ? `${mine.hints} hint${mine.hints > 1 ? 's' : ''}` : '',
    mine.parries ? `${mine.parries} parry` : '',
    me.streak > 1 ? `${me.streak}-day streak` : '',
  ].filter(Boolean);
  const text = [
    `**Chakravyuh Siege #${day}** · ${dayLabel(day)} · ${FORMATIONS[puzzle.title] ?? 'Vyuh'}${puzzle.twist ? ` · ${twistLabel(puzzle.twist)}` : ''}`,
    '',
    `${stars} · **${mine.moves}** moves (par ${puzzle.par}) · ${time}${extras.length ? ` · ${extras.join(' · ')}` : ''}`,
    '',
    mine.trail?.length ? trailText(mine.trail) : '',
    '',
    `Wounded **${asura?.name ?? 'the asura'}**.`,
    '',
    '*Each square is one move, coloured by how far the light reached. No route spoilers.*',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n');
  try {
    await reddit.submitComment({ id: postId, text, runAs: 'USER' });
  } catch (e) {
    console.error('share failed', e);
    return bad(c, 'Could not post the comment. Reddit may need your permission first.');
  }
  await redis.hSet(K.results(day), { [name]: JSON.stringify({ ...mine, shared: true }) });
  return c.json({ ok: true });
});

/** explicit, user-initiated join of the subreddit that hosts the siege */
api.post('/subscribe', async (c) => {
  const name = await username();
  if (!name) return bad(c, 'Log in to Reddit to join.', 401);
  try {
    await reddit.subscribeToCurrentSubreddit();
  } catch (e) {
    console.error('subscribe failed', e);
    return bad(c, 'Could not join right now.');
  }
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- forge: community made vyuhs
api.get('/forge/list', async (c) => {
  const name = await username();
  const sort = c.req.query('sort') === 'new' ? 'new' : 'top';
  const items = await listForged(sort, name);
  return c.json<{ items: ForgedMeta[] }>({ items });
});

api.get('/forge/puzzle', async (c) => {
  const id = c.req.query('id') ?? '';
  const p = await getForged(id);
  if (!p) return bad(c, 'That Vyuh has been lost to time.', 404);
  return c.json({ ok: true, puzzle: p });
});

api.post('/forge/create', async (c) => {
  const name = await username();
  if (!name) return bad(c, 'Log in to Reddit to forge a Vyuh.', 401);
  const body = await c.req.json<Partial<ForgeCreateRequest>>().catch(() => ({}) as Partial<ForgeCreateRequest>);
  const rateKey = K.forgeRate(today(), name);
  const used = Number.parseInt((await redis.get(rateKey)) ?? '0', 10) || 0;
  if (used >= 3) return bad(c, 'The forge is hot: three Vyuhs per day. Come back tomorrow.', 429);
  const v = validateForge({
    open: Array.isArray(body.open) ? body.open.map((n) => Number(n)) : [],
    links: Array.isArray(body.links) ? body.links.map((l) => [Number(l[0]), Number(l[1])] as const) : [],
    scramble: Number(body.scramble ?? 10),
    title: Number(body.title ?? 0),
    sigil: Number(body.sigil ?? 0),
    seed: Number(body.seed ?? Date.now()),
  });
  if (!v.ok) return bad(c, v.error);
  const puzzle = { ...v.puzzle, id: newId() };
  await saveForged(puzzle, name);
  await redis.incrBy(rateKey, 1);
  await redis.expire(rateKey, DAY_S * 2);
  return c.json({ ok: true, id: puzzle.id, par: puzzle.par });
});

api.post('/forge/solve', async (c) => {
  const name = await username();
  if (!name) return bad(c, 'Log in to Reddit to save your clear.', 401);
  const body = await c.req.json<{ id?: string; moves?: unknown }>().catch(() => ({}) as { id?: string; moves?: unknown });
  const id = typeof body.id === 'string' ? body.id : '';
  const moves = sanitizeMoves(body.moves);
  const p = await getForged(id);
  if (!p || !moves || !moves.length) return bad(c, 'bad request', 404);
  if (!replay(p, moves).ok) return bad(c, 'That move list does not break the wall.');
  const stars = starsFor(moves.length, p.par);
  const first = (await redis.zScore(K.forgeSolved(id), name)) === undefined;
  const own = !!p.creator && p.creator.toLowerCase() === name.toLowerCase();
  let damage = 0;
  if (first) {
    await redis.zAdd(K.forgeSolved(id), { member: name, score: moves.length });
    await redis.expire(K.forgeSolved(id), DAY_S * 30);
    if (!own) {
      await redis.hIncrBy(K.forgeMeta(id), 'solves', 1);
      await redis.zIncrBy(K.forgeTop, id, 1);
      if (p.creator) {
        await redis.zIncrBy(K.hall, p.creator, 1);
        await redis.expire(K.hall, DAY_S * 60);
      }
      await addStars(name, stars);
      await addPoints(name, weekNumber(today()), stars * 40);
      damage = 60 + stars * 30;
      // Forge of the Day clears hit the raider harder
      if ((await redis.get(K.featured(today()))) === id) damage += 40;
    }
  }
  const boss = damage > 0 ? await hitBoss(today(), name, damage) : await getBoss(today());
  return c.json({ ok: true, stars, moves: moves.length, par: p.par, damage, first, own, boss });
});

api.post('/forge/vote', async (c) => {
  const name = await username();
  if (!name) return bad(c, 'Log in to Reddit to vote.', 401);
  const body = await c.req.json<{ id?: string; v?: number }>().catch(() => ({}) as { id?: string; v?: number });
  const id = typeof body.id === 'string' ? body.id : '';
  const v = body.v === 1 ? 1 : body.v === -1 ? -1 : 0;
  if (!v) return bad(c, 'bad vote');
  const p = await getForged(id);
  if (!p) return bad(c, 'gone', 404);
  if (p.creator && p.creator.toLowerCase() === name.toLowerCase()) return bad(c, 'You cannot vote on your own Vyuh.');
  if ((await redis.zScore(K.forgeSolved(id), name)) === undefined) return bad(c, 'Clear it first, then judge it.');
  const old = Number.parseInt((await redis.hGet(K.forgeVotes(id), name)) ?? '0', 10) || 0;
  if (old === v) return c.json({ ok: true });
  await redis.hSet(K.forgeVotes(id), { [name]: String(v) });
  await redis.expire(K.forgeVotes(id), DAY_S * 30);
  if (old === 1) await redis.hIncrBy(K.forgeMeta(id), 'up', -1);
  if (old === -1) await redis.hIncrBy(K.forgeMeta(id), 'down', -1);
  await redis.hIncrBy(K.forgeMeta(id), v === 1 ? 'up' : 'down', 1);
  await redis.zIncrBy(K.forgeTop, id, (v - old) * 5);
  return c.json({ ok: true });
});
