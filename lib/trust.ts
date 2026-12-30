import { mentions } from "./keywords.ts";

// Decides which posts deserve a place. Thousands of posts a day use a word like "cricket",
// so we keep the ones from established accounts that people really watched or liked.

export type Signals = {
  followers: number;
  reactions: number; // views or likes
  publishedAt: string | null;
  relevance: number; // see below; the strongest signal
  fade?: number; // points lost per day. Small, because a better post beats a newer one; larger for sport
};

const DAY = 24 * 60 * 60 * 1000;

/**
 * Relevance counts most, then the size of the account and how many people watched or liked the post.
 * log10 means 10 million followers beat 1 million by half a point, not by nine million.
 */
export function score({ followers, reactions, publishedAt, relevance, fade = 0.04 }: Signals, now = Date.now()): number {
  const days = publishedAt ? Math.min(60, Math.max(0, now - Date.parse(publishedAt)) / DAY) : 7; // a classic song isn't punished for its age
  return relevance * 1.5 + 0.5 * Math.log10(followers + 1) + 0.5 * Math.log10(reactions + 1) - fade * days;
}

/** Is this person or channel about the topic? "music" also finds "musician" in a bio, and "robotics" finds "robot". */
export function isAbout(bio: string, keyword: string): boolean {
  const words = keyword.toLowerCase().split(/\s+/).map((w) => (w.length > 6 ? w.replace(/(ics|ing|ies|s|e)$/, "") : w));
  const start = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${w.length > 3 ? "" : "(?![\\p{L}\\p{N}])"}`, "iu");
  // "No AI" in a bio means the opposite.
  if (new RegExp(`(?<![\\p{L}])(no|not|anti|hates?|never|without|fuck)[\\s-]+(gen(erative)?[\\s-]*)?${words[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(bio)) return false;
  return words.every((w) => start(w).test(bio));
}

/** 0 to 4: named in the title or first words, a creator who is about this topic, and a headline or picture to go with it. */
export function relevance({ headline = "", text = "", bio = "", rich = false }: { headline?: string; text?: string; bio?: string; rich?: boolean }, keyword: string): number {
  return (mentions(headline, keyword) ? 1.5 : mentions(text.slice(0, 120), keyword) ? 1 : mentions(text, keyword) ? 0.5 : 0) + (isAbout(bio, keyword) ? 1 : 0) + (rich ? 1 : 0);
}

/**
 * Keep trusted posts. If a small topic has very few, fall back to the best of the rest rather than an empty feed,
 * and if there are still very few, to the `lastly` ones. Each step only runs when the one before wasn't enough.
 */
export function trustedFirst<T>(items: T[], isTrusted: (item: T) => boolean, isAcceptable: (item: T) => boolean, enough = 5, lastly?: (item: T) => boolean): T[] {
  let kept = items.filter(isTrusted);
  for (const rule of [isAcceptable, ...(lastly ? [lastly] : [])]) if (kept.length < enough) kept = [...kept, ...items.filter((i) => !kept.includes(i) && rule(i))];
  return kept;
}

/** "PT1H2M3S" -> 3723. YouTube gives "P0D" while a stream is still running. */
export function seconds(duration: string): number {
  const m = duration.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0;
}

/** 10600000 -> "10.6M" */
export const shortNumber = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
