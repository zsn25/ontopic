import { cached, fetchJson } from "./http.ts";
import type { Match, Side } from "./types.ts";

// Today's cricket, from Wikipedia's season pages. They are open to use, need no key, and volunteers
// update them after each match with the result and a link to the ESPNcricinfo scorecard.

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
    .replace(/\{\{\s*cr\w*\s*\|\s*([A-Z]+)[^}]*\}\}/g, (_, code: string) => COUNTRIES[code] ?? code)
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

/** Leagues use one box per match, with a line for each fact. */
export function readLeague(wiki: string, page: string, league: string, pageYear = 0): Match[] {
  return wiki.split(/\{\{\s*(?:single|two)-innings cricket match\s*(?=\n|\|)/i).slice(1).flatMap((box): Match[] => {
    const field = (name: string) => box.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=[ \\t]*(.*)$`, "m"))?.[1] ?? "";
    const year = Number(field("date").match(/\b20\d\d\b/)?.[0] ?? pageYear);
    const when = year ? dates(field("date"), () => year) : null;
    const side = (n: 1 | 2): Side => ({ name: plain(field(`team${n}`)), score: plain(field(`score${n}`)) || undefined });
    const sides: [Side, Side] = [side(1), side(2)];
    if (!when || !sides[0].name || !sides[1].name) return [];
    const link = scorecard(field("report"));
    return [{
      id: link ?? `${league}:${when.from}:${sides[0].name}`, international: false, competition: league, sides, ground: plain(field("venue")), ...when,
      result: plain(field("result")) || null, url: link ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`,
    }];
  });
}

/** Every match we can find around this day. One request for all pages; saved for 10 minutes. */
async function allMatches(day: string): Promise<Match[]> {
  const year = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 8 ? year : year - 1; // southern seasons run from about September to March
  const season = `${start}–${String(start + 1).slice(2)}`;
  const pages = new Map<string, (wiki: string, page: string) => Match[]>([
    [`International cricket in ${season}`, (w, p) => readTours(w, p, (month) => (month >= 7 ? start : start + 1))],
    [`International cricket in ${year}`, (w, p) => readTours(w, p, () => year)],
  ]);
  // A league named after next year can start this December, so look at both.
  for (const l of LEAGUES) for (const y of [year, year + 1]) pages.set(l.page(season, y), (w, p) => readLeague(w, p, l.name, y));

  type Result = { query: { pages: { title: string; revisions?: { slots: { main: { content: string } } }[] }[] } };
  const { value } = await cached(`cricket:${season}:${year}`, 10 * 60 * 1000, async () => {
    const params = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", format: "json", formatversion: "2", titles: [...pages.keys()].join("|") });
    const { query } = await fetchJson<Result>(`https://en.wikipedia.org/w/api.php?${params}`);
    return query.pages.flatMap((p) => (p.revisions ? pages.get(p.title)?.(p.revisions[0].slots.main.content, p.title) ?? [] : []));
  });
  return value;
}

/** Big internationals, then other internationals, then leagues in the order above. */
function rank(m: Match): number {
  if (!m.international) return 10 + LEAGUES.findIndex((l) => l.name === m.competition);
  const big = m.sides.filter((s) => BIG.has(s.name.replace(/ Women$/, ""))).length;
  return 2 - big;
}

/** Today's matches, then yesterday's results, then tomorrow. */
export function pick(matches: Match[], day: string, max = 10): Match[] {
  const sorted = (test: (m: Match) => boolean) => matches.filter(test).sort((a, b) => rank(a) - rank(b) || a.from.localeCompare(b.from));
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

export const cricketMatches = async (keyword: string, day: string) => pick(about(await allMatches(day), keyword), day);
