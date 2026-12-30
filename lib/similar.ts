import type { FeedItem } from "./types.ts";

const plain = (text: string) => text.toLowerCase().replace(/https?:\S+|www\.\S+|[#@][\p{L}\p{N}_]+/gu, " ").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Remove near-copies: posts that link to the same story, or use mostly the same words. The first one stays. */
export function dropCopies(items: FeedItem[]): FeedItem[] {
  const kept: { link: string; words: Set<string> }[] = [];
  return items.filter((item) => {
    const link = plain(item.linkTitle ?? "").join(" ");
    const words = new Set(plain(`${item.title} ${item.text}`));
    const isCopy = kept.some((other) => {
      if (link.length > 20 && link === other.link) return true;
      if (words.size < 5 || other.words.size < 5) return false; // too short to judge
      const same = [...words].filter((w) => other.words.has(w)).length;
      return same / (words.size + other.words.size - same) >= 0.7;
    });
    if (!isCopy) kept.push({ link, words });
    return !isCopy;
  });
}
