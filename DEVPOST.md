# Chakravyuh Siege

**Turn the rings. Open the path. Break the wall, together.**

A daily wheel puzzle for Reddit, built on the Chakravyuh, the spinning battle formation from the Mahabharata. Everyone gets the same siege each day. A different asura raids the wheel each day, bends one rule of the puzzle, and the whole subreddit wears down its health bar together.

![Today's siege on the splash card](docs/screenshots/desktop-01-splash.png)

## Try it

| | |
|---|---|
| Play on Reddit | **[Demo post](https://www.reddit.com/r/chakravyuh_siege_dev/comments/1yg2dnx/chakravyuh_siege_8_vritra_raids_the_garuda_vyuh/)** in [r/chakravyuh_siege_dev](https://www.reddit.com/r/chakravyuh_siege_dev/) |
| App listing | [developers.reddit.com/apps/chakravyuh-siege](https://developers.reddit.com/apps/chakravyuh-siege) |
| Gameplay video | [YouTube](PASTE-YOUTUBE-URL) · [desktop MP4](https://github.com/ansonj-dev/chakravyuh-siege/releases/download/v0.6.0/chakravyuh-siege-desktop.mp4) · [mobile MP4](https://github.com/ansonj-dev/chakravyuh-siege/releases/download/v0.6.0/chakravyuh-siege-mobile.mp4) |
| Source | [github.com/ansonj-dev/chakravyuh-siege](https://github.com/ansonj-dev/chakravyuh-siege) |

The videos follow a brand-new player from the splash card through the tutorial, a daily siege with a twist, an ambush, the result card, Forge of the Day, the Forge editor, the Asura Dex, Options and the Hall.

## Inspiration

On the thirteenth day of the Kurukshetra war, Drona arranged the Chakravyuh: rings of warriors that turned and closed around anyone who entered. Abhimanyu knew how to break in but not how to get out. That story is already a puzzle. Rotating rings, a hidden way through, and a guardian on every layer.

We wanted a daily game that felt like that story. It had to be short enough for a coffee break, have a single right answer that a solver can prove, and give a whole community a reason to fight the same battle on the same day.

## What it does

### The daily puzzle
- Five concentric rings of 12 sectors. Dark cells are open floor, lettered cells are wall.
- Drag a ring, or tap its left or right side, until a gold path of light runs from the Gate at the top to the core.
- **Teal clasps** chain two rings, so turning one turns its neighbour the other way.
- **Par is exact.** A breadth-first search over all 12⁵ = 248,832 ring positions finds the true minimum number of moves. Three stars means you matched it.
- One date-seeded puzzle for everyone each UTC day. Difficulty climbs through the week, from no clasps and par 4 on Monday to three clasps and par 9 or more on Sunday.

### A different raider every day
- **25 asuras** in a fixed 25-day cycle, 20 from the Mahabharata, Ramayana, Puranas and Rigveda, plus 5 originals that are labelled as such.
- **Asura twists.** Most raiders bend one rule for their day:
  - **Bound ring:** one ring is frozen. Line the other rings up around its gaps.
  - **Heavy ring:** one ring moves two sectors per turn.
  - **Mirror clasps:** chained rings turn the same way instead of opposite.

  Every twisted board is generated and solved by the same solver, so par stays exact and the server enforces the rule. Plain days are mixed in.
- **Ambush.** Once per siege the asura strikes. Tap the red mark in time to parry for bonus damage.

![A siege on a bound-ring day, with the coach tip and light meter](docs/screenshots/desktop-02-siege.png)

### Built for a community
- **A shared boss.** Every clear wounds the day's asura. Its health scales with yesterday's turnout, so a small subreddit can win and a big one has to work for it. When it falls, everyone who fought shares the kill.
- **Spoiler-free sharing.** One button posts your result as a comment, as you. It shows one square per move, coloured by how far the light reached (⬛🟥🟧🟨🟩🌟). It tells the story of a solve without giving away the route.
- **Forge a Vyuh.** Players carve their own boards in a tap editor, with no free text. The server checks that each board is solvable and computes its par. Others play it and vote it Good or Weak.
- **Forge of the Day.** Each day the best-rated community board that hasn't been featured yet is pinned to the top of the Forge and credited to its maker in the new daily thread. Its clears hit the raider harder.
- **Rally calls.** The app comments in the day's thread at 14:00 and 21:00 UTC while the asura still stands.
- **Rank flair (opt-in).** A moderator switch gives players flair such as "Yoddha · 4-day streak". It never replaces flair a player or moderator chose.
- **Streaks, ranks and boards.** Six ranks from Sainik to Chakradhari. The Hall shows Today (fewest moves, then fastest, with a "next rival" nudge), Week, All time and Forgers.
- **Asura Dex.** Clear an asura's siege to unlock its portrait and a real legend about it. Slain asuras get a gold mark.
- **A new post every day.** A scheduler creates each day's post at 00:00 UTC, with the raider and the twist in the title.

![An ambush mid-siege: tap the red mark to parry](docs/screenshots/desktop-03-ambush.png)

### Onboarding and focus
- One short story card with **Skip** and **Show me**, then three hands-on lessons that each teach one idea: turning, clasps, and hints. No wall of text.
- During play, a **coach** only speaks when something changes. It says which ring the light reached and which ring is in the way, and never reveals the route. The **Light** dots in the header show the same progress at a glance.
- One **result card** with stars, moves, the share squares, rank and streak, boss damage, a Dex unlock, and a countdown to the next raid. Its actions are **Share**, **Join the subreddit** and **Done**. After Done, the wheel is ready to replay right away.
- Players who already cleared today see their result first instead of being thrown back into play.

![The result card](docs/screenshots/desktop-04-result.png)

## How we built it

- **Devvit Web 0.15**, with an inline splash entry point for the feed and an expanded game entry point.
- **Client:** vanilla TypeScript and Canvas 2D, with no framework. The wheel, particles, route animation and background are drawn by hand. WebAudio handles crossfading music and sound effects.
- **Server:** Hono routes on Devvit's server runtime, with Redis hashes and sorted sets for results, boards, the boss, the Forge and user progress. Every key holding a username expires within 35 to 120 days.
- **One shared engine** (`src/shared/vyuh.ts`) runs on both sides: generation, the BFS solver, replay, the twists and the share trail. Rings are 12-bit masks, and a turn is a bit rotation.
- **Scores are never trusted.** The client sends its move list, and the server replays it against the stored puzzle, including the day's twist, before anything is ranked. A move on a bound ring fails the replay.
- **Reddit APIs:** `submitCustomPost` for the daily post, `submitComment` (as the user) for Share and as the app for rally calls and Forge of the Day, `subscribeToCurrentSubreddit` for Join, `setUserFlair` for opt-in flair, scheduler tasks, and two moderator menu items: *Create a Chakravyuh Siege post* and *Reset forged Vyuhs*.
- About 3,700 lines of TypeScript, checked by strict `tsc` (including `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`) and ESLint.

![The Forge, with Forge of the Day pinned on top](docs/screenshots/desktop-05-forge.png)

## Challenges we ran into

- **Keeping par honest with twists.** A twist changes what a move does, so the solver, generator, replay, undo and share trail all had to apply the same rule. A bound ring also can't sit on a clasp, or a neighbour would drag it. We tested 28 consecutive days: every board was solvable in exactly its par, the server rejected moves on bound rings, and undo restored the board under every twist.
- **Helping without spoiling.** Early coach tips fired on every move and felt like nagging. The final coach speaks only when the light moves, a clasp is first used, or the player has been circling for four turns.
- **A clean end state.** The first result card stacked a dozen elements and restarted the puzzle when closed. We cut it to one card with one clear next step, and kept the solved wheel replayable.
- **Fitting both screens.** The same canvas has to read on a 390 px phone and a desktop sidebar. Ring geometry is derived from the stage size, and short screens drop secondary text first.

## Accomplishments we're proud of

- A daily puzzle where par is proven, not guessed, on every board, twisted days included.
- A community loop that lives in the comment thread: shared boss, spoiler-free result squares, rally calls, and community-made boards credited by name.
- Accessibility basics done properly: ARIA labels and live regions, visible focus rings, 44 px touch targets, full keyboard play (arrow keys, H, U, R), reduced-motion support, and pinch-zoom allowed.

![Mobile: onboarding, a twisted siege, and the result card](docs/screenshots/mobile-06-phone.png)

## What we learned

The hard part of a daily game is the day, not the puzzle. That means what you see in the feed before you tap, how fast a new player gets to a real move, and what the result card asks you to do next. Most of our later changes were cuts.

## What's next

- Let the community vote on tomorrow's twist from the day's thread.
- Seasonal campaigns that walk through the full 13th-day story.
- Weekly Forge contests, with the winning board becoming Sunday's siege.

## Built with

Devvit Web · TypeScript · Hono · Redis · Canvas 2D · WebAudio · Vite

## Credits

- **Music:** three tracks made by the author with ElevenLabs music generation, trimmed and looped for the game.
- **Sound effects:** synthesised for this project by script, with no samples.
- **Asura portraits:** artwork supplied by the author.
- **Fonts:** Yatra One and Rajdhani, under the SIL Open Font License 1.1.
- **Stories:** the Mahabharata, Ramayana, Puranas and Rigveda. Asuras marked "Original" are invented for the game.

This is a new game built for Reddit's Game of the Day Hackathon. It is not a port.
