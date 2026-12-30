// Facebook, Instagram and X don't offer free public search, so people add a public link instead.
// We only accept known post addresses and rebuild the URL ourselves, so nothing else can get in.

export type ParsedLink = {
  source: "facebook" | "instagram" | "x";
  id: string;
  url: string;
  embedUrl: string;
  creator: string | null;
  publishedAt: string | null;
};

export function parsePostLink(raw: string): ParsedLink | null {
  const text = raw.trim();
  const full = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(full)) return null;
  const link = new URL(full);
  const host = link.hostname.toLowerCase().replace(/^(www|m|mobile|web)\./, "");
  const path = link.pathname;

  if (host === "x.com" || host === "twitter.com") {
    const m = path.match(/^\/(\w{1,15})\/status\/(\d{1,20})/);
    if (!m) return null;
    const url = `https://x.com/${m[1]}/status/${m[2]}`;
    return {
      source: "x", id: `x:${m[2]}`, url, creator: `@${m[1]}`,
      embedUrl: `https://platform.twitter.com/embed/Tweet.html?dnt=true&id=${m[2]}`,
      publishedAt: xPostTime(m[2]),
    };
  }

  if (host === "instagram.com") {
    const m = path.match(/^\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]+)/);
    if (!m) return null;
    const url = `https://www.instagram.com/${m[1]}/${m[2]}/`;
    return { source: "instagram", id: `instagram:${m[2]}`, url, embedUrl: `${url}embed/captioned/`, creator: null, publishedAt: null };
  }

  if (host === "facebook.com") {
    const named = path.match(/^\/([\w.]+)\/(posts|videos|photos)\/[\w.\-/%]+/);
    const reel = path.match(/^\/reel\/\d+/);
    let url: string;
    if (named) url = `https://www.facebook.com${named[0]}`;
    else if (reel) url = `https://www.facebook.com${reel[0]}`;
    else {
      const story = link.searchParams.get("story_fbid");
      const owner = link.searchParams.get("id");
      if (!/^\/(permalink|story)\.php$/.test(path) || !/^\w+$/.test(story ?? "") || !/^\d+$/.test(owner ?? "")) return null;
      url = `https://www.facebook.com/permalink.php?story_fbid=${story}&id=${owner}`;
    }
    const plugin = reel || named?.[2] === "videos" ? "video" : "post";
    return {
      source: "facebook", id: `facebook:${url}`, url, creator: named?.[1] ?? null, publishedAt: null,
      embedUrl: `https://www.facebook.com/plugins/${plugin}.php?show_text=true&width=500&href=${encodeURIComponent(url)}`,
    };
  }
  return null;
}

/** X post numbers contain the time they were made (used for posts since November 2010). */
export function xPostTime(id: string): string | null {
  const n = BigInt(id);
  if (n < 30_000_000_000n) return null; // older posts used simple counting numbers
  const ms = Number((n >> 22n) + 1288834974657n);
  return ms < Date.now() + 86_400_000 ? new Date(ms).toISOString() : null;
}

/** The platforms' official addresses for checking that a post can be embedded. */
export function oembedUrl(link: ParsedLink): string {
  const url = encodeURIComponent(link.url);
  if (link.source === "x") return `https://publish.x.com/oembed?omit_script=1&url=${url}`;
  const graph = "https://graph.facebook.com/v25.0";
  if (link.source === "instagram") return `${graph}/instagram_oembed?url=${url}`;
  return `${graph}/${link.embedUrl.includes("video.php") ? "oembed_video" : "oembed_post"}?url=${url}`;
}
