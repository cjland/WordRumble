# Word Rumble — implementation brief

A family word-race game. Everyone scans a QR code on their phone, enters a name, taps **I'm ready**, and then races through the same five word puzzles ("hurdles") at the same time. The TV shows the live race; the host runs it from a separate screen. No accounts, emails or installs. Same stack and patterns as Family Face-Off.

## Rules (one race)
- 5 hurdles of secret five-letter words. Host picks: **same words** for everyone (random, default), **different words** (each racer gets their own five, stored in players.words at race start), or **typed** by the host (same for everyone; not combinable with different words).
- Each hurdle is a 6-row grid. Green = right letter, right spot; yellow = in the word, wrong spot; gray = not in the word (standard duplicate-letter handling).
- Hurdles 2–4: the previous hurdle's answer is filled in as row 1 (already scored). Final hurdle (5): all four earlier answers fill rows 1–4, leaving 2 rows.
- Only typed guesses count as tries. Guesses must be full, valid words. Optional BLANK key (host setting, default off): BLANK, tapping a square, arrows and space only position letters while typing. Off = letters type in order.
- Missed hurdle (all rows used): the word is revealed, it counts as missed, tries = rows available + 1, and a time penalty is added (default +60 s, host 0–180). The player moves on with everyone.
- Synchronized rounds: everyone starts each hurdle at the same server time. When every racer has solved or missed it, the game runs a ready check: each racer taps Ready; when all have (or the host presses Start now), the next hurdle opens after a 3-second countdown.
- End of each hurdle: each player sees their place on that hurdle, tries and time, plus the "Who's Winning?" standings.
- No running timers on any screen. Times appear only in results.
- Pause: the host can pause a running hurdle (boards lock, guesses refused). Continuing runs a ready check; the paused time is excluded by moving the open hurdles' start forward.
- A racer can tap "Give up" (top right of the board, with a confirm): the hurdle counts as missed (word shown, penalty), same as using every row.
- Close race (host or captain): in the lobby the race is CANCELLED (joined phones show "This race was closed", join refused); mid-race it ends with results so far (no matchup credit). Buttons: Your open races (✕ Close), host console lobby, phone lobby host panel. Closed races stay in History until deleted.
- Host can press "End this hurdle": anyone still on it gets it as missed and everyone moves on (ends the race on the final hurdle).
- Scoring (host picks, default **tries**; the missed-hurdle penalty field is hidden for tries since a miss already costs rows + 1 tries): **time** = total time incl. penalties (tries break ties); **tries** = fewest total tries (time breaks ties); **triesTime** = total time + N seconds per try (host picks N, default 10).
- Unfinished players (host ends early) rank below finishers, by hurdles completed then score.
- Play with or without a TV: "Just phones" (default) puts the host straight into the race lobby on their own phone (auto-joined from the phone's profile; asks a name only the first time), with Share / Email it / Copy link and a link back to the host screen; with host controls on the phone (QR in the lobby, Start, Pause/Continue, Start now, End hurdle, End race, rematch). "With a TV" uses the host console + TV display.

## Matchups (same people, over and over)
- Each phone remembers its player (profiles table, `hd_profile` cookie, ~400 days): name + racer prefill on join.
- When a race finishes normally (every racer finished all hurdles, all have profiles, 2+ distinct people), results are saved permanently to race_results under the matchup for that exact set of people (rivalries, keyed by sorted profile ids; created on first finish; name e.g. "John vs Sarah", kept stable). Races the host ended early don't count. Games still expire after 7 days; race_results don't.
- Anyone who raced can start the rematch (`/api/games/[code]/rematch`): same settings, new words, same matchup; the starter becomes the race's captain (games.captain_player_id) and gets host controls on their phone. Host controls = host cookie OR captain.
- Matchup page `/m/[code]` (members by profile, or the host): head-to-head, current/longest streaks, recent form, last 7 days (phone's time zone), records (fastest hurdle, fastest clean race, fewest tries), side-by-side averages, wins by scoring mode, recent races; "Start a new race" / "Join the next race" (`/api/m/[code]/race`: joins the open lobby or creates a race with the matchup's last settings; creator is captain).
- New words avoid the matchup's used_words while enough remain.
- Home page lists "Your matchups" (Stats, Continue); host dashboard has a Matchups tab (all) and "Continue a matchup" under Create.
- Draw = shared first place.

## Sharing and email
- QR and share links use the page's own origin (NEXT_PUBLIC_APP_URL only when on localhost), so they always point at an address that works.
- Optional: with RESEND_API_KEY + HOST_EMAIL set, creating a race emails the host the code, join link and host-screen link (src/server/email.ts; never blocks).

## Screens
- `/` landing: join by code, link to hosting.
- `/host` password login (HOST_PASSWORD, 30-day session), tabs Races / History / Sign out. Create a New Race (defaults: Just phones, Fewest tries, Same words, BLANK off): title, penalty (time modes only), how you're playing (just phones / with a TV), winner decided by (time / tries / tries + time with seconds per try), words (same / different / typed), BLANK key. History: recent races, delete, delete expired.
- `/host/[code]` lobby with QR + code, roster with ready state, remove players, demo bots (dev / ENABLE_DEMO_TOOLS), Start race, Open TV display, live race table, End race, final results incl. the five words.
- `/display/[code]?key=…` TV: Scan to join + roster, countdown, live race board ("Hurdle N of 5", who everyone is waiting on, countdown to the next hurdle; per player: piece, name, 5 hurdle markers with attempts/time, colour pattern of the current hurdle with no letters, running clock), final podium + full table + the words, confetti.
- `/join/[code]` name + game piece, rejoin by cookie.
- `/play/[code]` lobby "I'm ready!" (and undo), how to play, countdown, the board (hurdle icons only — no name; one status line "You're Nth of M · K of M done with this hurdle"; Give up button; grid, on-screen + physical keyboard, flip animation, shake on invalid word, toast messages), waiting card (my result + this hurdle's results + who's still going), next-hurdle countdown, finished screen with splits and live place, final results.

## Look and feel
Dark navy background, white-bordered empty tiles, green / gold-yellow / slate-gray tiles, rounded slate-blue keyboard keys that take on letter colours, a row of 5 hurdle icons at the top, cut from the supplied artwork (public/brand/hurdles: pending, active, solved, missed, final, final-solved, final-missed) with the number badge drawn on top as text (yellow = current, green ✓ = cleared, red ✗ = missed). Logo artwork in public/brand (transparent). Standings and final results follow the supplied mockups. Large touch targets (≥44 px), readable from across the room on the TV, no colour-only meaning (letters + icons + text), reduced-motion support. Nothing branded from any other site.

## Security / fairness
- Secret words are never sent to a client until that player has finished that hurdle (or the race is over). Guesses are checked on the server.
- Others' progress is shown only as colour patterns, never letters.
- Same cookie/session approach as Face-Off: hashed tokens, per-game player cookie, host cookie, display key, same-origin checks, Postgres rate limits, Zod validation, no-store.
- All guess handling runs in a transaction with the player row locked; idempotent where possible.

## Stack
Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Neon Postgres + Drizzle (neon-serverless Pool, pg locally), Zod, qrcode, canvas-confetti, Vitest, Playwright. Vercel Node runtime. Polling, no sockets. `neon-setup.sql` for browser-only DB setup.

## Word lists
Generated from SCOWL (wordlist-english, MIT/SCOWL licence; credit kept in `src/data/WORDS-LICENSE.txt`) by `scripts/build-words.ts`: answers = common words (sizes 10–20, base forms only, blocklist applied); valid guesses = sizes 10–60.
