import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";

const WORDS = ["crane", "light", "proud", "storm", "beach"];
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

async function phone(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  return ctx.newPage();
}

/** After everyone finishes a hurdle, each phone taps Ready for the next. */
async function readyUp(...pages: Page[]) {
  for (const p of pages) await p.getByRole("button", { name: /^Ready for/ }).click();
}

async function hostSignIn(page: Page) {
  await page.goto("/host");
  await page.getByLabel("Host password").fill(process.env.HOST_PASSWORD ?? "local-host-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Create a New Race" })).toBeVisible();
}

async function waitForHurdle(page: Page, idx: number) {
  const label = idx === 4 ? "Final hurdle" : `Hurdle ${idx + 1}`;
  await expect(page.getByText(label, { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Enter" })).toBeEnabled({ timeout: 20_000 });
}

async function typeWord(page: Page, word: string, onScreen = false) {
  if (onScreen) {
    for (const ch of word) await page.getByRole("button", { name: ch, exact: true }).click();
    await page.getByRole("button", { name: "Enter" }).click();
  } else {
    await page.keyboard.type(word);
    await page.keyboard.press("Enter");
  }
}

test("host, TV and two phones race through all five hurdles", async ({ browser }) => {
  // Host signs in and creates a race with known words.
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const host = await hostCtx.newPage();
  await hostSignIn(host);
  await host.getByLabel("Race title").fill("Thanksgiving Rumble");
  // Fewest tries is the default: the missed-hurdle penalty is hidden until a time mode is picked.
  await expect(host.getByText("Missed hurdle penalty")).toBeHidden();
  await host.getByText("Fastest time").click();
  await expect(host.getByText("Missed hurdle penalty")).toBeVisible();
  await host.getByText("With a TV").click();
  await host.getByText("I'll type the 5 words").click();
  for (let i = 0; i < 5; i++) await host.getByLabel(`Word ${i + 1}`, { exact: true }).fill(WORDS[i]);
  await host.getByRole("button", { name: /Create race/ }).click();
  await expect(host).toHaveURL(/\/host\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop()!;

  // TV display.
  const tvHref = await host.getByRole("link", { name: /Open TV display/ }).getAttribute("href");
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage();
  await tv.goto(tvHref!);
  await expect(tv.getByText("Scan to join")).toBeVisible();

  // Two phones join and get ready.
  const ann = await phone(browser);
  const bob = await phone(browser);
  for (const [p, name, piece] of [
    [ann, "Ann", "Owl"],
    [bob, "Bob", "Turkey"],
  ] as const) {
    await p.goto(`/join/${code}`);
    await p.getByLabel("Your name").fill(name);
    await p.getByRole("button", { name: piece, exact: true }).click();
    await shot(p, `phone-join-${name}`);
    await p.getByRole("button", { name: "Join the race" }).click();
    await expect(p.getByRole("button", { name: "I'm ready!" })).toBeVisible();
  }
  await shot(ann, "phone-lobby");
  await ann.getByRole("button", { name: "I'm ready!" }).click();
  await bob.getByRole("button", { name: "I'm ready!" }).click();
  await expect(host.getByText("2 of 2 ready")).toBeVisible();
  await expect(tv.getByText("(2 ready)")).toBeVisible();
  await shot(tv, "tv-lobby");
  await shot(host, "host-lobby");

  await host.getByRole("button", { name: /Start the race/ }).click();
  await expect(ann.getByText("Get ready…")).toBeVisible();
  await shot(ann, "phone-countdown");

  // Hurdle 1: Ann (on-screen keys) needs two tries; Bob gets it first go.
  await waitForHurdle(ann, 0);
  await waitForHurdle(bob, 0);
  await typeWord(ann, "zzzzz");
  await expect(ann.getByText("Not in word list")).toBeVisible();
  for (let i = 0; i < 5; i++) await ann.keyboard.press("Backspace");
  await typeWord(ann, "slate", true);
  await expect(ann.getByText("5 tries left")).toBeVisible();
  await shot(ann, "phone-board");
  await typeWord(ann, "crane", true);
  await expect(ann.getByText("Hurdle cleared! 🎉")).toBeVisible();
  await expect(ann.getByText("Waiting for Bob…")).toBeVisible();
  await shot(ann, "phone-waiting");
  await typeWord(bob, "crane");
  // Everyone's done: place, tries and time, standings, and a Ready button.
  await expect(ann.getByRole("button", { name: "Ready for hurdle 2!" })).toBeVisible();
  await expect(ann.getByText("Who's Winning?")).toBeVisible();
  await shot(ann, "phone-round-done");
  await shot(tv, "tv-standings");
  await readyUp(ann);
  await expect(ann.getByText("✓ You're ready")).toBeVisible();
  await expect(ann.getByText("Waiting for Bob", { exact: true })).toBeVisible();
  await readyUp(bob);

  // Hurdle 2: CRANE is already row 1. Ann solves; Bob misses (5 typed rows).
  await waitForHurdle(ann, 1);
  await waitForHurdle(bob, 1);
  await expect(ann.getByText("4 tries left").or(ann.getByText("5 tries left"))).toBeVisible();
  await typeWord(ann, "light");
  for (const w of ["mouse", "dumpy", "frock", "bawdy", "plumb"]) {
    await typeWord(bob, w);
    await expect(bob.locator(".tile.flip").first()).toBeVisible();
    await bob.waitForTimeout(250);
  }
  await expect(bob.getByText("Knocked it over!")).toBeVisible();
  await expect(bob.getByText("LIGHT", { exact: true }).first()).toBeVisible();
  await shot(bob, "phone-missed");
  await readyUp(ann, bob);

  // Hurdles 3-4 for both.
  for (const idx of [2, 3]) {
    for (const p of [ann, bob]) {
      await waitForHurdle(p, idx);
      await typeWord(p, WORDS[idx]);
    }
    await readyUp(ann, bob);
  }
  await shot(tv, "tv-race");
  await shot(host, "host-race");

  // Final hurdle has the four earlier words filled in.
  await waitForHurdle(ann, 4);
  await expect(ann.getByText("2 tries left")).toBeVisible();
  await shot(ann, "phone-final");
  await typeWord(ann, "beach");
  await expect(ann.getByRole("heading", { name: "Finished!" })).toBeVisible();
  await expect(ann.getByText("Waiting for Bob…")).toBeVisible();
  await shot(ann, "phone-finished-waiting");

  await waitForHurdle(bob, 4);
  await typeWord(bob, "beach");

  // Everyone done: results everywhere, words revealed, Ann first (Bob had a penalty).
  await expect(tv.getByText("Ann wins!")).toBeVisible();
  await expect(ann.getByText("You Won!")).toBeVisible();
  await expect(tv.getByText("BEACH").first()).toBeVisible();
  const firstRow = tv.locator("tbody tr").first();
  await expect(firstRow).toContainText("Ann");
  await tv.waitForTimeout(1500);
  await shot(tv, "tv-results");
  await shot(ann, "phone-results");
  await shot(host, "host-results");

  // Rematch: host creates it, phones get a one-tap join, TV follows.
  await host.getByRole("button", { name: /Start a rematch/ }).click();
  await expect(host).toHaveURL(new RegExp(`/host/(?!${code})[A-Z0-9]{6}$`));
  await expect(bob.getByRole("button", { name: /Join the rematch/ })).toBeVisible();
  await bob.getByRole("button", { name: /Join the rematch/ }).click();
  await expect(bob.getByRole("button", { name: "I'm ready!" })).toBeVisible();
  await expect(tv.getByText("Scan to join")).toBeVisible();
  await expect(tv.getByText("Bob")).toBeVisible();
});

test("demo bots race on their own", async ({ browser }) => {
  test.setTimeout(480_000);
  const host = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await hostSignIn(host);
  await host.getByText("With a TV").click();
  await host.getByRole("button", { name: /Create race/ }).click();
  await host.getByRole("button", { name: /Add 3 demo players/ }).click();
  await expect(host.getByText("3 of 3 ready")).toBeVisible();
  await host.getByRole("button", { name: /Start the race/ }).click();
  await expect(host.getByRole("table", { name: "Race standings" })).toBeVisible();
  await expect(host.getByText(/wins!/)).toBeVisible({ timeout: 460_000 });
  await expect(host.locator("tbody tr")).toHaveCount(3);
});

test("host can watch each demo player's phone, but not real players", async ({ browser }) => {
  test.setTimeout(480_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await ctx.newPage();
  await hostSignIn(host);
  await host.getByText("With a TV").click();
  await host.getByRole("button", { name: /Create race/ }).click();
  await expect(host).toHaveURL(/\/host\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop()!;

  // A real player joins (not ready, so they won't race).
  const real = await (await browser.newContext()).newPage();
  await real.goto(`/join/${code}`);
  await real.getByLabel("Your name").fill("Real Ruth");
  await real.getByRole("button", { name: "Join the race" }).click();
  await expect(real.getByRole("button", { name: "I'm ready!" })).toBeVisible();

  await host.getByRole("button", { name: /Add 3 demo players/ }).click();
  await expect(host.getByRole("link", { name: /Watch demo players/ })).toBeVisible();
  const watch = await ctx.newPage();
  await watch.goto(`/host/${code}/bots`);
  await expect(watch.locator("iframe")).toHaveCount(3);
  await expect(watch.getByText("Real Ruth")).toHaveCount(0);

  // The bot view of a real player is refused.
  const state = await host.request.get(`/api/games/${code}/state?view=host`);
  const realId = ((await state.json()) as { racers: { id: string; name: string }[] }).racers.find((r) => r.name === "Real Ruth")!.id;
  const peek = await host.request.get(`/api/games/${code}/state?view=bot&playerId=${realId}`);
  expect(peek.status()).toBe(404);

  // Start without the unready real player.
  host.once("dialog", (d) => d.accept());
  await host.getByRole("button", { name: /Start the race/ }).click();

  // Each phone shows its own board and, soon, guessed letters.
  const first = watch.frameLocator("iframe").first();
  await expect(first.getByText("Hurdle 1", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(first.locator(".tile[data-mark]").first()).toBeVisible({ timeout: 40_000 });
  await expect(first.getByRole("button", { name: "Enter" })).toBeDisabled();
  if (process.env.SHOTS_DIR) await watch.screenshot({ path: `${process.env.SHOTS_DIR}/watch-bots.png` });
});

/** Test-only: read a race's secret words straight from the test database. */
async function wordsFor(code: string): Promise<string[]> {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const r = await pool.query<{ words: string[] }>("select words from games where code = $1", [code]);
    return r.rows[0].words;
  } finally {
    await pool.end();
  }
}

test("just phones: host plays on their phone, pauses and continues; BLANK key places letters", async ({ browser }) => {
  // Host's phone: sign in, create a "just phones" race scored by fewest tries, join as a player.
  const hostPhone = await phone(browser);
  await hostSignIn(hostPhone);
  await hostPhone.getByText("Just phones").click();
  await hostPhone.getByText("Fewest tries").click();
  await hostPhone.getByText("Skip a square or tap one to place letters").click(); // BLANK key on
  await hostPhone.getByRole("button", { name: /Create race/ }).click();
  await expect(hostPhone).toHaveURL(/\/join\/[A-Z0-9]{6}$/);
  const code = hostPhone.url().split("/").pop()!;
  const words = await wordsFor(code);
  await hostPhone.getByLabel("Your name").fill("Mom");
  await hostPhone.getByRole("button", { name: "Join the race" }).click();
  await expect(hostPhone.getByText("Scan to join")).toBeVisible();
  await shot(hostPhone, "phone-host-lobby");

  const kid = await phone(browser);
  await kid.goto(`/join/${code}`);
  await kid.getByLabel("Your name").fill("Kid");
  await kid.getByRole("button", { name: "Join the race" }).click();
  await kid.getByRole("button", { name: "I'm ready!" }).click();
  await hostPhone.getByRole("button", { name: "I'm ready!" }).click();
  await hostPhone.getByRole("button", { name: /Start the race \(2 ready\)/ }).click();
  await waitForHurdle(kid, 0);
  await waitForHurdle(hostPhone, 0);

  // No running timers on screen.
  await expect(kid.getByText(/⏱|Σ/)).toHaveCount(0);

  // BLANK key: "c", BLANK, "a" leaves square 2 empty; Enter refuses an unfinished word.
  await kid.getByRole("button", { name: "c", exact: true }).click();
  await kid.getByRole("button", { name: /Blank/ }).click();
  await kid.getByRole("button", { name: "a", exact: true }).click();
  await kid.getByRole("button", { name: "Enter" }).click();
  await expect(kid.getByText("Fill in all 5 letters")).toBeVisible();
  // Tap the empty square and fill it, then finish the word.
  await kid.getByRole("gridcell", { name: "empty" }).first().click();
  await kid.getByRole("button", { name: "r", exact: true }).click();
  await kid.keyboard.press("ArrowRight");
  await kid.keyboard.type("ne");
  await expect(kid.getByRole("row").first()).toContainText("CRANE");
  await shot(kid, "phone-blank-key");

  // Host pauses from their phone; both boards lock.
  await hostPhone.getByRole("button", { name: /Pause/ }).click();
  await expect(kid.getByRole("heading", { name: "Paused" })).toBeVisible();
  await expect(hostPhone.getByRole("heading", { name: "Paused" })).toBeVisible();
  await shot(kid, "phone-paused");
  await hostPhone.getByRole("button", { name: /Continue/ }).click();
  await kid.getByRole("button", { name: "Ready to continue!" }).click();
  await hostPhone.getByRole("button", { name: "Ready to continue!" }).click();
  await waitForHurdle(kid, 0);
  await waitForHurdle(hostPhone, 0);

  // Kid solves first try; Mom needs two (a wrong word first).
  await typeWord(kid, words[0]);
  await typeWord(hostPhone, words[0] === "slate" ? "crane" : "slate");
  await expect(hostPhone.getByText("5 tries left")).toBeVisible();
  await typeWord(hostPhone, words[0]);
  await expect(kid.getByRole("button", { name: "Ready for hurdle 2!" })).toBeVisible();
  // Kid is 1st on this hurdle (fewest tries).
  await expect(kid.getByText("1st").first()).toBeVisible();
  await shot(kid, "phone-round-done-tries");

  // Hurdle 2: the kid gives up.
  await readyUp(kid, hostPhone);
  await waitForHurdle(kid, 1);
  await expect(kid.getByText(/done with this hurdle/)).toBeVisible();
  await shot(kid, "phone-hurdle2-top");
  kid.once("dialog", (d) => d.accept());
  await kid.getByRole("button", { name: /Give up/ }).click();
  await expect(kid.getByText("Knocked it over!")).toBeVisible();
  await expect(kid.getByText(words[1].toUpperCase(), { exact: true }).first()).toBeVisible();
});

test("no page scrolls sideways, and the dashboard doesn't shift between tabs", async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  const host = await ctx.newPage();
  await hostSignIn(host);

  // Races and History tabs keep the same width.
  const panelBox = async () => (await host.locator("main").boundingBox())!;
  const racesBox = await panelBox();
  await host.getByRole("button", { name: /History/ }).click();
  await expect(host.getByRole("heading", { name: "Race history" })).toBeVisible();
  const historyBox = await panelBox();
  expect(Math.abs(historyBox.x - racesBox.x)).toBeLessThan(1);
  expect(Math.abs(historyBox.width - racesBox.width)).toBeLessThan(1);
  await host.getByRole("button", { name: /Races/ }).click();

  // A TV race with demo players, ended right away (nobody finished anything).
  await host.getByText("With a TV").click();
  await host.getByRole("button", { name: /Create race/ }).click();
  await expect(host).toHaveURL(/\/host\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop()!;
  await host.getByRole("button", { name: /Add 3 demo players/ }).click();
  await expect(host.getByText("3 of 3 ready")).toBeVisible();
  await host.getByRole("button", { name: /Start the race/ }).click();
  host.once("dialog", (d) => d.accept());
  await host.getByRole("button", { name: /End race now/ }).click();
  await expect(host.getByText(/wins!/)).toBeVisible();
  await expect(host.getByText("0.0s")).toHaveCount(0);

  const noSideScroll = async (page: Page, label: string) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${label} scrolls sideways by ${over}px`).toBeLessThanOrEqual(0);
    const scrollers = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("*")].filter((el) => el.scrollWidth > el.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)).length,
    );
    expect(scrollers, `${label} has a sideways scrollbar inside`).toBe(0);
  };
  for (const width of [360, 390, 768, 1100, 1920]) {
    await host.setViewportSize({ width, height: 900 });
    await host.waitForTimeout(200);
    await noSideScroll(host, `host results @${width}`);
    await host.goto("/host");
    await noSideScroll(host, `dashboard @${width}`);
    await host.goBack();
    await expect(host.getByText(/wins!/)).toBeVisible();
  }
  const tv = await ctx.newPage();
  await tv.goto(`/display/${code}?key=${encodeURIComponent((await (await host.request.get(`/api/games/${code}/state?view=host`)).json()).host.displayKey)}`);
  await expect(tv.getByText(/wins!/)).toBeVisible();
  await noSideScroll(tv, "TV results");
});

/** Plays a whole race on the given phones, answering from the database; the first phone finishes each hurdle first. */
async function playWholeRace(pages: Page[], code: string) {
  const words = await wordsFor(code);
  for (let idx = 0; idx < 5; idx++) {
    for (const p of pages) {
      await waitForHurdle(p, idx);
      await typeWord(p, words[idx]);
      await p.waitForTimeout(150);
    }
    if (idx < 4) await readyUp(...pages);
  }
}

test("matchups: rematch by either player, stats build up, continue later", async ({ browser }) => {
  test.setTimeout(300_000);
  // John hosts on his phone (just phones) and plays Sarah.
  const john = await phone(browser);
  await hostSignIn(john);
  await john.getByText("Just phones").click();
  await john.getByRole("button", { name: /Create race/ }).click();
  await expect(john).toHaveURL(/\/join\/[A-Z0-9]{6}$/);
  let code = john.url().split("/").pop()!;
  await john.getByLabel("Your name").fill("John");
  await john.getByRole("button", { name: "Join the race" }).click();
  const sarah = await phone(browser);
  await sarah.goto(`/join/${code}`);
  await sarah.getByLabel("Your name").fill("Sarah");
  await sarah.getByRole("button", { name: "Owl", exact: true }).click();
  await sarah.getByRole("button", { name: "Join the race" }).click();
  for (const p of [john, sarah]) await p.getByRole("button", { name: "I'm ready!" }).click();
  await john.getByRole("button", { name: /Start the race/ }).click();
  await playWholeRace([john, sarah], code);
  await expect(john.getByText("You Won!")).toBeVisible();
  // The matchup appears after the first finished race.
  await expect(john.getByText("Matchup after this race")).toBeVisible();
  await expect(sarah.getByText("John leads 1–0")).toBeVisible();

  // Sarah (not the host) starts the rematch and runs it from her phone.
  const first = code;
  await sarah.getByRole("button", { name: "🔁 Rematch!" }).click();
  await expect(sarah).toHaveURL(new RegExp(`/play/(?!${first})[A-Z0-9]{6}$`));
  code = sarah.url().split("/").pop()!;
  await expect(sarah.getByText("Scan to join")).toBeVisible();
  await john.getByRole("button", { name: "Join the rematch →" }).click();
  await expect(john).toHaveURL(new RegExp(`/play/${code}$`));
  await expect(john.getByText("John leads 1–0")).toBeVisible(); // matchup card in the lobby
  for (const p of [sarah, john]) await p.getByRole("button", { name: "I'm ready!" }).click();
  await sarah.getByRole("button", { name: /Start the race \(2 ready\)/ }).click();
  await playWholeRace([sarah, john], code);
  await expect(sarah.getByText("You Won!")).toBeVisible();
  await expect(sarah.getByText("All square at 1–1")).toBeVisible();

  // Stats page.
  await sarah.getByRole("link", { name: /See all matchup stats/ }).click();
  await expect(sarah).toHaveURL(/\/m\/[A-Z0-9]{6}$/);
  const matchupUrl = sarah.url();
  await expect(sarah.getByRole("heading", { name: "John vs Sarah" })).toBeVisible();
  await expect(sarah.getByText("2 races")).toBeVisible();
  await expect(sarah.getByText(/won the last race/)).toBeVisible();
  await expect(sarah.getByText("Today").first()).toBeVisible();
  await shot(sarah, "matchup-page");
  if (SHOTS) await sarah.screenshot({ path: `${SHOTS}/matchup-page-full.png`, fullPage: true });

  // Later: Sarah opens the home page and continues the matchup; John joins from the matchup link.
  await sarah.goto("/");
  await expect(sarah.getByText("Your matchups")).toBeVisible();
  await shot(sarah, "home-matchups");
  await sarah.getByRole("button", { name: /Continue/ }).click();
  await expect(sarah).toHaveURL(new RegExp(`/play/(?!${code})[A-Z0-9]{6}$`));
  const next = sarah.url().split("/").pop()!;
  await expect(sarah.getByRole("button", { name: /Start the race/ })).toBeVisible();
  await john.goto(matchupUrl);
  await john.getByRole("button", { name: "▶ Join the next race" }).click();
  await expect(john).toHaveURL(new RegExp(`/play/${next}$`));
  await expect(john.getByRole("button", { name: "I'm ready!" })).toBeVisible();

  // Someone outside the matchup can't see it.
  const stranger = await phone(browser);
  await stranger.goto(matchupUrl);
  await expect(stranger.getByText(/only for the people in it/)).toBeVisible();
});

test("just phones: create drops a known phone straight into its lobby; share and host-screen links", async ({ browser }) => {
  const me = await phone(browser);
  await hostSignIn(me);
  await me.getByRole("button", { name: /Create race/ }).click();
  // First time on this phone: asked for a name once.
  await expect(me).toHaveURL(/\/join\/[A-Z0-9]{6}$/);
  await me.getByLabel("Your name").fill("Pat");
  await me.getByRole("button", { name: "Join the race" }).click();
  await expect(me.getByText("Scan to join")).toBeVisible();
  // The QR/share link is this site's own address.
  const origin = new URL(me.url()).origin;
  const code = me.url().split("/").pop()!;
  await expect(me.getByText(`${origin.replace(/^https?:\/\//, "")}/join/${code}`)).toBeVisible();
  const mail = await me.getByRole("link", { name: /Email it/ }).getAttribute("href");
  expect(decodeURIComponent(mail!)).toContain(`${origin}/join/${code}`);
  await expect(me.getByRole("link", { name: "Open the host screen" })).toHaveAttribute("href", `/host/${code}`);
  await shot(me, "phone-host-lobby-share");

  // Next race from the dashboard: straight into the lobby, no join form.
  await me.goto("/host");
  await expect(me.getByText("Your open races")).toBeVisible();
  await me.getByRole("button", { name: /Create race/ }).click();
  await expect(me).toHaveURL(new RegExp(`/play/(?!${code})[A-Z0-9]{6}$`));
  await expect(me.getByRole("button", { name: "I'm ready!" })).toBeVisible();
  await expect(me.getByText("Pat")).toBeVisible();
});

test("close an open race from the dashboard; joined phones see it was closed", async ({ browser }) => {
  const host = await phone(browser);
  await hostSignIn(host);
  await host.getByText("With a TV").click();
  await host.getByRole("button", { name: /Create race/ }).click();
  await expect(host).toHaveURL(/\/host\/[A-Z0-9]{6}$/);
  const code = host.url().split("/").pop()!;
  const guest = await phone(browser);
  await guest.goto(`/join/${code}`);
  await guest.getByLabel("Your name").fill("Guest");
  await guest.getByRole("button", { name: "Join the race" }).click();
  await expect(guest.getByRole("button", { name: "I'm ready!" })).toBeVisible();

  await host.goto("/host");
  await expect(host.getByText("Your open races")).toBeVisible();
  host.once("dialog", (d) => d.accept());
  await host.getByRole("button", { name: `Close race ${code}` }).click();
  await expect(host.getByRole("button", { name: `Close race ${code}` })).toHaveCount(0);
  await expect(guest.getByRole("heading", { name: "This race was closed" })).toBeVisible();
  await shot(guest, "phone-closed");
  const late = await phone(browser);
  await late.goto(`/join/${code}`);
  await expect(late.getByText("This race was closed.")).toBeVisible();
});
