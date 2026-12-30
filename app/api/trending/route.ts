import { isRude } from "../../../lib/clean.ts";
import type { Trend } from "../../../lib/types.ts";
import { cached, fetchJson } from "../../../lib/http.ts";

/** What people on Bluesky are talking about now. The page hides this if it isn't available. */
export async function GET() {
  type Result = { topics: { displayName?: string; topic: string; description?: string; link: string }[] };
  try {
    const { value } = await cached("trending", 10 * 60 * 1000, async () => {
      const { topics } = await fetchJson<Result>("https://api.bsky.app/xrpc/app.bsky.unspecced.getTrendingTopics?limit=6");
      return topics.map((t): Trend => ({ title: t.displayName || t.topic, about: t.description ?? "", url: new URL(t.link, "https://bsky.app").href }))
        .filter((t) => t.url.startsWith("https://bsky.app/") && !isRude(`${t.title} ${t.about}`));
    });
    return Response.json({ trends: value });
  } catch {
    return Response.json({ trends: [] });
  }
}
