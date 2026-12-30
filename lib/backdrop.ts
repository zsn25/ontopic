import { fetchJson } from "./http.ts";
import { sportOf } from "./sports.ts";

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

const OWN_SPORTS: Record<string, string> = { Cricket: "cricket", Football: "football", Tennis: "tennis", Sports: "football" };
/** The Wikipedia page whose main photo shows the sport best: often a stadium, because the photo is wide. */
const SPORT_PAGES: Record<string, string> = {
  Basketball: "Basketball", Racing: "Formula One", Hockey: "Field hockey", "Ice hockey": "Ice hockey", Badminton: "Badminton", Kabaddi: "Kabaddi", Volleyball: "Volleyball", Handball: "Handball",
  Rugby: "Rugby union", Golf: "Golf", Baseball: "Baseball field", "American football": "Arrowhead Stadium", "Australian football": "Melbourne Cricket Ground", UFC: "Mixed martial arts",
};
const MORE_SPORTS: [RegExp, string][] = [
  [/^(athletics|track and field|sprint(ing)?|marathon)$/i, "Track and field"], [/^swimming$/i, "Competitive swimming"], [/^(table tennis|ping pong)$/i, "Table tennis"], [/^boxing$/i, "Boxing"], [/^wrestling$/i, "Wrestling"],
];

/** One of our own photos, without asking any server. */
export function ownBackdrop(keyword: string): Backdrop | null {
  const word = keyword.trim();
  const name = OWN_SPORTS[sportOf(word) ?? ""] ?? OWN.find(([, words]) => words.test(word))?.[0];
  return name ? { url: `/topics/${name}.webp`, tall: false } : null;
}

type Page = { title: string; index: number; pageimage?: string; thumbnail?: { source: string; width: number; height: number } };

function toBackdrop(page: Page | undefined): Backdrop | null {
  if (!page?.thumbnail) return null;
  const { source, width, height } = page.thumbnail;
  return { url: source, tall: width / height < 1.2, credit: { title: page.title, url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.pageimage!)}` } };
}

/** The main photo of the best matching Wikipedia page, if that page is really about the topic. Logos and small pictures are skipped. */
export function pickPhoto(pages: Page[], keyword: string): Backdrop | null {
  const words = keyword.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(songs?|music|news|latest|new|the|and|updates?|videos?)$/.test(w)).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w));
  const page = [...pages].sort((a, b) => a.index - b.index).slice(0, 3).find((p) =>
    p.thumbnail && p.thumbnail.width >= 330 && !/\.(svg|gif)$/i.test(p.pageimage ?? "") && !/logo|flag|map|icon/i.test(p.pageimage ?? "") && words.some((w) => p.title.toLowerCase().includes(w)));
  return toBackdrop(page);
}

export async function findBackdrop(keyword: string): Promise<Backdrop | null> {
  const ask = async (which: Record<string, string>) => {
    const params = new URLSearchParams({ action: "query", ...which, redirects: "1", prop: "pageimages", piprop: "thumbnail|name", pithumbsize: "1280", pilicense: "free", format: "json", formatversion: "2" });
    const answer = await fetchJson<{ query?: { pages: Page[] }; error?: { code: string } }>(`https://en.wikipedia.org/w/api.php?${params}`);
    if (answer.error) throw new Error(`Wikipedia: ${answer.error.code}`); // "too busy" must not be remembered as "no photo"
    return answer.query;
  };
  const sport = SPORT_PAGES[sportOf(keyword) ?? ""] ?? MORE_SPORTS.find(([words]) => words.test(keyword.trim()))?.[1];
  if (sport) return toBackdrop((await ask({ titles: sport }))?.pages[0]);
  const query = await ask({ generator: "search", gsrsearch: keyword, gsrlimit: "5" });
  return pickPhoto(query?.pages ?? [], keyword) ?? (/\b(songs?|music|singer|album|k-?pop|hip-?hop)\b/i.test(keyword) ? ownBackdrop("music") : null);
}
