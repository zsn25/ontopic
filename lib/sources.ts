import { cached, fetchJson, HttpError } from "./http.ts";
import { bluesky } from "./bluesky.ts";
import { cricketMatches, isCricket, isCricketTalk } from "./cricket.ts";
import { htmlToText, isEnglish, mentions } from "./keywords.ts";
import { isKnown } from "./known.ts";
import { dropCopies } from "./similar.ts";
import { sharedPosts } from "./shared.ts";
import { summaryIsOn } from "./summary.ts";
import { score, seconds, trustedFirst } from "./trust.ts";
import type { FeedItem, FeedResponse, Match, SourceId, SourceStatus } from "./types.ts";

const PER_SOURCE = 20;
const MINUTE = 60 * 1000;

/** An error whose message is safe and useful to show to the user. */
class SourceError extends Error {}

/** For cricket, today's and yesterday's matches tell us what people want to watch. */
async function matchesFor(keyword: string): Promise<Match[]> {
  if (!isCricket(keyword)) return [];
  const today = new Date().toISOString().slice(0, 10);
  return (await cricketMatches(keyword, today).catch(() => [])).filter((m) => m.from <= today);
}

/** Is this about one of the matches? Both teams must be named; "IND vs SA" counts too. */
export function aboutMatch(text: string, matches: Match[]): boolean {
  const names = (team: string) => {
    const whole = team.replace(/ Women$/, "");
    const words = whole.split(" ");
    return [whole, words.length > 1 ? words.map((w) => w[0]).join("") : whole.slice(0, 3).toUpperCase()];
  };
  return matches.some((m) => m.sides.every((s) => names(s.name).some((n) => new RegExp(`(?<![a-z])${n}(?![a-z])`, n.length <= 3 ? "" : "i").test(text.replace(/(?<=[A-Z]{2})vs?(?=[A-Z])/g, " v ")))));
}

const mostlyLatin = (text: string) => (text.match(/\p{Script=Latin}/gu)?.length ?? 0) >= (text.match(/\p{L}/gu)?.length ?? 0) * 0.7;
/** Streams named "LIVE: IND vs SA match score" are usually a scoreboard and someone talking. */
const isScoreStream = (title: string) => /\blive\b/i.test(title) && /\b(match|score|vs?)\b/i.test(title);

async function youtube(keyword: string): Promise<FeedItem[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new SourceError("YouTube isn't connected yet: it needs a free API key.");
  type Result = {
    items: {
      id: { videoId: string };
      snippet: { title: string; description: string; channelTitle: string; channelId: string; publishedAt: string; thumbnails: { high?: { url: string } } };
    }[];
  };
  const matches = await matchesFor(keyword);
  const lastWeek = new Date(Date.now() - 7 * 24 * 60 * MINUTE).toISOString().slice(0, 13) + ":00:00Z";
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    order: "relevance", // date order brings mostly spam; we rank them ourselves
    maxResults: "50", // one search costs the same for 5 or 50, so take many and keep the best
    safeSearch: "moderate",
    publishedAfter: lastWeek,
    q: keyword,
  });
  if (isEnglish(keyword)) params.set("relevanceLanguage", "en");
  try {
    // The key goes in a header, so it never appears in a URL or a log.
    const ask = <T>(path: string) => fetchJson<T>(`https://www.googleapis.com/youtube/v3/${path}`, { headers: { "X-Goog-Api-Key": key } });
    // For cricket, a second search asks for the most watched highlights of the last 2 days, because
    // YouTube's "relevance" misses many of them. If it fails, the first search is enough.
    const games = new URLSearchParams(params);
    games.set("q", `${keyword} highlights`);
    games.set("order", "viewCount");
    games.set("publishedAfter", new Date(Date.now() - 48 * 60 * MINUTE).toISOString().slice(0, 13) + ":00:00Z");
    const results = await Promise.all([ask<Result>(`search?${params}`), isCricket(keyword) ? ask<Result>(`search?${games}`).catch(() => ({ items: [] })) : { items: [] }]);
    const data = [...new Map(results.flatMap((r) => r.items).map((i) => [i.id.videoId, i])).values()];
    if (!data.length) return [];
    const groups = <T>(all: T[]) => (all.length > 50 ? [all.slice(0, 50), all.slice(50)] : [all]); // YouTube answers for 50 at a time
    // Two cheap extra questions (1 unit each, a search is 100): how big is the channel, and how many people watched?
    type Video = { id: string; statistics: { viewCount?: string }; contentDetails: { duration: string } };
    type Channel = { id: string; statistics: { subscriberCount?: string } };
    const [videos, channels] = await Promise.all([
      Promise.all(groups(data.map((i) => i.id.videoId)).map((ids) => ask<{ items: Video[] }>(`videos?part=statistics,contentDetails&maxResults=50&id=${ids.join(",")}`))),
      Promise.all(groups([...new Set(data.map((i) => i.snippet.channelId))]).map((ids) => ask<{ items: Channel[] }>(`channels?part=statistics&maxResults=50&id=${ids.join(",")}`))),
    ]);
    const facts = new Map(videos.flatMap((v) => v.items).map((v) => [v.id, { views: Number(v.statistics.viewCount ?? 0), length: seconds(v.contentDetails.duration) }]));
    const subscribers = new Map(channels.flatMap((c) => c.items).map((c) => [c.id, Number(c.statistics.subscriberCount ?? 0)]));
    const good = trustedFirst(
      // Under a minute is mostly clips copied for views; 0 is a stream that is still running, often only a fake scoreboard.
      data.filter(({ id, snippet: { title } }) => (facts.get(id.videoId)?.length ?? 0) >= 60 && !isScoreStream(title) && (!isEnglish(keyword) || mostlyLatin(title))),
      (i) => (subscribers.get(i.snippet.channelId) ?? 0) >= 500_000,
      (i) => (subscribers.get(i.snippet.channelId) ?? 0) >= 50_000 && facts.get(i.id.videoId)!.views >= 5_000,
    );
    const items = good.map(({ id, snippet: s }): FeedItem => ({
      id: `youtube:${id.videoId}`,
      source: "youtube",
      kind: "video",
      title: htmlToText(s.title),
      text: htmlToText(s.description),
      creator: htmlToText(s.channelTitle),
      creatorUrl: `https://www.youtube.com/channel/${s.channelId}`,
      url: `https://www.youtube.com/watch?v=${id.videoId}`,
      publishedAt: s.publishedAt,
      followers: subscribers.get(s.channelId),
      score: score({ followers: subscribers.get(s.channelId) ?? 0, reactions: facts.get(id.videoId)!.views, publishedAt: s.publishedAt }) + (aboutMatch(s.title, matches) ? 2 : 0),
      image: s.thumbnails.high ? { url: s.thumbnails.high.url, alt: "", width: 16, height: 9, count: 1 } : null,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id.videoId}`,
    }));
    // YouTube matches loosely, so prefer videos with the keyword in the title.
    const onTopic = items.filter((i) => mentions(i.title, keyword) || aboutMatch(i.title, matches));
    return onTopic.length >= 5 ? onTopic : items;
  } catch (error) {
    if (error instanceof HttpError && [403, 429].includes(error.status)) {
      throw new SourceError("YouTube refused the request: today's free limit may be used up.");
    }
    if (error instanceof HttpError && error.status === 400) throw new SourceError("YouTube didn't accept the API key.");
    throw error;
  }
}

async function mastodon(keyword: string): Promise<FeedItem[]> {
  type Post = {
    id: string; url: string; created_at: string; content: string; sensitive: boolean; spoiler_text: string; language: string | null;
    account: { display_name: string; acct: string; url: string; avatar_static?: string; followers_count: number };
    favourites_count: number; reblogs_count: number;
    card: { title: string } | null;
    media_attachments: { type: string; preview_url: string | null; description: string | null; meta?: { small?: { width: number; height: number } } }[];
  };
  // Mastodon's open search is by hashtag, so "machine learning" becomes #machinelearning.
  const tag = keyword.replace(/[^\p{L}\p{M}\p{N}_]/gu, "");
  if (!tag) return [];
  const posts = await fetchJson<Post[]>(`https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=40`);
  const englishOnly = isEnglish(keyword);
  const readable = (p: Post) => !englishOnly || !p.language || p.language.startsWith("en");
  const shown = posts.filter((p) => !p.sensitive && !p.spoiler_text && readable(p) && p.account.followers_count >= 1_000);
  return shown.map((p): FeedItem => {
    const pictures = p.media_attachments.filter((m) => m.preview_url);
    const first = pictures[0];
    const size = first?.meta?.small;
    return {
      id: `mastodon:${p.id}`,
      source: "mastodon",
      kind: !first ? "text" : first.type === "image" ? "image" : "video",
      title: "",
      text: htmlToText(p.content),
      linkTitle: p.card?.title || undefined,
      // ":name:" is a custom picture that only shows on Mastodon.
      creator: p.account.display_name.replace(/:\w+:/g, "").trim() || p.account.acct,
      creatorUrl: p.account.url,
      avatar: p.account.avatar_static,
      url: p.url,
      publishedAt: p.created_at,
      followers: p.account.followers_count,
      score: score({ followers: p.account.followers_count, reactions: p.favourites_count + p.reblogs_count, publishedAt: p.created_at }),
      image: first ? { url: first.preview_url!, alt: first.description ?? "", width: size?.width ?? 4, height: size?.height ?? 3, count: pictures.length } : null,
      embedUrl: null,
    };
  });
}

// Facebook doesn't tell us when a post was made, so use the time it was shared.
const timeOf = (i: FeedItem) => i.publishedAt ?? i.sharedBy?.at ?? "";
const byBest = (a: FeedItem, b: FeedItem) => (b.score ?? 0) - (a.score ?? 0) || timeOf(b).localeCompare(timeOf(a));

/** Remove repeats, stop one account filling the feed, keep the first few. */
function limit(items: FeedItem[], perCreator = 2): FeedItem[] {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  return items.filter((item) => {
    const count = counts.get(item.creator) ?? 0;
    if (seen.has(item.id) || (item.creator && count >= perCreator)) return false; // unnamed creators may be different people
    seen.add(item.id);
    counts.set(item.creator, count + 1);
    return true;
  }).slice(0, PER_SOURCE);
}

/** The best few posts for one topic. */
export const tidy = (items: FeedItem[]) => limit([...items].sort(byBest));

/** Take one post from each topic in turn, so a busy topic can't push out a quiet one. */
export function share(lists: FeedItem[][]): FeedItem[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  return limit(Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list[i] ?? [])).flat());
}

// To add a platform, write one function above and add one line here.
const SOURCES: { id: SourceId; name: string; ttl: number; load: (keyword: string) => Promise<FeedItem[]> }[] = [
  { id: "youtube", name: "YouTube", ttl: 30 * MINUTE, load: youtube }, // longest, because its free limit is smallest
  { id: "bluesky", name: "Bluesky", ttl: 3 * MINUTE, load: bluesky },
  { id: "mastodon", name: "Mastodon", ttl: 2 * MINUTE, load: mastodon },
  { id: "instagram", name: "Instagram", ttl: 15 * MINUTE, load: (k) => sharedPosts("instagram", k) },
  { id: "x", name: "X", ttl: 15 * MINUTE, load: (k) => sharedPosts("x", k) },
  { id: "facebook", name: "Facebook", ttl: 15 * MINUTE, load: (k) => sharedPosts("facebook", k) },
];

/** For cricket, posts about today's matches come first, and posts that only share the word are dropped. */
async function onCricket(id: SourceId, keyword: string, items: FeedItem[]): Promise<FeedItem[]> {
  if (id === "youtube" || !isCricket(keyword)) return items; // YouTube has already done this
  const matches = await matchesFor(keyword);
  const words = (i: FeedItem) => `${i.title} ${i.text} ${i.linkTitle ?? ""}`;
  return items.flatMap((i) => (aboutMatch(words(i), matches) ? { ...i, score: (i.score ?? 0) + 2 } : isCricketTalk(words(i)) || (isKnown(i.creator) && /\bcricket/i.test(words(i))) ? i : []));
}

/** One platform, all topics. Each topic is searched and saved separately, so adding a topic reuses the others. */
async function loadSource({ id, name, ttl, load }: (typeof SOURCES)[number], keywords: string[]): Promise<{ items: FeedItem[]; status: SourceStatus }> {
  const results = await Promise.allSettled(
    keywords.map((keyword) =>
      cached(`feed:${id}:${keyword.toLowerCase()}`, ttl, async () => tidy(await onCricket(id, keyword, await load(keyword))).map((item) => ({ ...item, topic: keyword }))),
    ),
  );
  const loaded = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const failed = results.find((r) => r.status === "rejected");
  const items = share(loaded.map((r) => r.value));

  // One broken platform or topic must never break the whole feed.
  let message: string | null = null;
  if (failed) {
    message = failed.reason instanceof SourceError ? failed.reason.message : `${name} isn't answering right now.`;
    if (loaded.length) message += " Some topics are missing.";
  } else if (loaded.some((r) => r.stale)) {
    message = `${name} isn't answering, so some of these are saved posts.`;
  }
  return { items, status: { source: id, ok: loaded.length > 0, count: items.length, message } };
}

export async function buildFeed(keywords: string[]): Promise<FeedResponse> {
  const results = await Promise.all(SOURCES.map((source) => loadSource(source, keywords)));
  return { keywords, items: dropCopies(results.flatMap((r) => r.items).sort(byBest)), sources: results.map((r) => r.status), summary: summaryIsOn() };
}
