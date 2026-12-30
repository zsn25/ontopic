import { readBadminton, readBoxes } from "./boxes.ts";
import { addDays, cricketMatches, isCricket, readPages } from "./cricket.ts";
import { cached, fetchJson } from "./http.ts";
import type { Match } from "./types.ts";

// The score cards: which sport a topic is about, and where that sport's scores come from.

type Sport = {
  title: string;
  words: RegExp;
  pages?: (year: number) => string[]; // on Wikipedia
  read?: (wiki: string, page: string) => Match[];
  database?: string; // on TheSportsDB: all of this sport's matches of the last days
  leagues?: { id: number; words: RegExp }[]; // on TheSportsDB: the newest result of each of these leagues
};

const CLUBS = /\b(man(chester)? (united|utd|city)|arsenal|chelsea( fc)?|liverpool( fc)?|tottenham|spurs|real madrid|fc barcelona|barcelona fc|barca|barça|atl[eé]tico( de)? madrid|bayern|dortmund|juventus|(ac|a\.c\.|inter) milan|psg|paris saint-germain|inter miami|al[- ]nassr|mohun bagan|east bengal|kerala blasters)\b/i;

// A sport with only `title` and `words` has no score cards: it still gets its own background.
const SPORTS: Sport[] = [
  { title: "American football", words: /\b(nfl|american football|super bowl|college football|ncaa football)\b/i, leagues: [{ id: 4391, words: /nfl|super bowl|american football/i }] },
  { title: "Australian football", words: /\b(afl|aussie rules|australian (rules )?football)\b/i },
  {
    title: "Football",
    words: new RegExp(`\\b(football|soccer|fifa|premier league|epl|la ?liga|serie a|bundesliga|ligue 1|champions league|europa league|indian super league|isl|mls|saudi pro league)\\b|${CLUBS.source}`, "i"),
    leagues: [
      { id: 4480, words: /champions league/i }, { id: 4328, words: /premier league|\bepl\b/i }, { id: 4335, words: /la ?liga/i }, { id: 4332, words: /serie a/i },
      { id: 4331, words: /bundesliga/i }, { id: 4334, words: /ligue 1/i }, { id: 4791, words: /indian super league|\bisl\b/i }, { id: 4346, words: /\bmls\b/i },
    ],
  },
  { title: "Basketball", words: /\b(basketball|nba|wnba|fiba)\b/i, database: "Basketball", leagues: [{ id: 4387, words: /\bnba\b/i }] },
  { title: "Tennis", words: /\b(tennis|wimbledon|atp|wta|roland garros|(us|french|australian) open)\b/i },
  { title: "Racing", words: /\b(f1|formula ?(1|one)|motor ?sports?|grand prix|racing|nascar)\b/i },
  { title: "Rugby", words: /\brugby\b|\bsix nations\b|\bnrl\b/i },
  { title: "Ice hockey", words: /\b(ice hockey|nhl)\b/i, database: "Ice Hockey", leagues: [{ id: 4380, words: /\bnhl\b/i }] },
  { title: "Baseball", words: /\b(baseball|mlb|world series)\b/i, leagues: [{ id: 4424, words: /./ }] },
  { title: "Golf", words: /\b(golf|pga|lpga|ryder cup)\b/i },
  { title: "UFC", words: /\b(ufc|mma|mixed martial arts)\b/i },
  {
    title: "Hockey", words: /\bhockey\b/i, read: readBoxes, // in India "hockey" means field hockey
    pages: (y) => ["Men's", "Women's"].flatMap((who) => [`${y}–${(y + 1) % 100} ${who} FIH Pro League`, `${y - 1}–${y % 100} ${who} FIH Pro League`, `${y} ${who} FIH Hockey World Cup`, `Field hockey at the ${y} Asian Games – ${who} tournament`]),
  },
  {
    title: "Kabaddi", words: /\b(kabaddi|pkl)\b/i, read: readBoxes,
    pages: (y) => [`${y} Pro Kabaddi League`, `${y - 1} Pro Kabaddi League`, `Kabaddi at the ${y} Asian Games – Men's tournament`, `Kabaddi at the ${y} Asian Games – Women's tournament`],
  },
  { title: "Badminton", words: /\b(badminton|bwf)\b/i, read: readBadminton, pages: (y) => [`${y} BWF World Tour Finals`, `${y - 1} BWF World Tour Finals`] },
  { title: "Volleyball", words: /\bvolleyball\b/i, database: "Volleyball" },
  { title: "Handball", words: /\bhandball\b/i, database: "Handball" },
];
const ALL_SPORTS = /^(live )?(sports?|scores?)( (news|scores?))?$/i;

export const sportOf = (keyword: string): string | null => (isCricket(keyword) ? "Cricket" : ALL_SPORTS.test(keyword.trim()) ? "Sports" : SPORTS.find((s) => s.words.test(keyword))?.title ?? null);

const MINUTE = 60_000;
type Event = { idEvent: string; strLeague: string; strHomeTeam: string | null; strAwayTeam: string | null; intHomeScore: string | null; intAwayScore: string | null; strTimestamp: string | null; dateEvent: string; strStatus: string | null; strVenue?: string | null };

/** TheSportsDB's free, documented service. Vercel keeps the answers and shares them between servers, because it allows only 30 questions a minute. */
const askDatabase = async (query: string) =>
  (await cached(`sportsdb:${query}`, 15 * MINUTE, () => fetchJson<{ events: Event[] | null }>(`https://www.thesportsdb.com/api/v1/json/123/${query}`, { next: { revalidate: 1800 } }))).value.events ?? [];

/** Only finished matches with a score; anything else is skipped instead of guessed. */
export function fromDatabase(e: Event): Match | null {
  if (!e.strHomeTeam || !e.strAwayTeam || !e.intHomeScore || !e.intAwayScore || !/^(FT|AET|AOT|AP|Match Finished)$/i.test(e.strStatus ?? "")) return null;
  const [a, b] = [Number(e.intHomeScore), Number(e.intAwayScore)];
  const winner = a > b ? e.strHomeTeam : e.strAwayTeam;
  return {
    id: `sportsdb:${e.idEvent}`, state: "done", international: false, competition: e.strLeague, ground: e.strVenue ?? "", from: e.dateEvent, to: e.dateEvent, start: e.strTimestamp ? `${e.strTimestamp}Z` : undefined,
    sides: [{ name: e.strHomeTeam, score: e.intHomeScore, won: a > b }, { name: e.strAwayTeam, score: e.intAwayScore, won: b > a }],
    result: a === b ? "Draw" : `${winner} won ${Math.max(a, b)}–${Math.min(a, b)}`, url: `https://www.thesportsdb.com/event/${e.idEvent}`, source: "TheSportsDB",
  };
}

/** The big leagues first, then other matches of the last days. */
async function readDatabase({ database, leagues = [] }: Sport, keyword: string, day: string): Promise<Match[]> {
  const read = (query: string) => askDatabase(query).then((events) => events.flatMap((e) => fromDatabase(e) ?? [])).catch(() => []);
  const named = leagues.filter((l) => l.words.test(keyword));
  const [big, others] = await Promise.all([
    Promise.all((named.length ? named : leagues).map((l) => read(`eventspastleague.php?id=${l.id}`))),
    named.length || !database ? [] : Promise.all([0, -1, -2, -3].map((n) => read(`eventsday.php?d=${addDays(day, n)}&s=${encodeURIComponent(database)}`))),
  ]);
  const recent = (list: Match[]) => list.filter((m) => m.to >= addDays(day, -30) && m.to <= addDays(day, 1));
  return [...new Map([...order(recent(big.flat())), ...order(others.flat())].map((m) => [m.id, m])).values()].slice(0, 12);
}

/** Newest first. */
export const order = (matches: Match[]): Match[] => [...matches].sort((a, b) => (b.start ?? b.to).localeCompare(a.start ?? a.to));

async function readSport(sport: Sport, keyword: string, day: string): Promise<Match[]> {
  if (sport.database || sport.leagues) return CLUBS.test(keyword) ? [] : readDatabase(sport, keyword, day); // it can't look up one club
  if (!sport.pages) return [];
  const pages = (await cached(`pages:${sport.title}:${day.slice(0, 4)}`, 15 * MINUTE, () => readPages(sport.pages!(Number(day.slice(0, 4)))))).value;
  const all = pages.flatMap((p) => sport.read!(p.wiki, p.title));
  const women = /\bwomen/i.test(keyword);
  return order(women ? all.filter((m) => m.sides.some((s) => s.name.endsWith(" Women"))) : all).slice(0, 12);
}

/** Every card for a topic, or none if it isn't about a sport. `day` is the visitor's own date. */
export async function sportMatches(keyword: string, day: string): Promise<{ title: string; matches: Match[] } | null> {
  const title = sportOf(keyword);
  if (!title) return null;
  if (title === "Cricket") return { title, matches: await cricketMatches(keyword, day) };
  if (title === "Sports") {
    const some = await Promise.all(["cricket", "football", "basketball", "hockey"].map((k) => sportMatches(k, day).then((r) => r?.matches.slice(0, 3) ?? []).catch(() => [])));
    return { title, matches: some.flat() };
  }
  return { title, matches: await readSport(SPORTS.find((s) => s.title === title)!, keyword, day) };
}
