import { oembedUrl, parsePostLink } from "../../../lib/embed.ts";
import type { FeedItem } from "../../../lib/types.ts";
import { cached, fetchJson, HttpError } from "../../../lib/http.ts";

export async function GET(request: Request) {
  const link = parsePostLink(new URL(request.url).searchParams.get("url") ?? "");
  if (!link) {
    return Response.json(
      { error: "That isn't a post link we can use. Open the post itself on Facebook, Instagram or X and copy its full address (short “share” links don't work)." },
      { status: 400 },
    );
  }
  try {
    const { value } = await cached(`oembed:${link.id}`, 60 * 60 * 1000, () => fetchJson<{ author_name?: string }>(oembedUrl(link)));
    const names = { facebook: "Facebook", instagram: "Instagram", x: "X" };
    const item: FeedItem = {
      id: link.id,
      source: link.source,
      kind: /\/(reel|tv|videos)\//.test(link.url) ? "video" : link.source === "instagram" ? "image" : "text",
      title: "",
      text: "",
      creator: value.author_name ?? link.creator ?? `Creator shown in the ${names[link.source]} post`,
      creatorUrl: null,
      url: link.url,
      publishedAt: link.publishedAt,
      image: null,
      embedUrl: link.embedUrl,
    };
    return Response.json({ item });
  } catch (error) {
    const missing = error instanceof HttpError && error.status < 500 && error.status !== 429;
    return Response.json(
      { error: missing ? "This post is private, deleted or can't be embedded." : "The platform isn't answering. Please try again in a minute." },
      { status: missing ? 404 : 502 },
    );
  }
}
