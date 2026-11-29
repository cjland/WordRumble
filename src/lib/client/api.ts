"use client";

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiClientError(0, "NETWORK", "Can't reach the game right now. Checking again…");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null)?.error;
    throw new ApiClientError(res.status, e?.code ?? "HTTP_" + res.status, e?.message ?? "Something went wrong.", e?.details);
  }
  return data as T;
}

/**
 * The link the QR code and share buttons use. It's the address this page is open on, so it always
 * works for anyone who can open this site (a stale or preview NEXT_PUBLIC_APP_URL can't break it).
 * NEXT_PUBLIC_APP_URL is only used when this page is on localhost (testing on a LAN address).
 */
export function joinUrlFor(code: string): string {
  return `${siteBase()}/join/${code}`;
}

export function siteBase(): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  const configured = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return (local && configured ? configured : origin || configured).replace(/\/$/, "");
}

export function prettyUrl(url: string): string {
  return url.replace(/^https?:\/\//, "");
}
