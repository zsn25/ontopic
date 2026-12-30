import { addDays } from "../../../lib/cricket.ts";
import { parseKeywords } from "../../../lib/keywords.ts";
import { sportMatches, sportOf } from "../../../lib/sports.ts";

/** Score cards for a sport. `day` is the visitor's own date. The page hides this if there is nothing to show. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const keyword = parseKeywords(params.get("q") ?? "").findLast((k) => sportOf(k)); // the newest topic, like the background
  if (!keyword) return Response.json({ matches: [] });
  const now = new Date().toISOString().slice(0, 10);
  const asked = params.get("day") ?? "";
  const day = [addDays(now, -1), now, addDays(now, 1)].includes(asked) ? asked : now; // nowhere on Earth is further away than that
  try {
    return Response.json((await sportMatches(keyword, day)) ?? { matches: [] });
  } catch {
    return Response.json({ matches: [] });
  }
}
