# Word Rumble

A family word race. Everyone scans a QR code, taps **I'm ready!**, and races through the same five 5-letter word puzzles at the same time. The TV shows the live race and the final podium. The host runs it from a phone or laptop.

No accounts, emails or app installs. Same stack as Family Face-Off.

- **Stack:** Next.js 16 · React 19 · TypeScript · Tailwind 4 · Neon Postgres · Drizzle · Zod · Vitest · Playwright
- **Hosting:** Vercel + Neon
- **Spec:** [`CLAUDE.md`](./CLAUDE.md)

## How a race works

Most of the time it's **just phones**: the host plays on their own phone and runs the game from it. With a bigger group you can add a **TV**.

| Screen | URL | Who |
|---|---|---|
| Landing | `/` | Anyone: type a code |
| Host dashboard | `/host` | Sign in, create races (Races tab), past races (History tab) |
| Host console | `/host/ABC123` | TV games: QR, players, Start, Pause, Start now, End |
| TV display | `/display/ABC123?key=…` | The TV (open it from the host console) |
| Watch demo players | `/host/ABC123/bots` | See each demo bot's phone, live |
| Join / Play | `/join/ABC123`, `/play/ABC123` | Players' phones (the QR code goes here) |

1. On `/host`, sign in (it remembers this phone for 30 days) and **Create a New Race** (defaults: Just phones, Fewest tries, Same words, BLANK key off): title, the missed-hurdle penalty (only shown for time-based scoring), **Just phones** or **With a TV**, how the **winner is decided** (fastest time, fewest tries, or tries + time with seconds per try), the **words** (same for everyone, different for each player, or typed by you), and whether the **BLANK key** is on.
2. **Just phones:** you go straight into your race's lobby on your phone (the first time, it asks your name once). The lobby has **📤 Share**, **✉️ Email it** and **📋 Copy link** for sending the race to others, and **Open the host screen** to come back to the host controls. The Races tab lists **Your open races**. Your lobby shows the QR code and code for the others, and a **Start the race** button. **With a TV:** use the host console and press **Open TV display**.
3. Everyone scans, picks a name and a racer, and taps **I'm ready!** Then start the race: everyone sees 5-4-3-2-1.
4. Each hurdle is a 5-letter word with 6 rows (green = right spot, yellow = wrong spot, gray = not in the word). **BLANK** skips a square, or tap a square, to place letters where you want; you can only submit a full real word. No clocks are shown while you play.
5. **Everyone starts each hurdle together.** When everyone has solved or missed it, each phone shows your **place on that hurdle, tries and time**, and the **Who's Winning?** standings. Everyone taps **Ready**; the next hurdle starts 3 seconds after the last person does (or when the host taps **Start now**). Its first row is the word you just solved; the final hurdle starts with all four words and 2 tries left.
6. Miss a hurdle (or tap **🏳️ Give up** at the top of the board) and you see the word, get the penalty, and carry on.
7. The host can **Pause** (boards lock, the clock stops). To continue, the host taps **Continue** and everyone taps **Ready to continue**. Paused time never counts. **End hurdle** moves everyone on if someone is stuck.
8. **Closing a race:** **✕ Close** on any race in *Your open races* (or *Close this race* in the lobby). In the lobby, everyone who joined sees it was closed; mid-race it ends with the results so far. It stays in History until you delete it.
9. At the end: **You Won!** / **… wins!**, podium cards and the table with every hurdle's word and time. **Start a rematch** makes a new race with new words; others get a one-tap **Join the rematch**.

### Matchups: the same people, again and again

Each phone remembers its player, so joining is one tap. When the same people **finish** a race together, it becomes a **matchup** (e.g. "John vs Sarah") and every finished race after that adds to its stats. Races ended early by the host don't count.

- **Rematch:** at the end of a race, *anyone* can tap **🔁 Rematch!**: same settings, new words. Whoever starts it runs it from their phone; the others get **Join the rematch**.
- **Come back later:** the home page shows **Your matchups** with **▶ Continue** (a new race with the same people and settings) and **📊 Stats**. The other person opens the matchup link (or their home page) and taps **Join the next race**.
- **Stats** (`/m/CODE`): head-to-head score, current and longest winning streaks, recent form, the last 7 days day by day, records (fastest hurdle, fastest clean race, fewest tries), side-by-side averages, wins by scoring mode, and recent races. Words already played in a matchup aren't reused.
- Matchup stats are kept permanently; races themselves are still cleared after 7 days.

**Testing alone:** in the lobby press **+ Add 3 demo players** (on in development; set `ENABLE_DEMO_TOOLS=true` in production). With a TV game, **👀 Watch demo players** shows each bot's phone live.

## Setting it up on Neon + Vercel

Each step happens in your own accounts. You never need to share a password or connection string with anyone.

### 1. Neon database
1. At [console.neon.tech](https://console.neon.tech), create a project (pick a region near your Vercel region, e.g. AWS US East for `iad1`).
2. Open **SQL Editor**, paste all of [`neon-setup.sql`](./neon-setup.sql) and click **Run**. The result says `ready`. It's safe to run again: **re-run it whenever the app is updated** (it only adds what's new).
3. Click **Connect**, turn **Connection pooling** on and copy the string (it contains `-pooler`). That's `DATABASE_URL`.

### 2. GitHub
Create an empty repository (e.g. `WordRumble`) and push this project to it.

### 3. Vercel
1. At [vercel.com/new](https://vercel.com/new), import the repository (keep the default Next.js settings).
2. Add environment variables:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Neon pooled URL |
   | `HOST_PASSWORD` | your host password (8+ characters) |
   | `SESSION_SECRET` | 32+ random characters (`openssl rand -hex 32`) |
   | `NEXT_PUBLIC_APP_URL` | your production URL, e.g. `https://wordrumble.vercel.app` (no trailing slash) |
   | `ENABLE_DEMO_TOOLS` | optional, `true` |
   | `RESEND_API_KEY`, `HOST_EMAIL` | optional: email yourself each new race's code and links (free account at resend.com; without your own domain it only delivers to the address you signed up with) |
   | `EMAIL_FROM` | optional sender, e.g. `Word Rumble <games@yourdomain.com>` (needs a verified domain in Resend) |

3. Deploy. If the final address differs from `NEXT_PUBLIC_APP_URL`, fix it and redeploy (it's used in the QR code).
4. Open `https://<your-domain>/api/health`. It should say `{"ok":true,"database":true}`, or name the setting that's wrong.

Races are kept 7 days. **Delete expired data** on the host dashboard clears old ones; any race can be deleted right away.

## Local development

Node 20.9+ and Postgres (local or Neon).

```bash
npm install
cp .env.example .env.local   # fill in the values
DATABASE_URL=... npm run db:migrate
npm run dev                  # http://localhost:3000
```

To play on real phones from your computer, set `NEXT_PUBLIC_APP_URL=http://<your-computer's-LAN-IP>:3000`, run `npm run dev -- -H 0.0.0.0`, and keep the phones on the same Wi-Fi.

| Script | What it does |
|---|---|
| `lint` / `typecheck` | ESLint, TypeScript |
| `test` | Unit + integration tests. Needs a separate test database (`TEST_DATABASE_URL`, default `postgres://postgres:postgres@localhost:5432/hurdle_test`); refuses URLs without "test" in them. |
| `test:e2e` | Playwright: host + TV + 2 phones race all 5 hurdles (with a miss and a rematch), plus a demo-bot race |
| `db:generate` / `db:migrate` | New migration after editing `src/db/schema.ts` / apply migrations |
| `setup-sql:build` | Rebuild `neon-setup.sql` from the migrations |
| `words:build` | Rebuild the word lists |

## Words

The secret words (850 common, everyday words) and the allowed guesses (6,415 words) come from SCOWL by Kevin Atkinson, used under its permissive licence (see `src/data/WORDS-LICENSE.txt`). A short blocklist keeps rude or grim words out of the secret list. To change it, edit `scripts/build-words.ts` and run `npm run words:build`.

## Credits
Inspired by the classic five-word "hurdle" format of daily word games. All code, artwork, names and word lists here are original or openly licensed; nothing is copied from any other game.
