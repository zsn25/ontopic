import { fetchJson } from "./http.ts";
import { isCricket } from "./cricket.ts";
import { isEnglish, mentions } from "./keywords.ts";
import { isAbout, relevance, score, trustedFirst } from "./trust.ts";
import type { FeedItem } from "./types.ts";

type BlueskyMedia = {
  images?: { thumb: string; alt: string; aspectRatio?: { width: number; height: number } }[];
  thumbnail?: string; // videos
  alt?: string;
  aspectRatio?: { width: number; height: number };
  external?: { uri: string; title: string; thumb?: string };
};
export type BlueskyPost = {
  uri: string;
  author: { did: string; handle: string; displayName?: string; avatar?: string; labels?: { val: string }[]; verification?: { verifiedStatus?: string; trustedVerifierStatus?: string } };
  likeCount?: number;
  repostCount?: number;
  record: { text: string; createdAt: string; reply?: unknown; facets?: { features: { uri?: string }[] }[] };
  labels?: { val: string }[];
  embed?: BlueskyMedia & { media?: BlueskyMedia };
};

/** Labels mark adult or harmful posts. Some people also ask not to be shown to signed-out visitors. */
export const isShowable = ({ labels, author }: BlueskyPost) => !labels?.length && !author.labels?.some((l) => l.val === "!no-unauthenticated");

export const blueskyAuthor = ({ author }: BlueskyPost) => ({ name: author.displayName?.trim() || author.handle, url: `https://bsky.app/profile/${author.did}` });

/** Turn a Bluesky post into our shape, or null if we shouldn't show it. */
export function fromBluesky(post: BlueskyPost): FeedItem | null {
  const { record } = post;
  if (!isShowable(post) || record.reply) return null; // replies make little sense alone
  const media = post.embed?.media ?? post.embed;
  const photo = media?.images?.[0];
  const size = photo?.aspectRatio ?? media?.aspectRatio ?? { width: 4, height: 3 };
  const url = photo?.thumb ?? media?.thumbnail;
  const author = blueskyAuthor(post);
  return {
    id: `bluesky:${post.uri}`,
    source: "bluesky",
    kind: photo ? "image" : media?.thumbnail ? "video" : "text",
    title: "",
    text: record.text,
    linkTitle: media?.external?.title || undefined,
    creator: author.name,
    creatorUrl: author.url,
    avatar: post.author.avatar,
    url: `${author.url}/post/${post.uri.split("/").pop()}`,
    publishedAt: record.createdAt,
    image: url ? { url, alt: photo?.alt ?? media?.alt ?? "", ...size, count: media?.images?.length ?? 1 } : null,
    embedUrl: null,
  };
}

export async function searchBluesky(keyword: string, options: Record<string, string>, days: number): Promise<BlueskyPost[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const params = new URLSearchParams({ q: keyword, since, ...options });
  if (isEnglish(keyword)) params.set("lang", "en");
  const { posts } = await fetchJson<{ posts: BlueskyPost[] }>(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?${params}`);
  return posts;
}

export type Profile = { followers: number; bio: string };

/** How many followers each author has, and what they say about themselves. Bluesky answers for 25 people at a time. */
export async function profilesOf(posts: BlueskyPost[]): Promise<Map<string, Profile>> {
  const ids = [...new Set(posts.map((p) => p.author.did))];
  const groups = Array.from({ length: Math.ceil(ids.length / 25) }, (_, i) => ids.slice(i * 25, i * 25 + 25));
  const found = await Promise.all(groups.map((group) =>
    fetchJson<{ profiles: { did: string; followersCount?: number; displayName?: string; description?: string }[] }>(`https://api.bsky.app/xrpc/app.bsky.actor.getProfiles?${group.map((id) => `actors=${encodeURIComponent(id)}`).join("&")}`)));
  return new Map(found.flatMap((f) => f.profiles).map((p) => [p.did, { followers: p.followersCount ?? 0, bio: `${p.displayName ?? ""} ${p.description ?? ""}` }]));
}

/** Bluesky's own blue tick: a real newsroom, club or public person. */
export const isVerified = ({ author: { verification: v } }: BlueskyPost) => v?.verifiedStatus === "valid" || v?.trustedVerifierStatus === "valid";

/** "#pottery" in the text: the writer says what the post is about. */
const tagged = (text: string, keyword: string) => text.toLowerCase().includes(`#${keyword.toLowerCase().replace(/\s+/g, "")}`);

/** Popular posts by people who write about this topic, or news from verified accounts. */
export async function bluesky(keyword: string): Promise<FeedItem[]> {
  const sport = isCricket(keyword);
  // The top posts of two weeks are mostly older ones, so ask for the last three days as well.
  const lists = await Promise.all((sport ? [2] : [3, 14]).map((days) => searchBluesky(keyword, { sort: "top", limit: "100" }, days)));
  const posts = [...new Map(lists.flat().map((p) => [p.uri, p])).values()];
  const profiles = await profilesOf(posts);
  const who = (p: BlueskyPost) => profiles.get(p.author.did) ?? { followers: 0, bio: "" };
  const headline = (p: BlueskyPost) => p.embed?.external?.title ?? p.embed?.media?.external?.title ?? "";
  // The word must be in the post itself, and there must be something to read or see.
  const real = posts.filter((p) => mentions(`${p.record.text} ${headline(p)}`, keyword) && (p.record.text.length >= 60 || headline(p) !== ""));
  return trustedFirst(
    real,
    (p) => (who(p).followers >= 2_000 && isAbout(who(p).bio, keyword)) || (isVerified(p) && who(p).followers >= 1_000 && (sport || mentions(headline(p), keyword))),
    (p) => isVerified(p) && who(p).followers >= 20_000,
    sport ? 3 : 8,
    // A small topic: people who write about it, or a liked story or picture about it. Without this, jokes that only borrow the word get in.
    sport ? undefined : (p) => {
      const near = mentions(p.record.text.slice(0, 120), keyword);
      if (isAbout(who(p).bio, keyword)) return who(p).followers >= 300 && (p.likeCount ?? 0) >= 2 && (near || mentions(headline(p), keyword));
      return who(p).followers >= 1_000 && (p.likeCount ?? 0) >= 5 && (mentions(headline(p), keyword) || (near && fromBluesky(p)?.image != null && tagged(p.record.text, keyword)));
    },
  ).flatMap((p) => {
    const item = fromBluesky(p);
    if (!item) return [];
    const { followers, bio } = who(p);
    const signals = { followers, reactions: (p.likeCount ?? 0) + (p.repostCount ?? 0), publishedAt: item.publishedAt, relevance: relevance({ headline: headline(p), text: item.text, bio, rich: item.image !== null || headline(p) !== "" }, keyword) };
    return { ...item, followers, score: score({ ...signals, fade: sport ? 0.3 : undefined }) };
  });
}
