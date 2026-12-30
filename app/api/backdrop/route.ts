import { findBackdrop, ownBackdrop } from "../../../lib/backdrop.ts";
import { cached } from "../../../lib/http.ts";
import { parseKeywords } from "../../../lib/keywords.ts";

const DAY = 24 * 60 * 60 * 1000;

/** The picture for a topic, or null. The page then keeps its plain violet background. */
export async function GET(request: Request) {
  const [keyword] = parseKeywords(new URL(request.url).searchParams.get("q") ?? "");
  if (!keyword) return Response.json({ backdrop: null });
  try {
    const { value } = await cached(`backdrop:${keyword.toLowerCase()}`, DAY, async () => ownBackdrop(keyword) ?? findBackdrop(keyword));
    return Response.json({ backdrop: value }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch {
    return Response.json({ backdrop: null });
  }
}
