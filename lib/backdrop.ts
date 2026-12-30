import { isCricket } from "./cricket.ts";
import { fetchJson } from "./http.ts";

// The picture behind the top of the page shows the topic itself.
// Popular topics have a photo in public/topics. Any other topic uses the main photo of its Wikipedia page.

export type Backdrop = { url: string; tall: boolean; credit?: { title: string; url: string } };

const OWN: [string, RegExp][] = [
  ["ai", /^(ai|a\.i\.|artificial intelligence|machine learning|deep learning|llms?|gen(erative)? ai|chatgpt|openai|ai (news|updates|tools|agents?)|latest ai( updates| news)?)$/i],
  ["robotics", /^(robot(s|ics)?|humanoids?)$/i],
  ["cybersecurity", /^(cyber ?security|hacking|hackers?|programming|coding|software|web development)$/i],
  ["football", /^(football|soccer|premier league|champions league|fifa( world cup)?)$/i],
  ["tennis", /^(tennis|wimbledon)$/i],
  ["space", /^(space|astronomy|nasa|universe|galax(y|ies)|isro)$/i],
  ["climate", /^(climate( change| crisis)?|global warming|environment)$/i],
  ["health", /^(health|fitness|running|exercise|wellness)$/i],
  ["startups", /^(start-?ups?|entrepreneurs?(hip)?|business)$/i],
  ["investing", /^(invest(ing|ments?)|stocks?|stock market|share market|finance|trading)$/i],
  ["marketing", /^(marketing|advertising|branding|ads)$/i],
  ["film", /^(films?|movies?|cinema|bollywood|hollywood)$/i],
  ["gaming", /^(gaming|(video ?)?games?|esports)$/i],
  ["books", /^(books?|reading|literature|novels?)$/i],
  ["music", /^((new |latest |official )?(music|songs?)|concerts?|(hindi|punjabi|english|bollywood) (music|songs?))$/i],
];

/** One of our own photos, without asking any server. */
export function ownBackdrop(keyword: string): Backdrop | null {
  const word = keyword.trim();
  const name = isCricket(word) ? "cricket" : OWN.find(([, words]) => words.test(word))?.[0];
  return name ? { url: `/topics/${name}.webp`, tall: false } : null;
}

type Page = { title: string; index: number; pageimage?: string; thumbnail?: { source: string; width: number; height: number } };

/** The main photo of the best matching Wikipedia page, if that page is really about the topic. Logos and small pictures are skipped. */
export function pickPhoto(pages: Page[], keyword: string): Backdrop | null {
  const words = keyword.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(songs?|music|news|latest|new|the|and|updates?|videos?)$/.test(w)).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w));
  const page = [...pages].sort((a, b) => a.index - b.index).slice(0, 3).find((p) =>
    p.thumbnail && p.thumbnail.width >= 330 && !/\.(svg|gif)$/i.test(p.pageimage ?? "") && !/logo|flag|map|icon/i.test(p.pageimage ?? "") && words.some((w) => p.title.toLowerCase().includes(w)));
  if (!page?.thumbnail) return null;
  const { source, width, height } = page.thumbnail;
  return { url: source, tall: width / height < 1.2, credit: { title: page.title, url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage!)}` } };
}

export async function findBackdrop(keyword: string): Promise<Backdrop | null> {
  const params = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: keyword, gsrlimit: "5", redirects: "1", prop: "pageimages", piprop: "thumbnail|name",
    pithumbsize: "1280", pilicense: "free", format: "json", formatversion: "2",
  });
  const { query } = await fetchJson<{ query?: { pages: Page[] } }>(`https://en.wikipedia.org/w/api.php?${params}`);
  return pickPhoto(query?.pages ?? [], keyword) ?? (/\b(songs?|music|singer|album)\b/i.test(keyword) ? ownBackdrop("music") : null);
}
