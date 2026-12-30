import { visitorOf } from "../../../lib/allowance.ts";
import { parseKeywords } from "../../../lib/keywords.ts";
import { buildFeed } from "../../../lib/sources.ts";
import { summaryIsOn, writeSummary } from "../../../lib/summary.ts";
import { cached } from "../../../lib/http.ts";

// The server reads the posts itself, so visitors can't send their own text to the AI.
export async function GET(request: Request) {
  const keywords = parseKeywords(new URL(request.url).searchParams.get("q") ?? "");
  if (!keywords.length || !summaryIsOn()) return Response.json({ points: null });
  try {
    const key = `summary:${keywords.map((k) => k.toLowerCase()).sort().join("|")}`;
    const { value } = await cached(key, 10 * 60 * 1000, async () => {
      const { items } = await buildFeed(keywords, visitorOf(request.headers));
      return writeSummary(items);
    });
    return Response.json({ points: value });
  } catch {
    return Response.json({ points: null }); // the page hides the summary
  }
}
