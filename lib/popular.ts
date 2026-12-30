import type { FeedItem } from "./types.ts";

// Hashtags that say nothing about the subject.
const EMPTY = new Set(["news", "goodnews", "breaking", "breakingnews", "video", "videos", "shorts", "short", "viral", "trending", "fyp", "foryou", "foryoupage", "reels", "reel", "explore", "youtube", "instagram", "tiktok", "facebook", "twitter", "bluesky", "mastodon", "photography", "photo", "love", "today", "live", "update", "updates", "subscribe", "bot", "press", "world"]);
const joined = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

export type Popular = { word: string; posts: number };

/** Hashtags and names (like "New Zealand") that several different people in this feed use. */
export function popularWords(items: FeedItem[], topics: string[], max = 6): Popular[] {
  const found = new Map<string, { word: string; people: Set<string>; posts: number }>();
  const skip = topics.map(joined);
  for (const item of items) {
    const text = `${item.title}. ${item.text}. ${item.linkTitle ?? ""}`.replace(/https?:\S+/g, " ");
    const tags = [...text.matchAll(/#([\p{L}\p{M}\p{N}_]{3,30})/gu)].map((m) => m[1].replace(/_/g, " ").replace(/(\p{Ll})(\p{Lu}\p{Ll})/gu, "$1 $2"));
    // Every pair of capitalised words, so "Will New Zealand win" still gives "New Zealand".
    const names = [...text.matchAll(/(?<![\p{L}#@])(?=(\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+)(?!\p{L}))/gu)].map((m) => m[1]);
    const seen = new Set<string>();
    for (const word of [...names, ...tags]) {
      const key = joined(word);
      if (seen.has(key) || EMPTY.has(key) || /^\d+$/.test(key) || skip.some((t) => key === t || key === `${t}s`)) continue;
      seen.add(key);
      const entry = found.get(key) ?? { word, people: new Set<string>(), posts: 0 };
      entry.people.add(item.creator || item.id);
      entry.posts++;
      found.set(key, entry);
    }
  }
  return [...found.values()]
    .filter((e) => e.people.size >= 2) // one person repeating a word doesn't make it popular
    .sort((a, b) => b.people.size - a.people.size || b.posts - a.posts)
    .slice(0, max)
    .map(({ word, posts }) => ({ word, posts }));
}
