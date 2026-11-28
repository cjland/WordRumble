# Word Rumble — implementation brief

A family word-race game. Everyone scans a QR code on their phone, enters a name, taps **I'm ready**, and then races through the same five word puzzles ("hurdles") at the same time. The TV shows the live race; the host runs it from a separate screen. No accounts, emails or installs. Same stack and patterns as Family Face-Off.

## Rules (one race)
- 5 hurdles. Every player gets the same 5 secret five-letter words, chosen per game (random from the answer list, or typed by the host).
- Each hurdle is a 6-row grid. Green = right letter, right spot; yellow = in the word, wrong spot; gray = not in the word (standard duplicate-letter handling).
- Hurdles 2–4: the previous hurdle's answer is filled in as row 1 (already scored). Final hurdle (5): all four earlier answers fill rows 1–4, leaving 2 rows.
- Only typed guesses count as attempts. Guesses must be valid words.
- Missed hurdle (all rows used): the word is revealed, the hurdle counts as missed, attempts = rows available + 1, and a time penalty is added (default +60 s, host can set 0–300). The player moves on to the next hurdle, so everyone finishes.
- Hurdles are synchronized rounds: everyone starts each hurdle at the same server time. The next hurdle opens only when every racer has solved or missed the current one, after a 5-second countdown (the first one after the race-start countdown). Players who finish early see their result and who's still going.
- Timing: each hurdle's time runs from when it opens to the solving/last guess. Waiting for others and countdowns are not counted.
- Host can press "End this hurdle": anyone still on it gets it as missed (penalty) and everyone moves on (ends the race on the final hurdle).
- Ranking: finished players by total time (hurdle times + penalties), then fewer total attempts, then name. Unfinished players (if the host ends the race early) rank below, by hurdles completed then time so far.
- The race ends automatically when every racer has finished, or when the host presses End race.

## Screens
- `/` landing: join by code, link to hosting.
- `/host` password login (HOST_PASSWORD), create game (title, penalty, random or custom words), recent games, delete.
- `/host/[code]` lobby with QR + code, roster with ready state, remove players, demo bots (dev / ENABLE_DEMO_TOOLS), Start race, Open TV display, live race table, End race, final results incl. the five words.
- `/display/[code]?key=…` TV: Scan to join + roster, countdown, live race board ("Hurdle N of 5", who everyone is waiting on, countdown to the next hurdle; per player: piece, name, 5 hurdle markers with attempts/time, colour pattern of the current hurdle with no letters, running clock), final podium + full table + the words, confetti.
- `/join/[code]` name + game piece, rejoin by cookie.
- `/play/[code]` lobby "I'm ready!" (and undo), how to play, countdown, the board (hurdle icons, grid, on-screen + physical keyboard, flip animation, shake on invalid word, toast messages), waiting card (my result + this hurdle's results + who's still going), next-hurdle countdown, finished screen with splits and live place, final results.

## Look and feel
Dark navy background, white-bordered empty tiles, green / gold-yellow / slate-gray tiles, rounded slate-blue keyboard keys that take on letter colours, a row of 5 hurdle icons at the top (cleared = green, missed = red, current = highlighted, final = flag). Large touch targets (≥44 px), readable from across the room on the TV, no colour-only meaning (letters + icons + text), reduced-motion support. Nothing branded from any other site.

## Security / fairness
- Secret words are never sent to a client until that player has finished that hurdle (or the race is over). Guesses are checked on the server.
- Others' progress is shown only as colour patterns, never letters.
- Same cookie/session approach as Face-Off: hashed tokens, per-game player cookie, host cookie, display key, same-origin checks, Postgres rate limits, Zod validation, no-store.
- All guess handling runs in a transaction with the player row locked; idempotent where possible.

## Stack
Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Neon Postgres + Drizzle (neon-serverless Pool, pg locally), Zod, qrcode, canvas-confetti, Vitest, Playwright. Vercel Node runtime. Polling, no sockets. `neon-setup.sql` for browser-only DB setup.

## Word lists
Generated from SCOWL (wordlist-english, MIT/SCOWL licence; credit kept in `src/data/WORDS-LICENSE.txt`) by `scripts/build-words.ts`: answers = common words (sizes 10–20, base forms only, blocklist applied); valid guesses = sizes 10–60.
