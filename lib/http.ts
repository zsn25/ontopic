// Shared helpers for calling outside services.

const APP_NAME = "ontopic-prototype/0.1";

/** Fetch JSON, but give up after `timeoutMs` so one slow service can't hang the page. */
export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  const host = new URL(url).hostname;
  try {
    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": APP_NAME, ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
      ...(init.next ? {} : { cache: "no-store" as const }), // we do our own caching below, unless asked to keep it for longer
    });
    if (!res.ok) throw new HttpError(res.status, host);
    return (await res.json()) as T;
  } catch (error) {
    // Users see a simple message; the real reason goes to the server log (host only, never keys).
    const { message, cause } = error as Error & { cause?: { code?: string } };
    console.warn(`[${host}] ${message} ${cause?.code ?? ""}`);
    throw error;
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, host: string) {
    super(`${host} answered with status ${status}`);
    this.status = status;
  }
}

type Entry = { value: unknown; savedAt: number };
const store = new Map<string, Entry>();
const running = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 300;

/**
 * Remember results for `ttlMs`, to stay inside free limits.
 * - Two people asking the same thing at once share one request.
 * - If a refresh fails, the older saved result is used (stale = true).
 * It lives in memory, so it is lost on restart and not shared between servers.
 */
export async function cached<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<{ value: T; stale: boolean }> {
  const saved = store.get(key);
  if (saved && Date.now() - saved.savedAt < ttlMs) return { value: saved.value as T, stale: false };

  let request = running.get(key) as Promise<T> | undefined;
  if (!request) {
    request = load().finally(() => running.delete(key));
    running.set(key, request);
  }
  try {
    const value = await request;
    store.delete(key);
    store.set(key, { value, savedAt: Date.now() });
    if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value!);
    return { value, stale: false };
  } catch (error) {
    if (saved) return { value: saved.value as T, stale: true };
    throw error;
  }
}
