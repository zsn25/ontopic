import { cached, fetchJson } from "./http.ts";
import { type BlueskyPost, blueskyAuthor, isShowable, isVerified, profilesOf, searchBluesky } from "./bluesky.ts";
import { oembedUrl, type ParsedLink, parsePostLink } from "./embed.ts";
import { htmlToText, mentions } from "./keywords.ts";
import { isKnown } from "./known.ts";
import { isAbout, relevance, score } from "./trust.ts";
import type { FeedItem } from "./types.ts";

// Instagram, X and Facebook don't offer free public search. But people share links to public
// posts there on Bluesky, whose search is open. We find those links, ask each platform's own
// embed service whether the post may be shown, and show it with the official embed.
const DOMAINS = { instagram: "instagram.com", x: "x.com", facebook: "facebook.com" };
const DAY = 24 * 60 * 60 * 1000;
const CHECK_PER_TOPIC = 8; // each check is one request to the platform

type Oembed = { author_name?: string; html?: string };

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** Like X, Instagram's post codes contain the time the post was made. */
export function instagramTime(url: string): string | null {
  const code = url.match(/\/(?:p|reel|tv)\/([\w-]{11})(?:\/|$)/)?.[1];
  if (!code) return null;
  let id = 0n;
  for (const letter of code) id = id * 64n + BigInt(LETTERS.indexOf(letter));
  const ms = Number((id >> 23n) + 1314220021721n);
  return ms < Date.now() + DAY ? new Date(ms).toISOString() : null;
}

/** 'Jane on Instagram: "Hello"' -> creator and caption. */
export function instagramCaption(title: string): { creator: string; text: string } | null {
  const m = title.match(/^(.+?) on Instagram: ["“]([\s\S]*?)["”]?\s*$/);
  return m && { creator: m[1].trim(), text: m[2].trim() };
}

/** The words of an X post, from the official embed code. */
export function xText(html: string): { text: string; lang: string } {
  const m = html.match(/<p lang="([\w-]*)"[^>]*>([\s\S]*?)<\/p>/);
  return { lang: m?.[1] ?? "", text: htmlToText(m?.[2] ?? "").replace(/(https:\/\/t\.co|pic\.twitter\.com)\/\w+/g, "").trim() };
}

/** The page title Bluesky saved with the link. For Instagram it holds the creator and the caption. */
const cardOf = (post: BlueskyPost) => post.embed?.external ?? post.embed?.media?.external;
const creatorOf = (link: ParsedLink, post: BlueskyPost) => link.creator ?? instagramCaption(cardOf(post)?.title ?? "")?.creator;

/** What the person who shared it wrote, without the link itself. */
const comment = (post: BlueskyPost) => post.record.text.replace(/\S*(instagram|facebook|twitter|\bx)\.com\/?\S*/gi, "").trim();

function linksIn(post: BlueskyPost): ParsedLink[] {
  const urls = [post.embed?.external?.uri, post.embed?.media?.external?.uri, ...(post.record.facets ?? []).flatMap((f) => f.features.map((x) => x.uri))];
  return urls.flatMap((u) => (u && parsePostLink(u)) || []);
}

export async function sharedPosts(source: keyof typeof DOMAINS, keyword: string): Promise<FeedItem[]> {
  const posts = await searchBluesky(keyword, { domain: DOMAINS[source], sort: "top", limit: "100" }, 14);
  const found = new Map<string, { link: ParsedLink; post: BlueskyPost }>();
  for (const post of posts.filter(isShowable)) {
    for (const link of linksIn(post)) if (link.source === source && !found.has(link.id)) found.set(link.id, { link, post });
  }
  const recent = [...found.values()].filter(({ link }) => {
    const time = link.publishedAt ?? instagramTime(link.url);
    return !time || Date.now() - Date.parse(time) < 30 * DAY; // people also share very old posts
  });
  // Made by an account we know, or shared by someone who is verified or writes about this topic.
  const profiles = await profilesOf(recent.map(({ post }) => post));
  const audience = (post: BlueskyPost) => profiles.get(post.author.did)?.followers ?? 0;
  const bio = (post: BlueskyPost) => profiles.get(post.author.did)?.bio ?? "";
  const good = recent.filter(({ link, post }) => isKnown(creatorOf(link, post)) || (audience(post) >= 1_000 && (isVerified(post) || isAbout(bio(post), keyword))));
  const items = await Promise.all(good.slice(0, CHECK_PER_TOPIC).map(async ({ link, post }) => {
    const item = await toItem(link, post, keyword);
    if (!item) return null;
    const reach = isKnown(item.creator) || isKnown(link.creator) ? 1_000_000 : audience(post); // known accounts are at least this big
    return { ...item, followers: audience(post), score: score({ followers: reach, reactions: post.likeCount ?? 0, publishedAt: item.publishedAt ?? post.record.createdAt, relevance: relevance({ text: item.text, bio: `${item.creator} ${bio(post)}`, rich: item.image !== null }, keyword) }) };
  }));
  return items.filter((i) => i !== null);
}

async function toItem(link: ParsedLink, post: BlueskyPost, keyword: string): Promise<FeedItem | null> {
  let info: Oembed;
  try {
    info = (await cached(`oembed:${link.id}`, 60 * 60 * 1000, () => fetchJson<Oembed>(oembedUrl(link), {}, 6_000))).value;
  } catch {
    return null; // private, deleted, or not allowed to be shown elsewhere
  }
  const card = cardOf(post);
  const caption = link.source === "instagram" ? instagramCaption(card?.title ?? "") : null;
  const x = link.source === "x" ? xText(info.html ?? "") : null;
  if (x && /^[\x20-\x7e]+$/.test(keyword) && /^(?!en|und|zxx|qme|qht|art)[a-z]/.test(x.lang)) return null; // same language rule as the other platforms

  const said = comment(post);
  const text = caption?.text ?? x?.text ?? "";
  if (!mentions(text || said, keyword)) return null; // the post itself must be on topic; Facebook gives us no text, so use the sharer's
  const thumb = caption ? card?.thumb : undefined;
  return {
    id: link.id,
    source: link.source,
    kind: /\/(reel|tv|videos)\//.test(link.url) ? "video" : link.source === "instagram" ? "image" : "text",
    title: "",
    text,
    creator: caption?.creator || info.author_name || link.creator || "",
    creatorUrl: null,
    url: link.url,
    publishedAt: link.publishedAt ?? instagramTime(link.url),
    image: thumb ? { url: thumb, alt: "", width: 1, height: 1, count: 1 } : null,
    embedUrl: link.embedUrl,
    sharedBy: { ...blueskyAuthor(post), text: said, at: post.record.createdAt },
  };
}
