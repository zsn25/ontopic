import { visitorOf } from "../../../lib/allowance.ts";
import { parseKeywords } from "../../../lib/keywords.ts";
import { buildFeed } from "../../../lib/sources.ts";

export async function GET(request: Request) {
  const keywords = parseKeywords(new URL(request.url).searchParams.get("q") ?? "");
  if (!keywords.length) return Response.json({ error: "Type at least one keyword, for example “AI”." }, { status: 400 });
  return Response.json(await buildFeed(keywords, visitorOf(request.headers)));
}
