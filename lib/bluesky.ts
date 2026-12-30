import { fetchJson } from "./http.ts";
import { isEnglish } from "./keywords.ts";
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
  author: { did: string; handle: string; displayName?: string; avatar?: string; labels?: { val: string }[] };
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

/** Popular posts from the last 2 days. "latest" brings mostly random replies; we sort by time ourselves. */
export async function bluesky(keyword: string): Promise<FeedItem[]> {
  return (await searchBluesky(keyword, { sort: "top", limit: "50" }, 2)).flatMap((p) => fromBluesky(p) ?? []);
}
