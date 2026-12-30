import { readBadminton, readBoxes } from "./boxes.ts";
import { addDays, cricketMatches, isCricket, readPages } from "./cricket.ts";
import { readBoard, type Board, type Kind } from "./espn.ts";
import { cached, fetchJson } from "./http.ts";
import type { Match } from "./types.ts";

// The score cards: which sport a topic is about, and where that sport's scores come from.

type Feed = {
  path: string; // on ESPN, "soccer/eng.1"
  kind: Kind;
  words?: RegExp; // read this league only when the topic names it
  extra?: RegExp; // keep only this tournament
};
type Sport = {
  title: string;
  words: RegExp;
  feeds?: Feed[]; // the first ones without `words` are for the plain topic
  internationals?: string[]; // boards of national teams, which play only a few times a year
  pages?: (year: number) => string[]; // on Wikipedia
  read?: (wiki: string, page: string) => Match[];
  database?: string; // on TheSportsDB
  best?: RegExp[]; // the most followed competitions first
};

const CLUBS: [RegExp, string, string][] = [ // the topic, the league to read, the club's name there
  [/\bman(chester)? (united|utd)\b/i, "eng.1", "Manchester United"], [/\bman(chester)? city\b/i, "eng.1", "Manchester City"], [/\barsenal\b/i, "eng.1", "Arsenal"], [/\bchelsea( fc)?\b/i, "eng.1", "Chelsea"],
  [/\bliverpool( fc)?\b/i, "eng.1", "Liverpool"], [/\b(tottenham|spurs)\b/i, "eng.1", "Tottenham Hotspur"], [/\breal madrid\b/i, "esp.1", "Real Madrid"], [/\b(fc barcelona|barcelona fc|barca|barça)\b/i, "esp.1", "Barcelona"],
  [/\batl[eé]tico( de)? madrid\b/i, "esp.1", "Atlético Madrid"], [/\bbayern\b/i, "ger.1", "Bayern Munich"], [/\bdortmund\b/i, "ger.1", "Borussia Dortmund"], [/\bjuventus\b/i, "ita.1", "Juventus"],
  [/\b(ac|a\.c\.) milan\b/i, "ita.1", "AC Milan"], [/\binter milan\b/i, "ita.1", "Internazionale"], [/\b(psg|paris saint-germain)\b/i, "fra.1", "Paris Saint-Germain"], [/\binter miami\b/i, "usa.1", "Inter Miami CF"],
  [/\bal[- ]nassr\b/i, "ksa.1", "Al Nassr"], [/\bmohun bagan\b/i, "ind.1", "Mohun Bagan Super Giant"], [/\beast bengal\b/i, "ind.1", "East Bengal FC"], [/\bkerala blasters\b/i, "ind.1", "Kerala Blasters FC"],
];
const goals = (path: string, words?: RegExp): Feed => ({ path, kind: "goals", words });
const points = (path: string, words?: RegExp): Feed => ({ path, kind: "points", words });

const SPORTS: Sport[] = [
  {
    title: "American football", words: /\b(nfl|american football|super bowl|college football|ncaa football)\b/i,
    feeds: [points("football/nfl"), points("football/college-football", /college|ncaa/i)],
  },
  { title: "Australian football", words: /\b(afl|aussie rules|australian (rules )?football)\b/i, feeds: [points("australian-football/afl")] },
  {
    title: "Football",
    words: new RegExp(`\\b(football|soccer|fifa|premier league|epl|la ?liga|serie a|bundesliga|ligue 1|champions league|europa league|indian super league|isl|mls|saudi pro league)\\b|${CLUBS.map(([w]) => w.source).join("|")}`, "i"),
    feeds: [
      goals("soccer/all"), goals("soccer/eng.1", /premier league|\bepl\b/i), goals("soccer/esp.1", /la ?liga/i), goals("soccer/ita.1", /serie a/i), goals("soccer/ger.1", /bundesliga/i), goals("soccer/fra.1", /ligue 1/i),
      goals("soccer/uefa.champions", /champions league/i), goals("soccer/uefa.europa", /europa league/i), goals("soccer/ind.1", /indian super league|\bisl\b/i), goals("soccer/usa.1", /\bmls\b/i), goals("soccer/ksa.1", /saudi/i), goals("soccer/fifa.world", /fifa|world cup/i),
    ],
    internationals: ["fifa.world", "fifa.friendly", "uefa.nations", "uefa.euro", "caf.nations", "afc.asian.cup", "conmebol.america"].map((l) => `soccer/${l}`),
    best: [/^(uefa )?champions league|uefa champions/i, /english premier league/i, /spanish|la ?liga/i, /italian serie a/i, /german bundesliga/i, /french ligue 1/i, /europa/i, /indian super/i, /cup|copa|coppa|coupe|pokal/i, /portug|dutch|eredivisie|saudi|mls|major league/i, /championship/i],
  },
  { title: "Basketball", words: /\b(basketball|nba|wnba|fiba)\b/i, feeds: [points("basketball/nba"), points("basketball/wnba", /wnba/i), points("basketball/fiba", /fiba/i)] },
  {
    title: "Tennis", words: /\b(tennis|wimbledon|atp|wta|roland garros|(us|french|australian) open)\b/i,
    feeds: [
      { path: "tennis/atp", kind: "tennis" }, { path: "tennis/wta", kind: "tennis" },
      { path: "tennis/atp", kind: "tennis", words: /wimbledon/i, extra: /wimbledon/i }, { path: "tennis/atp", kind: "tennis", words: /us open/i, extra: /us open/i },
      { path: "tennis/atp", kind: "tennis", words: /australian open/i, extra: /australian open/i }, { path: "tennis/atp", kind: "tennis", words: /french open|roland garros/i, extra: /french open|roland garros/i },
      { path: "tennis/atp", kind: "tennis", words: /\batp\b/i }, { path: "tennis/wta", kind: "tennis", words: /\bwta\b/i },
    ],
  },
  {
    title: "Racing", words: /\b(f1|formula ?(1|one)|motor ?sports?|grand prix|racing|nascar)\b/i,
    feeds: [{ path: "racing/f1", kind: "race" }, { path: "racing/nascar-premier", kind: "race", words: /nascar/i }],
  },
  {
    title: "Rugby", words: /\brugby\b|\bsix nations\b|\bnrl\b/i,
    feeds: [points("rugby/270557"), points("rugby/267979"), points("rugby/270559"), points("rugby/180659", /six nations/i), points("rugby-league/3", /league|nrl/i)],
    internationals: ["rugby/289234", "rugby/180659"],
  },
  { title: "Ice hockey", words: /\b(ice hockey|nhl)\b/i, feeds: [goals("hockey/nhl")] },
  { title: "Baseball", words: /\b(baseball|mlb|world series)\b/i, feeds: [goals("baseball/mlb")] },
  { title: "Golf", words: /\b(golf|pga|lpga|ryder cup)\b/i, feeds: [{ path: "golf/pga", kind: "golf" }, { path: "golf/eur", kind: "golf" }, { path: "golf/lpga", kind: "golf" }, { path: "golf/lpga", kind: "golf", words: /lpga/i }] },
  { title: "UFC", words: /\b(ufc|mma|mixed martial arts)\b/i, feeds: [{ path: "mma/ufc", kind: "fights" }] },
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
/** Today can change every minute; last month can't. */
async function board(path: string, query: string, fresh: boolean): Promise<Board> {
  const url = `https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard${query}`;
  return (await cached(url, fresh ? MINUTE : 60 * MINUTE, () => fetchJson<Board>(url))).value;
}
const compact = (day: string) => day.replace(/-/g, "");
const done = (matches: Match[]) => matches.filter((m) => m.state === "done").length;
const unique = (matches: Match[]) => [...new Map(matches.map((m) => [m.id, m])).values()];

/** Goes back in time until there are enough finished matches: the last days first, then month by month. */
async function readFeed(feed: Feed, day: string, enough: number): Promise<Match[]> {
  const read = async (query: string, fresh: boolean) => readBoard(await board(feed.path, query, fresh).catch(() => ({})), feed.kind).filter((m) => !feed.extra || feed.extra.test(m.competition))
    .filter((m) => feed.kind !== "tennis" || m.state !== "done" || m.to >= addDays(day, -2) || /, (semi)?-?final$/.test(m.competition)); // of an older tournament only the end matters
  let found: Match[] = [];
  if (feed.kind === "goals" || feed.kind === "points") {
    found = (await Promise.all([0, -1].map((n) => read(`?dates=${compact(addDays(day, n))}`, true)))).flat();
    if (done(found) < enough) found.push(...(await Promise.all([-2, -3, -4].map((n) => read(`?dates=${compact(addDays(day, n))}`, false)))).flat());
  }
  const month = (back: number) => { const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - back); return compact(d.toISOString().slice(0, 7)); };
  for (let back = 0; back < 12 && done(unique(found)) < enough; back += 2) // two at a time, so a sport out of season isn't slow
    found.push(...(await Promise.all([back, back + 1].map((n) => read(`?dates=${month(n)}`, n === 0)))).flat());
  return unique(found);
}

async function readDatabase(sport: string, day: string): Promise<Match[]> {
  type Event = { idEvent: string; strLeague: string; strHomeTeam: string | null; strAwayTeam: string | null; intHomeScore: string | null; intAwayScore: string | null; strTimestamp: string | null; dateEvent: string; strStatus: string | null; strVenue?: string | null };
  const read = async (date: string) => (await cached(`sportsdb:${sport}:${date}`, 15 * MINUTE, () => fetchJson<{ events: Event[] | null }>(`https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=${date}&s=${sport}`))).value.events ?? [];
  const events = (await Promise.all([0, -1, -2, -3].map((n) => read(addDays(day, n)).catch(() => [])))).flat();
  return events.flatMap((e): Match[] => {
    if (!e.strHomeTeam || !e.strAwayTeam || !e.intHomeScore || !e.intAwayScore || !/^(FT|AET|AOT|Match Finished)$/i.test(e.strStatus ?? "")) return [];
    const [a, b] = [Number(e.intHomeScore), Number(e.intAwayScore)];
    const winner = a > b ? e.strHomeTeam : e.strAwayTeam;
    return [{
      id: `sportsdb:${e.idEvent}`, state: "done", international: false, competition: e.strLeague, ground: e.strVenue ?? "", from: e.dateEvent, to: e.dateEvent, start: e.strTimestamp ? `${e.strTimestamp}Z` : undefined,
      sides: [{ name: e.strHomeTeam, score: e.intHomeScore, won: a > b }, { name: e.strAwayTeam, score: e.intAwayScore, won: b > a }],
      result: a === b ? "Draw" : `${winner} won ${Math.max(a, b)}–${Math.min(a, b)}`, url: `https://www.thesportsdb.com/event/${e.idEvent}`, source: "TheSportsDB",
    }];
  });
}

/** Live first, then the newest results, then what comes next. Within a day the most followed competitions come first. */
export function order(matches: Match[], day: string, best: RegExp[] = []): Match[] {
  const place = (m: Match) => { const i = best.findIndex((b) => b.test(m.competition)); return i < 0 ? best.length : i; };
  const group = (m: Match) => (m.state === "live" ? 0 : m.state === "done" && m.to >= addDays(day, -1) ? 1 : m.state === "done" ? 3 : m.from <= addDays(day, 1) ? 2 : 4);
  const when = (m: Match) => m.start ?? m.to;
  return [...matches].sort((a, b) => group(a) - group(b) || (group(a) < 3 ? place(a) - place(b) : 0) || (a.state === "next" ? when(a).localeCompare(when(b)) : when(b).localeCompare(when(a))));
}
/** At most `next` of the cards are matches that haven't started, because people come for scores. */
function take(matches: Match[], max: number, next = 3): Match[] {
  const coming = matches.filter((m) => m.state === "next").slice(0, next);
  const rest = matches.filter((m) => m.state !== "next").slice(0, max - coming.length);
  return matches.filter((m) => coming.includes(m) || rest.includes(m));
}
const NATIONS = /^(India|Argentina|Brazil|France|England|Spain|Germany|Portugal|Italy|Netherlands|Belgium|Croatia|Uruguay|Morocco|United States|Mexico|Japan|New Zealand|South Africa|Ireland|Wales|Scotland|Australia)$/;
const followed = (m: Match) => m.sides.filter((s) => NATIONS.test(s.name)).length;

async function readSport(sport: Sport, keyword: string, day: string): Promise<Match[]> {
  if (sport.database) return take(order(await readDatabase(sport.database, day), day), 12);
  if (sport.pages) {
    const pages = (await cached(`pages:${sport.title}:${day.slice(0, 4)}`, 15 * MINUTE, () => readPages(sport.pages!(Number(day.slice(0, 4)))))).value;
    const all = pages.flatMap((p) => sport.read!(p.wiki, p.title));
    const women = /\bwomen/i.test(keyword);
    return take(order(women ? all.filter((m) => m.sides.some((s) => s.name.endsWith(" Women"))) : all, day), 12);
  }
  const club = sport.title === "Football" ? CLUBS.find(([words]) => words.test(keyword)) : undefined;
  if (club) {
    const mine = (m: Match) => m.sides.some((s) => s.name === club[2]);
    const lists = await Promise.all([`soccer/${club[1]}`, "soccer/uefa.champions"].map((path) => readFeed({ path, kind: "goals" }, day, 40)));
    return take(order(lists.flat().filter(mine), day), 8);
  }
  const named = sport.feeds!.filter((f) => f.words?.test(keyword));
  const feeds = named.length ? named : sport.feeds!.filter((f) => !f.words);
  const [clubs, nations] = await Promise.all([
    Promise.all(feeds.map((f) => readFeed(f, day, feeds.length > 1 ? 3 : 6))),
    named.length ? [] : Promise.all((sport.internationals ?? []).map(async (path) => readBoard(await board(path, "", true).catch(() => ({})), feeds[0].kind)).concat(sport.title === "Football" && !named.length ? readFeed({ path: "soccer/fifa.friendly", kind: "goals" }, day, 10).then((m) => m.filter(followed)) : [])),
  ]);
  // National teams meet only a few times a year, so their results stay up for longer.
  const recent = nations.flat().filter((m) => m.from <= addDays(day, 7) && m.to >= addDays(day, -75));
  const fair = clubs.flatMap((list) => take(order(list, day, sport.best), feeds.length > 1 ? 6 : 14)); // no league or tour fills the whole row
  if (!recent.length) return take(order(fair, day, sport.best), 12);
  const ids = new Set(recent.map((m) => m.id));
  return [...take(order(clubs.flat().filter((m) => !ids.has(m.id)), day, sport.best), 8, 2), ...take(order(unique(recent), day).sort((a, b) => followed(b) - followed(a)).slice(0, 6), 6, 1)];
}

/** Every card for a topic, or none if it isn't about a sport. `day` is the visitor's own date. */
export async function sportMatches(keyword: string, day: string): Promise<{ title: string; matches: Match[] } | null> {
  const title = sportOf(keyword);
  if (!title) return null;
  if (title === "Cricket") return { title, matches: await cricketMatches(keyword, day) };
  if (title === "Sports") {
    const some = await Promise.all(["cricket", "football", "basketball", "tennis"].map((k) => sportMatches(k, day).then((r) => r?.matches.slice(0, 3) ?? []).catch(() => [])));
    return { title, matches: some.flat() };
  }
  return { title, matches: await readSport(SPORTS.find((s) => s.title === title)!, keyword, day) };
}
