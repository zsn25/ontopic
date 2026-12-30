import { cached, fetchJson, HttpError } from "./http.ts";
import { maySearch, SEARCH_KEPT, SEARCHES_PER_VISITOR } from "./allowance.ts";
import { bluesky } from "./bluesky.ts";
import { isClean } from "./clean.ts";
import { cricketMatches, isCricket, isCricketTalk } from "./cricket.ts";
import { htmlToText, isEnglish, mentions } from "./keywords.ts";
import { guideFor } from "./guide.ts";
import { lemmy } from "./lemmy.ts";
import { isKnown } from "./known.ts";
import { dropCopies } from "./similar.ts";
import { sharedPosts } from "./shared.ts";
import { summaryIsOn } from "./summary.ts";
import { isAbout, relevance, score, seconds, trustedFirst } from "./trust.ts";
import type { FeedItem, FeedResponse, Match, SourceId, SourceStatus } from "./types.ts";

const PER_SOURCE = 20;
const MINUTE = 60 * 1000;

/** An error whose message is safe and useful to show to the user. */
class SourceError extends Error {}

/** For cricket, today's and yesterday's matches tell us what people want to watch. */
async function matchesFor(keyword: string): Promise<Match[]> {
  if (!isCricket(keyword)) return [];
  const today = new Date().toISOString().slice(0, 10);
  return (await cricketMatches(keyword, today).catch(() => [])).filter((m) => m.from <= today && Date.parse(today) - Date.parse(m.to) <= 2 * 86_400_000);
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
/** Even good channels sometimes advertise their own shop. */
const isShop = (title: string) => /\b(t-?shirts?|merch)\b/i.test(title);
/** Streams named "LIVE: IND vs SA match score" are usually a scoreboard and someone talking. */
const isScoreStream = (title: string) => /\blive\b/i.test(title) && /\b(match|score|vs?)\b/i.test(title);

const MAX_OFFICIAL = 8;

async function youtube(keyword: string, visitor: string): Promise<FeedItem[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new SourceError("YouTube isn't connected yet: it needs a free API key.");
  type Snippet = { title: string; description: string; channelTitle: string; channelId: string; publishedAt: string; categoryId?: string; thumbnails: { high?: { url: string } } };
  type Found = { id: { videoId: string }; snippet: Snippet };
  type Video = { id: string; snippet: Snippet; statistics: { viewCount?: string }; contentDetails: { duration: string } };
  type Channel = { id: string; snippet: { title: string; description: string }; statistics: { subscriberCount?: string } };
  const sport = isCricket(keyword);
  const matches = await matchesFor(keyword);
  const guide = guideFor(keyword);

  // The key goes in a header, so it never appears in a URL or a log.
  // Vercel keeps the answers and shares them between servers, because YouTube allows only 100 searches a day.
  const HOUR = 3600;
  const ask = <T>(path: string, params: Record<string, string>, keepFor = HOUR) =>
    fetchJson<T>(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, { headers: { "X-Goog-Api-Key": key }, next: { revalidate: keepFor } });
  const search = async (days: number) => {
    if (!(await maySearch(visitor, keyword))) throw new SourceError(`You have searched YouTube for ${SEARCHES_PER_VISITOR} new topics today, which is the limit for one visitor. The first page's topics still show videos.`);
    return (await ask<{ items: Found[] }>("search", {
      part: "snippet", type: "video", safeSearch: "moderate", order: "relevance", maxResults: "50", // 50 results cost the same as 5, so take many and keep the best
      ...(guide?.category ? { videoCategoryId: guide.category }
        : { publishedAfter: `${new Date(Date.now() - days * 24 * 60 * MINUTE).toISOString().slice(0, 10)}T00:00:00Z` }), // a whole day, so the same question is reused
      q: keyword.toLowerCase(), ...(isEnglish(keyword) && { relevanceLanguage: "en" }), // "Chess" and "chess" share one saved answer
    }, SEARCH_KEPT)).items;
  };
  // A channel's uploads are a playlist with the same id, starting with UU instead of UC.
  const uploads = async (channel: string, days: number): Promise<Found[]> =>
    (await ask<{ items: { snippet: Snippet & { resourceId: { videoId: string } } }[] }>("playlistItems", { part: "snippet", maxResults: "50", playlistId: channel.replace(/^UC/, "UU") })).items
      .filter((i) => Date.now() - Date.parse(i.snippet.publishedAt) < days * 24 * 60 * MINUTE).map((i) => ({ id: { videoId: i.snippet.resourceId.videoId }, snippet: i.snippet }));
  const chart = async (category: string, region: string): Promise<Found[]> =>
    (await ask<{ items: Video[] }>("videos", { part: "snippet", chart: "mostPopular", videoCategoryId: category, regionCode: region, maxResults: "50" })).items
      .filter((v) => v.snippet.categoryId === category).map((v) => ({ id: { videoId: v.id }, snippet: v.snippet }));
  const groups = <T>(all: T[]) => Array.from({ length: Math.ceil(all.length / 50) }, (_, i) => all.slice(i * 50, i * 50 + 50)); // YouTube answers for 50 at a time

  try {
    // Official videos don't need a search, so they are still here when today's searches are used up.
    const lists = guide?.chart ? ["IN", "US"].map((region) => chart(guide.chart!, region)) : (guide?.channels ?? []).map((channel) => uploads(channel, guide!.days));
    const official = guide?.everything ? await Promise.allSettled(lists) : [];
    // Enough channels answered: keep today's searches for the topics people type themselves.
    const noSearch = official.filter((list) => list.status === "fulfilled" && list.value.length).length >= 4;
    const [[general], others] = await Promise.all([Promise.allSettled([noSearch ? [] : search(sport ? 7 : 30)]), guide?.everything ? official : Promise.allSettled(lists)]);
    const extra = others.flatMap((list) => (list.status === "fulfilled" ? list.value : []));
    if (general.status === "rejected" && !extra.length) throw general.reason;
    const fromGuide = new Set(extra.map((i) => i.id.videoId));
    const data = [...new Map([...extra, ...(general.status === "fulfilled" ? general.value : [])].map((i) => [i.id.videoId, i])).values()];
    if (!data.length) return [];

    // Two cheap extra questions (1 unit each): how many people watched, and how big is the channel and what is it about?
    const [videos, channels] = await Promise.all([
      Promise.all(groups(data.map((i) => i.id.videoId)).map((ids) => ask<{ items: Video[] }>("videos", { part: "statistics,contentDetails", maxResults: "50", id: ids.join(",") }))),
      Promise.all(groups([...new Set(data.map((i) => i.snippet.channelId))]).map((ids) => ask<{ items: Channel[] }>("channels", { part: "snippet,statistics", maxResults: "50", id: ids.join(",") }))),
    ]);
    const facts = new Map(videos.flatMap((v) => v.items).map((v) => [v.id, { views: Number(v.statistics.viewCount ?? 0), length: seconds(v.contentDetails.duration) }]));
    const makers = new Map(channels.flatMap((c) => c.items).map((c) => [c.id, { subscribers: Number(c.statistics.subscriberCount ?? 0), bio: `${c.snippet.title} ${c.snippet.description}` }]));
    const views = (i: Found) => facts.get(i.id.videoId)?.views ?? 0;
    const maker = (i: Found) => makers.get(i.snippet.channelId) ?? { subscribers: 0, bio: "" };

    // Under a minute is mostly clips copied for views; 0 is a stream that is still running, often only a fake scoreboard.
    const watchable = data.filter((i) => (facts.get(i.id.videoId)?.length ?? 0) >= 60 && !isScoreStream(i.snippet.title) && !isShop(i.snippet.title) && (!isEnglish(keyword) || mostlyLatin(i.snippet.title)));
    const isOfficial = (i: Found) => guide?.isOfficial !== undefined && (fromGuide.has(i.id.videoId) || guide.category !== undefined) && maker(i).subscribers >= 500_000
      && guide.isOfficial.test(i.snippet.title) && (!sport || aboutMatch(i.snippet.title, matches));
    const byExpert = (i: Found) => guide?.everything === true && fromGuide.has(i.id.videoId);
    const onTopic = watchable.filter((i) => isOfficial(i) || byExpert(i) || mentions(i.snippet.title, keyword) || aboutMatch(i.snippet.title, matches) || isAbout(sport ? i.snippet.channelTitle : maker(i).bio, keyword)); // sports channels show many sports
    const good = trustedFirst(
      onTopic.length >= 5 ? onTopic : watchable.filter((i) => onTopic.includes(i) || !fromGuide.has(i.id.videoId)), // YouTube matches loosely
      (i) => byExpert(i) || maker(i).subscribers >= 500_000 || (maker(i).subscribers >= 100_000 && isAbout(maker(i).bio, keyword)),
      (i) => maker(i).subscribers >= 50_000 && views(i) >= 5_000,
    );

    const items = good.map((i): FeedItem => {
      const { id, snippet: s } = i;
      const official = isOfficial(i);
      const relevant = relevance({ headline: htmlToText(s.title), text: s.description, bio: maker(i).bio }, keyword) + (aboutMatch(s.title, matches) ? 1.5 : 0) + (official ? 5 : 0);
      return {
        id: `youtube:${id.videoId}`,
        source: "youtube",
        kind: "video",
        title: htmlToText(s.title),
        text: htmlToText(s.description),
        creator: htmlToText(s.channelTitle),
        creatorUrl: `https://www.youtube.com/channel/${s.channelId}`,
        url: `https://www.youtube.com/watch?v=${id.videoId}`,
        publishedAt: s.publishedAt,
        followers: maker(i).subscribers,
        official: official || undefined,
        score: score({ followers: maker(i).subscribers, reactions: views(i), publishedAt: s.publishedAt, relevance: relevant, fade: sport ? 0.3 : undefined }),
        image: s.thumbnails.high ? { url: s.thumbnails.high.url, alt: "", width: 16, height: 9, count: 1 } : null,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id.videoId}`,
      };
    });
    // Keep the best official videos, and leave room for other good videos on the topic.
    const officials = tidy(items.filter((i) => i.official)).slice(0, MAX_OFFICIAL);
    if (!items.length && general.status === "rejected") throw general.reason; // say why it is empty
    return [...officials, ...items.filter((i) => !i.official)];
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) throw new SourceError("YouTube's free searches for today are used up. They start again tomorrow.");
    if (error instanceof HttpError && error.status === 403) {
      throw new SourceError("YouTube refused the request. Try again later.");
    }
    if (error instanceof HttpError && error.status === 400) throw new SourceError("YouTube didn't accept the API key.");
    throw error;
  }
}

async function mastodon(keyword: string): Promise<FeedItem[]> {
  type Post = {
    id: string; url: string; created_at: string; content: string; sensitive: boolean; spoiler_text: string; language: string | null;
    account: { display_name: string; acct: string; url: string; avatar_static?: string; followers_count: number; note: string };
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
  const shown = posts.filter((p) => !p.sensitive && !p.spoiler_text && readable(p) && p.account.followers_count >= 300);
  const bio = (p: Post) => `${p.account.display_name} ${htmlToText(p.account.note)}`;
  // People who write about this topic, or a post that links to a story about it.
  const chosen = trustedFirst(shown, (p) => p.account.followers_count >= 1_000 && (isAbout(bio(p), keyword) || mentions(p.card?.title ?? "", keyword)), (p) => p.account.followers_count >= 5_000, 3, (p) => p.account.followers_count >= 1_000 || isAbout(bio(p), keyword));
  return chosen.map((p): FeedItem => {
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
      score: score({
        followers: p.account.followers_count, reactions: p.favourites_count + p.reblogs_count, publishedAt: p.created_at, fade: isCricket(keyword) ? 0.3 : undefined,
        relevance: relevance({ headline: p.card?.title, text: htmlToText(p.content), bio: bio(p), rich: first !== undefined || p.card !== null }, keyword),
      }),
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
const SOURCES: { id: SourceId; name: string; ttl: number; load: (keyword: string, visitor: string) => Promise<FeedItem[]> }[] = [
  { id: "youtube", name: "YouTube", ttl: 60 * MINUTE, load: youtube }, // longest, because its free limit is smallest
  { id: "bluesky", name: "Bluesky", ttl: 3 * MINUTE, load: bluesky },
  { id: "mastodon", name: "Mastodon", ttl: 2 * MINUTE, load: mastodon },
  { id: "lemmy", name: "Lemmy", ttl: 15 * MINUTE, load: lemmy },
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
async function loadSource({ id, name, ttl, load }: (typeof SOURCES)[number], keywords: string[], visitor: string): Promise<{ items: FeedItem[]; status: SourceStatus }> {
  const results = await Promise.allSettled(
    keywords.map((keyword) =>
      cached(`feed:${id}:${keyword.toLowerCase()}`, ttl, async () => tidy((await onCricket(id, keyword, await load(keyword, visitor))).filter(isClean)).map((item) => ({ ...item, topic: keyword }))),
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

export async function buildFeed(keywords: string[], visitor: string): Promise<FeedResponse> {
  const results = await Promise.all(SOURCES.map((source) => loadSource(source, keywords, visitor)));
  return { keywords, items: dropCopies(results.flatMap((r) => r.items).sort(byBest)), sources: results.map((r) => r.status), summary: summaryIsOn() };
}
