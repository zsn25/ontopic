import { isRude } from "./clean.ts";
import { fetchJson } from "./http.ts";
import { htmlToText, isEnglish, mentions } from "./keywords.ts";
import { relevance, score } from "./trust.ts";
import type { FeedItem } from "./types.ts";

export type LemmyPost = {
  post: { id: number; name: string; url?: string; body?: string; published: string; nsfw: boolean; removed: boolean; deleted: boolean; thumbnail_url?: string; ap_id: string; language_id: number; url_content_type?: string };
  creator: { name: string; display_name?: string; actor_id: string; avatar?: string; bot_account: boolean };
  community: { name: string; title: string; nsfw: boolean };
  image_details?: { width: number; height: number };
  counts: { score: number; comments: number };
};

/** Ask Lemmy for a small copy, because people upload very large pictures. */
const small = (url: string) => (url.includes("/pictrs/image/") && !url.includes("?") ? `${url}?format=webp&thumbnail=640` : url);

const LANGUAGES = [0, 37]; // "not said" and English, in Lemmy's own list

/** Markdown to plain text: keep the words of a link, drop pictures and signs. */
const plain = (text: string) => htmlToText(text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[#>\s*-]+/gm, "").replace(/[*_`~]{1,3}(?=\S)|(?<=\S)[*_`~]{1,3}/g, ""));

/** Lemmy is an open network of communities, like Reddit. People vote on posts, so votes show which are worth reading. */
export function fromLemmy({ post, creator, community, image_details, counts }: LemmyPost, keyword: string): FeedItem | null {
  if (post.nsfw || community.nsfw || post.removed || post.deleted || creator.bot_account || isRude(`${community.name} ${community.title}`)) return null;
  if (isEnglish(keyword) && !LANGUAGES.includes(post.language_id)) return null;
  const text = plain(post.body ?? "");
  // The topic must be the subject of the post, so its title or its community has to say it.
  if (counts.score < 5 || !(mentions(post.name, keyword) || mentions(community.title, keyword))) return null;
  const isPicture = post.url_content_type?.startsWith("image/") ?? false;
  return {
    id: `lemmy:${post.ap_id}`,
    source: "lemmy",
    kind: isPicture ? "image" : "text",
    title: htmlToText(post.name),
    text,
    creator: creator.display_name?.trim() || creator.name,
    creatorUrl: creator.actor_id,
    avatar: creator.avatar && small(creator.avatar),
    url: post.ap_id,
    publishedAt: post.published,
    score: score({
      followers: 0, reactions: counts.score + counts.comments, publishedAt: post.published,
      relevance: relevance({ headline: post.name, text, bio: community.title, rich: post.thumbnail_url !== undefined }, keyword),
    }),
    image: post.thumbnail_url ? { url: small(post.thumbnail_url), alt: "", width: image_details?.width ?? 4, height: image_details?.height ?? 3, count: 1 } : null,
    embedUrl: null,
  };
}

// Every server carries the same posts. Ask two and take the first answer, because one is often slow.
const SERVERS = ["programming.dev", "lemmy.zip"];

/** The best-voted posts of the last week, then of the last month. */
export async function lemmy(keyword: string): Promise<FeedItem[]> {
  const top = (sort: string) => {
    const params = new URLSearchParams({ q: keyword, type_: "Posts", sort, listing_type: "All", limit: "50" });
    return Promise.any(SERVERS.map((host) => fetchJson<{ posts: LemmyPost[] }>(`https://${host}/api/v3/search?${params}`, { next: { revalidate: 3600 } }, 7_000)));
  };
  const [week, month] = await Promise.allSettled([top("TopWeek"), top("TopMonth")]);
  if (week.status === "rejected" && month.status === "rejected") throw week.reason;
  const posts = [week, month].flatMap((r) => (r.status === "fulfilled" ? r.value.posts : []));
  return [...new Map(posts.map((p) => [p.post.ap_id, p])).values()].flatMap((p) => fromLemmy(p, keyword) ?? []);
}
