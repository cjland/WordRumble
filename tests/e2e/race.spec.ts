import { expect, test, type Browser, type Page } from "@playwright/test";

const WORDS = ["crane", "light", "proud", "storm", "beach"];
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

async function phone(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  return ctx.newPage();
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
  await host.goto("/host");
  await host.getByLabel("Host password").fill(process.env.HOST_PASSWORD ?? "local-host-password");
  await host.getByRole("button", { name: "Sign in" }).click();
  await host.getByLabel("Title (shown on the TV)").fill("Thanksgiving Rumble");
  await host.getByLabel("I'll type the 5 words").check();
  for (let i = 0; i < 5; i++) await host.getByLabel(`Word ${i + 1}`, { exact: true }).fill(WORDS[i]);
  await host.getByRole("button", { name: "Create race" }).click();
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
  await typeWord(bob, "crane");
  await expect(ann.getByText("Hurdle cleared! 🎉")).toBeVisible();
  await shot(ann, "phone-cleared");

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
  await expect(bob.getByText("LIGHT", { exact: true })).toBeVisible();
  await shot(bob, "phone-missed");

  // Hurdles 3-4 for both.
  for (const idx of [2, 3]) {
    for (const p of [ann, bob]) {
      await waitForHurdle(p, idx);
      await typeWord(p, WORDS[idx]);
    }
  }
  await shot(tv, "tv-race");
  await shot(host, "host-race");

  // Final hurdle has the four earlier words filled in.
  await waitForHurdle(ann, 4);
  await expect(ann.getByText("2 tries left")).toBeVisible();
  await shot(ann, "phone-final");
  await typeWord(ann, "beach");
  await expect(ann.getByText("Finished! 🏁")).toBeVisible();
  await expect(ann.getByText("Waiting for 1 more racer…")).toBeVisible();
  await shot(ann, "phone-finished-waiting");

  await waitForHurdle(bob, 4);
  await typeWord(bob, "beach");

  // Everyone done: results everywhere, words revealed, Ann first (Bob had a penalty).
  await expect(tv.getByText("🏁 Final results")).toBeVisible();
  await expect(ann.getByText("You won! 🏆")).toBeVisible();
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
  test.setTimeout(240_000);
  const host = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await host.goto("/host");
  await host.getByLabel("Host password").fill(process.env.HOST_PASSWORD ?? "local-host-password");
  await host.getByRole("button", { name: "Sign in" }).click();
  await host.getByRole("button", { name: "Create race" }).click();
  await host.getByRole("button", { name: /Add 3 demo players/ }).click();
  await expect(host.getByText("3 of 3 ready")).toBeVisible();
  await host.getByRole("button", { name: /Start the race/ }).click();
  await expect(host.getByRole("table", { name: "Race standings" })).toBeVisible();
  await expect(host.getByText("Final results")).toBeVisible({ timeout: 220_000 });
  await expect(host.locator("tbody tr")).toHaveCount(3);
});

test("host can watch each demo player's phone, but not real players", async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await ctx.newPage();
  await host.goto("/host");
  await host.getByLabel("Host password").fill(process.env.HOST_PASSWORD ?? "local-host-password");
  await host.getByRole("button", { name: "Sign in" }).click();
  await host.getByRole("button", { name: "Create race" }).click();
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
