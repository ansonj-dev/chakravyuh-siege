## Inspiration

On the thirteenth day of the Kurukshetra war, Drona arranged the **Chakravyuh**: rings of warriors that turned and closed around anyone who entered. Young Abhimanyu knew how to break in but not how to get out. That story is already a puzzle, with rotating rings, a hidden way through, and a guardian on every layer.

We wanted a daily game that felt like that story. It had to be short enough for a coffee break, have one right answer that a solver can prove, and give a whole subreddit a reason to fight the same battle on the same day.

## What it does

**Chakravyuh Siege** is a daily wheel puzzle that lives inside a Reddit post. Turn the rings, open the path, and break the wall together.

- **Play it:** [demo post in r/chakravyuh_siege_dev](https://www.reddit.com/r/chakravyuh_siege_dev/comments/1yg2dnx/chakravyuh_siege_8_vritra_raids_the_garuda_vyuh/) · [app listing](https://developers.reddit.com/apps/chakravyuh-siege)

![Today's siege on the splash card](https://raw.githubusercontent.com/ansonj-dev/chakravyuh-siege/main/docs/screenshots/desktop-01-splash.png)

**The daily puzzle**
- Five concentric rings of 12 sectors. Dark cells are open floor, lettered cells are wall.
- Drag a ring, or tap its left or right side, until a gold path of light runs from the Gate at the top to the core.
- **Teal clasps** chain two rings, so turning one turns its neighbour the other way.
- **Par is exact.** A solver checks every reachable ring position (12⁵ = 248,832) to find the true minimum number of moves. Three stars means you matched it.
- Everyone gets the same date-seeded puzzle each UTC day. Difficulty climbs through the week, from no clasps on Monday to three clasps and par 9 or more on Sunday.

**A different raider every day**
- **25 asuras** in a fixed 25-day cycle. 20 come from the Mahabharata, Ramayana, Puranas and Rigveda, and 5 are originals labelled as such.
- **Asura twists.** Most raiders change one rule for their day:
  - **Bound ring:** one ring is frozen and can't be turned.
  - **Heavy ring:** one ring moves two sectors per turn.
  - **Mirror clasps:** chained rings turn the same way instead of opposite.
- **Ambush.** Once per siege the asura strikes. Tap the red mark in time to parry for bonus damage.

![A bound-ring siege, with the coach tip and light meter](https://raw.githubusercontent.com/ansonj-dev/chakravyuh-siege/main/docs/screenshots/desktop-02-siege.png)

**Built for a community**
- **Shared boss.** Every clear wounds the day's asura for the whole subreddit. Its health scales with yesterday's turnout, so a small community can win and a big one has to work for it.
- **Spoiler-free sharing.** One button posts your result as a comment, as you. It shows one square per move, coloured by how far the light reached (⬛🟥🟧🟨🟩🌟), without giving away the route.
- **Forge a Vyuh.** Players build their own boards in a tap editor, with no free text. The server checks that each board is solvable and computes its par. Others play it and vote it Good or Weak.
- **Forge of the Day.** The best-rated community board that hasn't been featured yet is pinned to the top of the Forge. Its maker is credited in the new daily thread, and its clears hit the raider harder.
- **Daily posts and rally comments.** A scheduler posts each day's siege at 00:00 UTC, with the raider and twist in the title. It also comments at 14:00 and 21:00 UTC while the asura still stands.
- **Rank flair (opt-in).** Players get flair like "Yoddha · 4-day streak". It never replaces flair a player or moderator chose.
- **Streaks, six ranks, and the Hall**, with Today, Week, All time and Forgers boards and a "next rival" nudge.
- **Asura Dex.** Clear an asura's siege to unlock its portrait and a real legend about it.

![An ambush mid-siege: tap the red mark to parry](https://raw.githubusercontent.com/ansonj-dev/chakravyuh-siege/main/docs/screenshots/desktop-03-ambush.png)

**Fast onboarding, clear ending**
- One short story card, then three hands-on lessons with a Skip link: turning, clasps, and hints.
- During play, a coach speaks only when something changes, such as which ring the light reached or which ring is in the way. It never reveals the route.
- One result card with stars, move squares, rank, streak, boss damage and a Dex unlock. Its actions are **Share**, **Join the subreddit** and **Done**, and the wheel is ready to replay straight away.

![The result card](https://raw.githubusercontent.com/ansonj-dev/chakravyuh-siege/main/docs/screenshots/desktop-04-result.png)

## How we built it

- **Devvit Web 0.15**, with an inline splash card for the feed and an expanded view for the game.
- **Client:** vanilla TypeScript and Canvas 2D, with no framework. The wheel, particles, route animation and background are drawn by hand. WebAudio handles crossfading music and sound effects.
- **Server:** Hono routes on Devvit's server, with Redis hashes and sorted sets for results, boards, the boss, the Forge and player progress. Every key holding a username expires within 35 to 120 days.
- **One shared engine** (`src/shared/vyuh.ts`) runs on both client and server: puzzle generation, the breadth-first solver, replay, the twists and the share squares. Each ring is a 12-bit mask, and a turn is a bit rotation.
- **Scores are never trusted.** The client sends its move list, and the server replays it against the stored puzzle, including the day's twist, before anything is ranked.
- **Reddit features:** daily custom posts, comments (as the player for Share, as the app for rally calls and Forge of the Day), subscribe for the Join button, user flair, scheduler tasks, and two moderator menu items.
- About 3,700 lines of TypeScript under strict `tsc` and ESLint.
- **Assets:**
  - **Music:** three tracks made with ElevenLabs music generation, trimmed and looped.
  - **Sound effects:** synthesised by script, with no samples.
  - **Asura portraits:** artwork supplied by the author.
  - **Fonts:** Yatra One and Rajdhani, under the SIL Open Font License.

![The Forge, with Forge of the Day pinned on top](https://raw.githubusercontent.com/ansonj-dev/chakravyuh-siege/main/docs/screenshots/desktop-05-forge.png)

## Challenges we ran into

- **Keeping par honest with twists.** A twist changes what a move does, so the solver, generator, server replay, undo and share squares all had to apply the same rule. A bound ring also can't sit on a clasp, or its neighbour would drag it. We tested 28 consecutive days:
  - every board was solvable in exactly its par;
  - the server rejected moves on bound rings;
  - undo restored the board under every twist.
- **Helping without spoiling.** Early coach tips fired on every move and felt like nagging. The final coach speaks only when the light moves, when a clasp is first used, or when the player has circled for four turns.
- **A clean end state.** The first result card stacked a dozen elements and restarted the puzzle when closed. We cut it to one card with one clear next step.
- **One canvas, two screens.** The wheel has to read on a 390 px phone and a desktop sidebar. Ring sizes come from the stage size, and short screens drop secondary text first.

## Accomplishments that we're proud of

- A daily puzzle where par is proven, not guessed, on every board, twist days included.
- A community loop that lives in the comment thread: a shared boss, spoiler-free result squares, rally calls, and community boards credited by name.
- A real sense of place, with five named guardians, 25 raiders, and a short sourced legend for each one.
- Accessibility done properly:
  - ARIA labels and live regions;
  - visible focus rings and 44 px touch targets;
  - full keyboard play (arrow keys, H, U, R);
  - reduced-motion support and pinch-zoom.

![Mobile: onboarding, a twisted siege, and the result card](https://raw.githubusercontent.com/ansonj-dev/chakravyuh-siege/main/docs/screenshots/mobile-06-phone.png)

## What we learned

- **The hard part of a daily game is the day, not the puzzle.** That means what you see in the feed before you tap, how fast a new player makes a real move, and what the result card asks you to do next.
- **Cutting helped most.** Most of our best changes removed things: fewer screens, fewer pop-up messages, one ambush instead of two.
- **A solver keeps the design honest.** Once the solver could prove par, every new idea (clasps, twists, community boards) had to pass the same test. That kept the puzzle fair.

## What's next for Chakravyuh Siege

- **Community-chosen twists:** let the subreddit vote on tomorrow's twist in the day's thread.
- **Weekly Forge contests:** the winning community board becomes Sunday's siege.
- **Seasonal campaigns** that walk through the full story of the thirteenth day, one guardian at a time.
- **Launching** to a dedicated public subreddit after Reddit's app review.

This is a new game built for Reddit's Game of the Day Hackathon. It is not a port.
