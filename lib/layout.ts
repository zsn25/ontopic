import { segments } from "./highlight.ts";
import type { FeedItem } from "./types.ts";

/** Titles made mostly of hashtags, or in all capitals, make a poor first impression. */
export function isTidyTitle(title: string): boolean {
  const words = title.split(/\s+/).filter(Boolean);
  const tags = words.filter((w) => w.startsWith("#")).length;
  const letters = title.replace(/[^\p{Lu}\p{Ll}]/gu, "");
  const capitals = title.replace(/[^\p{Lu}]/gu, "").length;
  return words.length >= 3 && tags <= 1 && capitals <= letters.length / 2;
}

/** Start with something to look at. Videos come first, because a photo can turn out to be a screenshot of text. */
export function leadWithPicture(items: FeedItem[]): FeedItem[] {
  const good = items.slice(0, 20).filter((i) => i.image && i.image.width / i.image.height >= 1.2 && isTidyTitle(i.title || i.text));
  const lead = good.find((i) => i.kind === "video") ?? good[0];
  return lead ? [lead, ...items.filter((i) => i !== lead)] : items;
}

const GAP = 3; // white posts between two coloured ones

/** Which short posts are shown on their topic's colour: at most one in four, never close together. */
export function colouredPosts(items: FeedItem[]): Set<string> {
  const chosen = new Set<string>();
  let last = -Infinity;
  items.forEach((item, i) => {
    const words = item.text || item.sharedBy?.text || "";
    const isShort = !item.title && !item.image && !item.linkTitle && words.length > 0 && words.length <= 170;
    if (!isShort || i - last <= GAP) return;
    chosen.add(item.id);
    last = i;
  });
  return chosen;
}

/** Up to seven posts with a good picture and a clear title, for the 3D deck. Official ones and ones that name a topic come first. */
export function topStories(items: FeedItem[], keywords: string[] = []): FeedItem[] {
  const good = items.filter((i) => i.image && i.image.width / i.image.height >= 0.75 && isTidyTitle(i.title || i.text));
  const named = (i: FeedItem) => segments((i.title || i.text).slice(0, 90), keywords.map((keyword) => ({ keyword, color: 0 }))).some((s) => s.color !== null);
  const first = (i: FeedItem) => i.official || named(i);
  const stories = [...good.filter(first), ...good.filter((i) => !first(i))].slice(0, 7);
  // Start with a wide picture, because the front card is wide.
  const wide = stories.findIndex((i) => i.image!.width > i.image!.height);
  if (wide > 0) stories.unshift(...stories.splice(wide, 1));
  return stories;
}

/** A rough height for a post, where 1 is as tall as the card is wide. */
function height(item: FeedItem): number {
  const picture = item.image ? (item.source === "youtube" ? 0.56 : Math.min(item.image.height / item.image.width, item.kind === "video" ? 1 : 1.25)) : 0;
  return 0.45 + picture + Math.min(320, item.title.length * 2 + item.text.length) / 450;
}

/** Puts each post in the shorter column, so both end at about the same place. */
export function twoColumns(items: FeedItem[]): [FeedItem[], FeedItem[]] {
  const columns: [FeedItem[], FeedItem[]] = [[], []];
  const tall = [0, 0];
  for (const item of items) {
    const to = tall[0] <= tall[1] ? 0 : 1;
    columns[to].push(item);
    tall[to] += height(item);
  }
  return columns;
}
