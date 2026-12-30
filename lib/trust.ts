// Decides which posts deserve a place. Thousands of posts a day use a word like "cricket",
// so we keep the ones from established accounts that people really watched or liked.

export type Signals = { followers: number; reactions: number; publishedAt: string | null };

const DAY = 24 * 60 * 60 * 1000;

/**
 * Followers count most, then views or likes, and a post loses points as it gets older.
 * log10 means 10 million followers beat 1 million by one point, not by nine million.
 */
export function score({ followers, reactions, publishedAt }: Signals, now = Date.now()): number {
  const days = publishedAt ? Math.max(0, now - Date.parse(publishedAt)) / DAY : 7;
  return Math.log10(followers + 1) + 0.6 * Math.log10(reactions + 1) - 0.3 * days;
}

/** Keep trusted posts. If a small topic has very few, fall back to the best of the rest rather than an empty feed. */
export function trustedFirst<T>(items: T[], isTrusted: (item: T) => boolean, isAcceptable: (item: T) => boolean, enough = 5): T[] {
  const trusted = items.filter(isTrusted);
  return trusted.length >= enough ? trusted : [...trusted, ...items.filter((i) => !isTrusted(i) && isAcceptable(i))];
}

/** "PT1H2M3S" -> 3723. YouTube gives "P0D" while a stream is still running. */
export function seconds(duration: string): number {
  const m = duration.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0;
}

/** 10600000 -> "10.6M" */
export const shortNumber = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
