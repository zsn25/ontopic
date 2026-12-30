import { createHash } from "node:crypto";
import { getCache } from "@vercel/functions";

// YouTube allows 100 searches a day for the whole app. Without a limit, one visitor could use them all.

export const SEARCHES_PER_VISITOR = 15; // new topics a day; the first page's topics and repeated ones don't count
export const SEARCH_KEPT = 6 * 3600; // seconds a search is reused, so asking again in that time is free

// Vercel shares this small store between its servers in a region. On your own computer it is only memory.
const store = () => getCache({ namespace: "ontopic-youtube" });
const seen = new Map<string, number>(); // also counted here, because several topics can be asked at the same moment

/** YouTube starts a new day at midnight in California, so the limit does too. */
export const youtubeDay = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

/** Who is asking, as a code that can't be turned back into the address without guessing. Nothing else is kept about them. */
export function visitorOf(headers: Headers): string {
  const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const home = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip; // one home has many IPv6 addresses
  return createHash("sha256").update(`${youtubeDay()}:${home}`).digest("hex").slice(0, 24);
}

/** May this visitor start a new YouTube search? Counts it if so. */
export async function maySearch(visitor: string, topic: string): Promise<boolean> {
  const cache = store();
  const asked = `topic:${topic.toLowerCase()}`;
  const person = `visitor:${visitor}`; // the visitor's code already contains the day
  const [saved, before] = await Promise.all([cache.get(asked), cache.get(person)]).catch(() => [null, null]);
  if (saved) return true;
  const count = Math.max(Number(before ?? 0), seen.get(person) ?? 0);
  if (count >= SEARCHES_PER_VISITOR) return false;
  if (seen.size > 5000) seen.clear();
  seen.set(person, count + 1);
  await Promise.all([cache.set(person, count + 1, { ttl: 24 * 3600 }), cache.set(asked, true, { ttl: SEARCH_KEPT })]).catch(() => {});
  return true;
}
