# Word Rumble

A family word race. Everyone scans a QR code, taps **I'm ready!**, and races through the same five 5-letter word puzzles at the same time. The TV shows the live race and the final podium. The host runs it from a phone or laptop.

No accounts, emails or app installs. Same stack as Family Face-Off.

- **Stack:** Next.js 16 · React 19 · TypeScript · Tailwind 4 · Neon Postgres · Drizzle · Zod · Vitest · Playwright
- **Hosting:** Vercel + Neon
- **Spec:** [`CLAUDE.md`](./CLAUDE.md)

## How a race works

| Screen | URL | Who |
|---|---|---|
| Landing | `/` | Anyone: type a code |
| Host dashboard | `/host` | You: sign in, create races, delete old ones |
| Host console | `/host/ABC123` | You: QR, players, Start, End, rematch |
| TV display | `/display/ABC123?key=…` | The TV (open it from the host console) |
| Join | `/join/ABC123` | Players (the QR code goes here) |
| Play | `/play/ABC123` | Players' phones |

1. On `/host`, create a race. Pick the penalty for a missed hurdle (default +60 s) and let it choose 5 random words, or type your own (then sit that race out).
2. Click **Open TV display** and put that tab on the TV.
3. Players scan, enter a name, pick a racer and tap **I'm ready!**
4. Press **Start the race**. Everyone sees 5-4-3-2-1 and starts at the same moment.
5. Each hurdle is a 5-letter word with 6 rows. Green = right spot, yellow = wrong spot, gray = not in the word. The word you just solved fills in row 1 of the next hurdle, and the final hurdle starts with all four words filled in and 2 rows left.
6. **Everyone starts each hurdle together.** When you finish one, you see your result and who's still going. The next hurdle starts (after a 5-second countdown) only when everyone has solved or missed the current one. Waiting time doesn't count.
7. Miss a hurdle and you see the word, get the penalty, and move on with everyone else. If someone is stuck or wanders off, the host can press **End this hurdle**: anyone still on it counts it as missed and everyone moves on.
8. **Winner:** lowest total time (hurdle times + penalties). Fewer tries breaks a tie. The race ends when everyone finishes, or when you press **End race now**.
9. **Start a rematch** gives a new race with new words. Phones get a one-tap **Join the rematch** button and the TV follows on its own.

Phones see where everyone is (pieces on a little track and their place), never anyone's letters. The TV shows each racer's hurdles, tries, a colour-only view of their current grid, and their running time. The words are revealed when the race is over.

**Testing alone:** in the host lobby press **+ Add 3 demo players**. The bots guess every few seconds while the host or TV screen is open. They're on in development; set `ENABLE_DEMO_TOOLS=true` to allow them in production.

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
