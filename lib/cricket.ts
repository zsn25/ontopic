import { cached, fetchJson } from "./http.ts";
import type { Match, Side } from "./types.ts";

// Today's cricket. Wikipedia's season pages say which matches there are, with the best batter and bowler,
// and ESPN's public scoreboard adds the score of every match, live ones too. Neither needs a key.

const COUNTRIES: Record<string, string> = {
  AFG: "Afghanistan", AUS: "Australia", BAN: "Bangladesh", ENG: "England", IND: "India", IRE: "Ireland", NZ: "New Zealand", NZL: "New Zealand", PAK: "Pakistan",
  SA: "South Africa", RSA: "South Africa", SL: "Sri Lanka", SRI: "Sri Lanka", WIN: "West Indies", WI: "West Indies", ZIM: "Zimbabwe",
  CAN: "Canada", DEN: "Denmark", HK: "Hong Kong", ITA: "Italy", JER: "Jersey", KEN: "Kenya", KUW: "Kuwait", NAM: "Namibia", NED: "Netherlands", NEP: "Nepal",
  OMA: "Oman", PNG: "Papua New Guinea", QAT: "Qatar", SCO: "Scotland", THA: "Thailand", UAE: "United Arab Emirates", UGA: "Uganda", USA: "United States",
};
// Some league pages use short codes for their teams.
const CLUBS: Record<string, string> = {
  AA: "Auckland Aces", CS: "Central Stags", CK: "Canterbury Kings", ND: "Northern Brave", NB: "Northern Brave", OV: "Otago Volts", WF: "Wellington Firebirds",
  RCBW: "Royal Challengers Bengaluru", GGW: "Gujarat Giants", MIW: "Mumbai Indians", DCW: "Delhi Capitals", UPW: "UP Warriorz",
};
const BIG = new Set(Object.values(COUNTRIES).slice(0, 16)); // the 12 full members of the ICC

/** The most followed leagues first. `page` gets the season ("2026–27") and the year ("2027"). */
const LEAGUES: { name: string; words: RegExp; page: (season: string, year: number) => string }[] = [
  { name: "IPL", words: /\bipl\b|indian premier league/i, page: (_, y) => `${y} Indian Premier League` },
  { name: "WPL", words: /\bwpl\b|women'?s premier league/i, page: (_, y) => `${y} Women's Premier League (cricket)` },
  { name: "Big Bash League", words: /\bbbl\b|big bash/i, page: (s) => `${s} Big Bash League season` },
  { name: "Women's Big Bash", words: /\bwbbl\b/i, page: (s) => `${s} Women's Big Bash League season` },
  { name: "SA20", words: /\bsa20\b/i, page: (_, y) => `${y} SA20` },
  { name: "PSL", words: /\bpsl\b|pakistan super league/i, page: (_, y) => `${y} Pakistan Super League` },
  { name: "The Hundred", words: /\bthe hundred\b/i, page: (_, y) => `${y} The Hundred season` },
  { name: "CPL", words: /\bcpl\b|caribbean premier league/i, page: (_, y) => `${y} Caribbean Premier League` },
  { name: "Ranji Trophy", words: /\branji\b/i, page: (s) => `${s} Ranji Trophy` },
  { name: "Vijay Hazare Trophy", words: /\bvijay hazare\b/i, page: (s) => `${s} Vijay Hazare Trophy` },
  { name: "Syed Mushtaq Ali Trophy", words: /\bmushtaq ali\b/i, page: (s) => `${s} Syed Mushtaq Ali Trophy` },
  { name: "T20 Blast", words: /\bt20 blast\b/i, page: (_, y) => `${y} T20 Blast` },
  { name: "Super Smash", words: /\bsuper smash\b/i, page: (s) => `${s} Super Smash (men's cricket)` },
];

export const isCricket = (keyword: string) => /\bcricket\b/i.test(keyword) || LEAGUES.some((l) => l.words.test(keyword));

/** "BBL" is also a barrel of oil, and "cricket" an insect. Real cricket posts nearly always use one of these words too. */
export const isCricketTalk = (text: string) =>
  /\b(wickets?|innings|batt(?:er|ers|ing|sman)|bowl(?:s|ed|er|ers|ing)|test (?:match|series|cricket)|t20i?s?|odis?|umpires?|crease|stumps|ashes|captain|squad|bcci|icc|ipl|big bash|scorers?|match(?:es)?|series|spinner|pacer|all-?rounder|world cup)\b/i.test(text);

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

/** "26–30 December" or "30 December – 3 January 2027" -> first and last day. */
export function dates(text: string, yearOf: (month: number) => number): { from: string; to: string } | null {
  const start = text.match(/\{\{\s*start date\s*\|(\d{4})\|(\d+)\|(\d+)/i);
  if (start) { const day = iso(+start[1], +start[2] - 1, +start[3]); return { from: day, to: day }; }
  const m = text.match(/(\d{1,2})\s*([A-Z][a-z]+)?(?:\s*(?:\d{4})?\s*(?:–|-|&ndash;|to)\s*(\d{1,2})\s*([A-Z][a-z]+)?)?/);
  if (!m) return null;
  const last = MONTHS.indexOf((m[4] ?? m[2] ?? "").toLowerCase());
  const first = m[2] ? MONTHS.indexOf(m[2].toLowerCase()) : last;
  if (first < 0 || last < 0) return null;
  return { from: iso(yearOf(first), first, +m[1]), to: iso(yearOf(last), last, +(m[3] ?? m[1])) };
}

/** Wikipedia's markup as plain words: "[[Hagley Oval|Hagley]] (H)" -> "Hagley". */
export function plain(wiki: string): string {
  return wiki
    .replace(/<!--[\s\S]*?-->|<ref[\s\S]*?(?:<\/ref>|\/>)|<[^>]*>/g, "")
    .replace(/\{\{\s*cr\w*(?:-rt)?\s*\|\s*([A-Z]+)[^}]*\}\}/g, (_, code: string) => COUNTRIES[code] ?? code)
    .replace(/\{\{\s*cr-\w+\s*\|\s*(\w+)[^}]*\}\}/g, (_, code: string) => CLUBS[code.toUpperCase()] ?? "")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\S+\s*([^\]]*)\]/g, "$1")
    .replace(/'{2,}|\(H\)|&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();
}

const scorecard = (text: string) => text.match(/https?:\/\/(?:www\.)?(?:espn)?cricinfo\.com\/[^\s\]|]+/)?.[0].replace(/^http:/, "https:") ?? null;
const FORMATS: Record<string, string> = { Test: "Test", ODI: "ODI", T20I: "T20I", WTest: "Test", WODI: "ODI", WT20I: "T20I" };
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** Internationals are tables: number, date, (two teams,) ground, result. A tour's teams are in its heading. */
export function readTours(wiki: string, page: string, yearOf: (month: number) => number): Match[] {
  const found: Match[] = [];
  for (const section of wiki.split(/^===(?!=)/m).slice(1)) {
    const heading = plain(section.slice(0, section.indexOf("===")));
    const tour = heading.match(/^(.+?) (?:in|against) (?:the )?(.+?)(?: in .+)?$/);
    const women = /\bwomen\b|women's/i.test(heading);
    const name = (team: string) => `${team.replace(/ women$/i, "").trim()}${women ? " Women" : ""}`;
    let played: Record<string, number> = {};
    for (const row of section.split(/^\|-.*$/m)) {
      const cells = row.replace(/^\s*\|(?![}|])/, "").split("||").map((c) => c.trim());
      const format = cells[0].match(/\b(W?Test|W?ODI|W?T20I)\b/)?.[1];
      const when = cells.length >= 4 && format ? dates(cells[1], yearOf) : null;
      if (!when || !format) continue;
      const listed = cells.length >= 6; // tournaments name both teams in the row
      const teams = listed ? [plain(cells[2]), plain(cells[3])] : tour ? [tour[2], tour[1]] : null;
      if (!teams || !teams[0] || !teams[1]) continue;
      played = { ...played, [format]: (played[format] ?? 0) + 1 };
      const result = plain(cells[cells.length - 1].replace(/\|\}[\s\S]*/, ""));
      found.push({
        id: scorecard(cells[0]) ?? `${heading}:${format}:${played[format]}`,
        international: true,
        competition: listed ? heading.replace(/ \(.*\)$/, "") : `${ordinal(played[format])} ${FORMATS[format]}`,
        sides: [{ name: name(teams[0]) }, { name: name(teams[1]) }],
        ground: plain(cells[cells.length - 2]),
        ...when,
        result: result ? result.replace(/^(.+?)(?: Women)? (by .+)$/, (_, team: string, how: string) => `${name(team)} won ${how}`) : null,
        url: scorecard(cells[0]) ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`,
      });
    }
  }
  return found;
}

const runsOf = (best?: string) => Number(best?.match(/(\d+)\*?\s*\(/)?.[1] ?? -1);
const wicketsOf = (best?: string) => Number(best?.match(/(\d+)\/\d+/)?.[1] ?? 0) * 1000 - Number(best?.match(/\d+\/(\d+)/)?.[1] ?? 0);
const first = (list: string) => plain(list.split(/<br\s*\/?>/i)[0]); // sometimes two players share the honour
const best = (all: string[], value: (s: string) => number) => all.filter(Boolean).sort((a, b) => value(b) - value(a))[0];

/** A small scorecard from a match box: both teams' scores, best batter and best bowler. */
function readSides(field: (name: string) => string): [Side, Side] {
  const innings = (n: number) => [
    { score: plain(field(`score${n}`)), bat: first(field(`runs${n}`)), against: first(field(`wickets${n}`)) },
    ...[1, 2].map((i) => ({ score: plain(field(`score-team${n}-inns${i}`)), bat: first(field(`runs-team${n}-inns${i}`)), against: first(field(`wickets-team${n}-inns${i}`)) })),
  ].filter((i) => i.score);
  const both = [innings(1), innings(2)];
  return [0, 1].map((n): Side => ({
    name: plain(field(`team${n + 1}`)),
    // Two innings are written as "228 & 346"; overs only matter in the short formats.
    score: both[n].length > 1 ? both[n].map((i) => i.score.replace(/\s*\(.*/, "")).join(" & ") : both[n][0]?.score,
    bat: best(both[n].map((i) => i.bat), runsOf),
    bowl: best(both[1 - n].map((i) => i.against), wicketsOf)?.replace(/\s*\([\d.]+ overs?\)/, ""),
  })) as [Side, Side];
}

/** ESPNcricinfo's number for a match, which both kinds of page use in their links. */
const matchNumber = (url: string) => url.match(/\d{6,}(?=\D*$)/)?.[0] ?? url;

/** Leagues and tours use one box per match, with a line for each fact. */
export function readLeague(wiki: string, page: string, league: string, pageYear = 0): Match[] {
  return wiki.split(/\{\{\s*(?:single|two)-innings cricket match\s*(?=\n|\|)/i).slice(1).flatMap((box): Match[] => {
    const field = (name: string) => box.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=[ \\t]*(.*)$`, "m"))?.[1] ?? "";
    const date = /start date/i.test(field("date")) ? field("date") : plain(field("date"));
    const year = Number(date.match(/\b20\d\d\b/)?.[0] ?? pageYear);
    const when = year ? dates(date, (month) => (month >= 10 && /january/i.test(date) ? year - 1 : year)) : null;
    const sides = readSides(field);
    if (!when || !sides[0].name || !sides[1].name) return [];
    const link = scorecard(field("report"));
    return [{
      id: link ?? `${league}:${when.from}:${sides[0].name}`, international: false, competition: league, sides, ground: plain(field("venue")), ...when,
      result: plain(field("result")) || null, url: link ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`,
    }];
  });
}

/** The text of several Wikipedia pages, in one request. Pages that don't exist are left out. */
export async function readPages(titles: string[]): Promise<{ title: string; wiki: string }[]> {
  type Result = { query: { pages: { title: string; revisions?: { slots: { main: { content: string } } }[] }[] } };
  const params = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1", format: "json", formatversion: "2", titles: titles.join("|") });
  const { query } = await fetchJson<Result>(`https://en.wikipedia.org/w/api.php?${params}`);
  return query.pages.flatMap((p) => (p.revisions ? { title: p.title, wiki: p.revisions[0].slots.main.content } : []));
}

/** Which page tells the whole story of a tour: match link -> page title. */
function tourPages(wiki: string): Map<string, string> {
  return new Map(wiki.split(/^===(?!=)/m).flatMap((section) => {
    const page = section.match(/\{\{\s*main\s*\|\s*([^|}]+)/i)?.[1].trim();
    return page ? [...section.matchAll(/https?:\/\/(?:www\.)?(?:espn)?cricinfo\.com\/[^\s\]|]+/g)].map((m): [string, string] => [m[0].replace(/^http:/, "https:"), page]) : [];
  }));
}

/** Every match we can find around this day. One request for all pages; saved for 10 minutes. */
async function allMatches(day: string): Promise<{ matches: Match[]; tours: Map<string, string> }> {
  const year = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 8 ? year : year - 1; // southern seasons run from about September to March
  const season = `${start}–${String(start + 1).slice(2)}`;
  const pages = new Map<string, (wiki: string, page: string) => Match[]>([
    [`International cricket in ${season}`, (w, p) => readTours(w, p, (month) => (month >= 7 ? start : start + 1))],
    [`International cricket in ${year}`, (w, p) => readTours(w, p, () => year)],
  ]);
  // A league named after next year can start this December, so look at both.
  for (const l of LEAGUES) for (const y of [year, year + 1]) pages.set(l.page(season, y), (w, p) => readLeague(w, p, l.name, y));

  const { value } = await cached(`cricket:${season}:${year}`, 10 * 60 * 1000, async () => {
    const found = await readPages([...pages.keys()]);
    return { matches: found.flatMap((p) => pages.get(p.title)?.(p.wiki, p.title) ?? []), tours: new Map(found.flatMap((p) => [...tourPages(p.wiki)])) };
  });
  return value;
}

/** The season page has only results. Each tour's own page has the scores, so read those for matches around this day. */
async function addScores(matches: Match[], tours: Map<string, string>): Promise<Match[]> {
  const pages = [...new Set(matches.flatMap((m) => tours.get(m.id) ?? []))].slice(0, 20);
  if (!pages.length) return matches;
  const boxes = (await cached(`cricket-scores:${pages.join("|")}`, 5 * 60 * 1000, async () => (await readPages(pages)).flatMap((p) => readLeague(p.wiki, p.title, "tour")))).value;
  const byNumber = new Map(boxes.map((b) => [matchNumber(b.url), b]));
  return matches.map((m) => {
    const box = byNumber.get(matchNumber(m.url));
    if (!box) return m;
    const sides = m.sides.map((side) => {
      const same = box.sides.find((s) => s.name === side.name.replace(/ Women$/, ""));
      return same ? { ...same, name: side.name } : side;
    }) as [Side, Side];
    return { ...m, sides, result: m.result ?? box.result };
  });
}

/** Big internationals, then other internationals, then leagues in the order above, then smaller leagues. */
function rank(m: Match): number {
  if (!m.international) { const league = LEAGUES.findIndex((l) => l.name === m.competition); return league < 0 ? 40 : 10 + league; }
  const big = m.sides.filter((s) => BIG.has(s.name.replace(/ Women$/, ""))).length;
  return 2 - big;
}

/** Today's matches, then yesterday's results, then tomorrow. */
export function pick(matches: Match[], day: string, max = 10): Match[] {
  const noScore = (m: Match) => (m.sides.some((s) => s.score) ? 0 : 1);
  const sorted = (test: (m: Match) => boolean) => matches.filter(test).sort((a, b) => rank(a) - rank(b) || noScore(a) - noScore(b) || a.from.localeCompare(b.from));
  const today = sorted((m) => m.from <= day && m.to >= day);
  const before = sorted((m) => m.to === addDays(day, -1) && m.result !== null);
  const next = sorted((m) => m.from === addDays(day, 1));
  return [...today, ...before, ...next].slice(0, max);
}

/** "IPL" shows only the IPL; "India cricket" shows only India; "cricket" shows everything. */
export function about(matches: Match[], keyword: string): Match[] {
  const league = LEAGUES.find((l) => l.words.test(keyword));
  if (league) return matches.filter((m) => m.competition === league.name);
  const words = keyword.toLowerCase();
  const teams = [...new Set(matches.flatMap((m) => m.sides.map((s) => s.name)))].filter((t) => words.includes(t.toLowerCase().replace(/ women$/, "")));
  return teams.length ? matches.filter((m) => m.sides.some((s) => teams.includes(s.name))) : matches;
}

const LEAGUE_ON_ESPN: [RegExp, string][] = [[/^new zealand (domestic|cricket women's) twenty20/i, "Super Smash"], [/^indian premier league/i, "IPL"], [/^women's premier league/i, "WPL"], [/^women's big bash/i, "Women's Big Bash"]];

type EspnCricket = {
  id: string; date: string; title?: string; location?: string; link?: string; class?: { internationalClassId?: string };
  fullStatus?: { longSummary?: string; summary?: string; type?: { state?: string; description?: string } };
  competitors?: { displayName: string; score?: string; winner?: boolean }[];
};
type EspnHeader = { sports?: { leagues?: { name: string; events?: EspnCricket[] }[] }[] };

/** Reads "189/4 (19/20 ov, target 189)" as 189/4 after 19 overs. */
export function readEspnCricket(data: EspnHeader): Match[] {
  return (data.sports ?? []).flatMap((s) => s.leagues ?? []).flatMap((league) => (league.events ?? []).flatMap((e): Match[] => {
    const both = e.competitors ?? [];
    const state = ({ pre: "next", in: "live", post: "done" } as const)[e.fullStatus?.type?.state ?? ""];
    if (both.length !== 2 || !state || !e.link) return [];
    const international = !["", "0"].includes(e.class?.internationalClassId ?? "");
    const known = LEAGUE_ON_ESPN.find(([name]) => name.test(league.name))?.[1] ?? LEAGUES.find((l) => l.words.test(league.name))?.name;
    const winner = both.find((c) => c.winner)?.displayName;
    const said = (e.fullStatus?.longSummary || e.fullStatus?.summary || "").replace(/\s*\(with [^)]*remaining\)/, "").trim();
    const story = (state === "done" && winner ? said.replace(/^.*?(?= won )/, winner) : said) || null; // "CD-W won by 60 runs" is hard to read
    const from = e.date.slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    return [{
      id: e.link, international, competition: international ? (e.title ?? league.name).replace(/ \(.*\)$/, "") : known ?? league.name.replace(/ 20\d\d(\/\d+)?$/, ""),
      sides: both.map((c) => ({
        name: c.displayName, score: c.score?.replace(/ \(.*/, "") || undefined, won: state === "done" && both.some((x) => x.winner) ? Boolean(c.winner) : undefined,
        detail: c.score?.match(/\(([\d.]+)(?:\/[\d.]+)? ov/)?.[1].replace(/$/, " overs"),
      })),
      ground: e.location ?? "", from, to: state === "live" && from < today ? today : from, start: e.date, state,
      clock: state === "live" ? story ?? undefined : undefined, result: state === "done" ? story ?? e.fullStatus?.type?.description ?? null : null, url: e.link, source: "ESPN",
    }];
  }));
}
const espnNumber = (url: string) => url.match(/\/(?:scorecard|game|live|report|preview)[\w-]*\/(\d{5,})/)?.[1] ?? matchNumber(url);

async function espnCricket(): Promise<Match[]> {
  const url = "https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=cricket&region=in&lang=en&tz=Asia/Kolkata";
  return (await cached(url, 60 * 1000, async () => readEspnCricket(await fetchJson<EspnHeader>(url)))).value;
}

/** ESPN knows the score right now; Wikipedia knows the best players and which days a Test is played. */
export function merge(wikipedia: Match[], espn: Match[]): Match[] {
  const now = new Map(espn.map((m) => [espnNumber(m.url), m]));
  const both = wikipedia.map((m) => {
    const fresh = now.get(matchNumber(m.url));
    if (!fresh) return m;
    now.delete(matchNumber(m.url));
    const sides = m.sides.map((side, i) => {
      const country = (name: string) => name.replace(/ Women$/, "");
      const same = fresh.sides.find((s) => country(s.name) === country(side.name)) ?? fresh.sides[i];
      return { ...side, score: same.score ?? side.score, detail: same.detail, won: same.won };
    });
    return { ...m, sides, state: fresh.state, start: fresh.start, clock: fresh.clock, result: fresh.state === "done" ? m.result ?? fresh.result : null, url: fresh.url };
  });
  return [...both, ...now.values()];
}

/** People come for scores: once there are enough, leave out matches that should have one and don't. */
function onlyUseful(matches: Match[], day: string): Match[] {
  const scored = matches.filter((m) => m.sides.some((s) => s.score) && m.from <= day);
  const next = matches.filter((m) => m.state === "next" || (!m.state && m.from > day)).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  return scored.length >= 4 ? [...scored, ...next] : matches;
}

export async function cricketMatches(keyword: string, day: string): Promise<Match[]> {
  const { matches, tours } = await allMatches(day);
  const chosen = pick(about(matches, keyword), day);
  const [scored, live] = await Promise.all([addScores(chosen, tours).catch(() => chosen), espnCricket().catch(() => [])]); // the matches are still useful without scores
  const all = about(merge(scored, live), keyword);
  const shown = pick(onlyUseful(all, day), day, 14);
  if (shown.length >= 6) return shown;
  // Out of season, show how the last one ended: the newest results of this league or team.
  const older = about(matches, keyword).filter((m) => m.to < day && m.result && m.sides.every((s) => s.score) && !shown.some((s) => s.id === m.id)).sort((a, b) => b.to.localeCompare(a.to));
  return [...shown, ...older.slice(0, 8 - shown.length)];
}
