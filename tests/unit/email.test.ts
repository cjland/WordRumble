import { afterEach, describe, expect, it, vi } from "vitest";
import type { Game } from "@/db/schema";

const game = {
  code: "ABC234",
  title: "Sunday <Rumble>",
  settings: { penaltySeconds: 60, customWords: false, scoring: "tries", sameWords: true },
} as unknown as Game;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  delete process.env.RESEND_API_KEY;
  delete process.env.HOST_EMAIL;
});

describe("race email", () => {
  it("does nothing unless RESEND_API_KEY and HOST_EMAIL are set", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { emailRaceToHost } = await import("@/server/email");
    expect(await emailRaceToHost(game, "https://wordrumble.example")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends the code, join link and host link to the host, with the title escaped", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.HOST_EMAIL = "me@example.com";
    const fetchSpy = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const { emailRaceToHost } = await import("@/server/email");
    expect(await emailRaceToHost(game, "https://wordrumble.example")).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    const body = JSON.parse(init.body);
    expect(body.to).toEqual(["me@example.com"]);
    expect(body.subject).toContain("ABC234");
    expect(body.html).toContain("https://wordrumble.example/join/ABC234");
    expect(body.html).toContain("https://wordrumble.example/host/ABC234");
    expect(body.html).toContain("Sunday &lt;Rumble&gt;");
    expect(body.html).toContain("Fewest tries");
  });

  it("never throws when the email service fails", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.HOST_EMAIL = "me@example.com";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    const { emailRaceToHost } = await import("@/server/email");
    expect(await emailRaceToHost(game, "https://x.example")).toBe(false);
  });
});
