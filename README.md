# Chakravyuh Siege

A daily puzzle-and-raid game for Reddit, built around the Chakravyuh, the spinning wheel formation of the Mahabharata. Five rings, each held by a guardian. Turn them until a path opens from the Gate to the core. Every day a different asura from the old stories raids the wheel, and the whole subreddit fights it together.

![Chakravyuh Siege splash card](docs/screenshots/desktop-01-splash.png)

| | | |
|---|---|---|
| ![Siege](docs/screenshots/desktop-02-siege.png) | ![Ambush](docs/screenshots/desktop-03-ambush.png) | ![Result](docs/screenshots/desktop-04-result.png) |

![Mobile](docs/screenshots/mobile-06-phone.png)

Gameplay videos: [desktop](https://github.com/ansonj-dev/chakravyuh-siege/releases/download/v0.6.0/chakravyuh-siege-desktop.mp4) · [mobile](https://github.com/ansonj-dev/chakravyuh-siege/releases/download/v0.6.0/chakravyuh-siege-mobile.mp4). Hackathon write-up: [DEVPOST.md](DEVPOST.md).

## How to play

1. Open the post and tap **Break the wall**.
2. Dark cells are open floor; lettered cells are wall. Drag a ring, or tap its left or right side to push that side down.
3. **Teal clasps** chain two rings: turning one turns the other the opposite way.
4. When a gold path joins the Gate (top) to the glowing core, the wall breaks.
5. Fewer moves earn more stars. Par is the true optimum, found by a solver.
6. **Ambush**: once per siege, the asura strikes. Tap the red mark in time to parry for bonus damage.
7. **Coach**: after every turn a short tip says what changed and where to look next (for example which ring is blocking the light). It never shows the route. Tips only speak when something changes; switch them off in Options (which also holds Music and Sound effects). The Light dots show how many rings your path reaches.

First launch shows one short story card, then three quick hands-on lessons. Both can be skipped, and Options can replay the tutorial.

## Why come back

- **Daily Siege**: one date-seeded puzzle for everyone, easier early in the week, brutal at the weekend.
- **Asura twists**: most raiders bend one rule for their day. *Bound ring* (one ring is frozen), *Heavy ring* (one ring moves two sectors per turn) or *Mirror clasps* (chained rings turn the same way). Plain days are mixed in. Every twisted board is generated and solved by the same breadth-first solver, so par stays exact and the server replay enforces the rule.
- **Daily asura raid**: 25 asuras in a fixed 25-day cycle. Each has a shared health bar. Enough clears slay it for everyone.
- **Asura Dex**: clear a siege to meet that day's asura and unlock its portrait and a real legend or fact. Slain asuras get a gold mark. Tomorrow's raider is a silhouette.
- **Ring guardians**: each ring is a guardian from the thirteenth day (Jayadratha, Kritavarma, Kripa, Karna, Drona) with its own colour and lore. The second ring carries the 12-syllable Vasudeva mantra, one syllable per sector.
- **Darshan tokens**: hints cost one. You start with three and earn one per daily clear. Hints keep you off the ranked board.
- **Leaderboards**: Today (fewest moves, then fastest, with a "next rival" nudge), Week, all-time Legends, and Forgers.
- **Streaks and ranks**: Sainik up to Chakradhari.
- **Forge a Vyuh**: players carve their own ring layout (no free text), stamped with an asura sigil. The server checks solvability and computes par. Others play it and vote.
- **Forge of the Day**: each day the best-rated community Vyuh that has not been featured yet is pinned to the top of the Forge, credited to its maker in the new thread, and its clears hit the raider harder. The maker earns 100 glory.
- **Rank flair (opt-in)**: moderators can switch on "Give players their rank as user flair" in the app settings. After a daily clear players get flair such as "Yoddha · 4-day streak". The app never replaces flair a player or moderator chose.
- **Share**: after a clear you may post your result as a comment, only from an explicit button press, as you. The comment carries a spoiler-free trail: one square per move, coloured by how far the light reached.
- **Join**: the result card offers a one-tap join of the host subreddit (explicit button press only).
- **Rally calls**: the app comments in the day's thread at 14:00 and 21:00 UTC while the asura still stands. Remove the `rally-*` tasks in `devvit.json` to turn this off.

## Setup

```bash
npm install
npx devvit login
npm run dev        # devvit playtest on a dev subreddit
npm run launch     # upload for review
```

Moderators get two subreddit menu items: **Create a Chakravyuh Siege post** and **Reset forged Vyuhs**. A new post is created daily at 00:00 UTC.

## How it works

- `src/shared/vyuh.ts`: the engine. Rings are 12-bit masks; a breadth-first search over 12^5 states gives par and hints.
- `src/shared/lore.ts`: guardians, the 25 asuras, facts.
- `src/server`: Hono routes. Scores are never trusted: the client sends its move list and the server replays it.
- `src/client`: vanilla TypeScript and canvas, mobile first, WebAudio. Keyboard play: arrows (up/down pick a ring, left/right turn), H hint, U undo, R reset.
- Storage: Redis hashes and sorted sets with expiries.

## Privacy and rules

- No external network calls. No LLM or generative AI at runtime.
- Only your Reddit username is stored (scores, streak, tokens, votes), with expiry.
- User content is limited to ring layouts, a formation name and a sigil from fixed lists.
- No Reddit branding or Snoo artwork.
- Legends are retold from Hindu texts; asuras marked "Original" are invented for the game.

## Changelog

- 0.6.0: merged the v4 look (warmer lampblack palette, calmer background, one Options button with separate Music, Sound effects and Move tips, quieter coach, shorter copy throughout). The bottom tabs stay on screen while you play, and after a clear the wheel is immediately playable again with your best score and result one tap away.
- 0.5.0: asura twists (bound ring, heavy ring, mirror clasps), Forge of the Day, opt-in rank flair, twist shown on the post title, splash, wheel, result card and share comment.
- 0.4.0: faster onboarding (no story wall, two lessons with Skip), focused play (nav and guardian lore hidden while solving, no idle taunts, one ambush per siege), splash shows name, date, siege number, stats and streak, one compact result card with Share and Join, cleared players see their result instead of a forced replay, spoiler-free share trail, pinch-zoom allowed.
- 0.3.0: per-move coach tips and light-depth meter, calmer default soundtrack (mantra bed removed), plaque-style UI, accessibility pass (ARIA labels, focus rings, 44px targets, reduced-motion support, keyboard play), short-screen layout.
- 0.2.0: daily asura raids, ambush parry, Asura Dex, ring guardians, Darshan tokens, weekly and all-time boards, rival nudge, rally calls, new visuals, music and sound effects.
- 0.1.0: first release.

## Credits

See `CREDITS.md`.
