import { dates, plain } from "./cricket.ts";
import { countryOf, flagOf } from "./flags.ts";
import type { Match, Side } from "./types.ts";

// Field hockey, kabaddi and badminton have no open score service, but volunteers keep their results on Wikipedia.

const link = (page: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`;
/** "{{fh-rt|GER}}" -> "Germany"; "[[Dabang Delhi K.C.]]" -> "Dabang Delhi K.C." */
const teamName = (text: string, women: boolean) => {
  const code = text.match(/\{\{\s*[\w -]+\|\s*([A-Z]{3})\b/)?.[1];
  return code ? `${countryOf(code)}${women ? " Women" : ""}` : plain(text);
};

/** One box per match, with a line for each fact. */
export function readBoxes(wiki: string, page: string): Match[] {
  const women = /women/i.test(page);
  const pageYear = Number(page.match(/\b20\d\d\b/)?.[0]);
  const competition = page.replace(/^(\d{4}\S*) (?:Men's|Women's) /, "").replace(/^\d{4}\S* /, "").replace(/^.* at the \d{4} (.+?) – .*$/, "$1");
  return wiki.split(/\{\{\s*(?=(?:field ?hockey ?box|kabaddi ?result|kabaddi ?box)\b)/i).slice(1).flatMap((box, i): Match[] => {
    const field = (name: string) => {
      const value = box.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=[ \\t]*(.*)$`, "m"))?.[1].trim() ?? "";
      // The last line can also close the box itself: "Dublin}}" -> "Dublin".
      return value.split("}}").length > value.split("{{").length ? value.replace(/\}\}(?![\s\S]*\}\})[\s\S]*$/, "") : value;
    };
    const day = plain(field("date"));
    const when = dates(day, () => Number(day.match(/\b20\d\d\b/)?.[0] ?? pageYear));
    const names = [teamName(field("team1"), women), teamName(field("team2"), women)];
    const score = plain(field("score")).match(/^(\d+)\s*[–-]\s*(\d+)(.*)$/);
    if (!when || !names[0] || !names[1] || !score) return [];
    const [a, b] = [Number(score[1]), Number(score[2])];
    // After a draw some matches are settled by penalties, written as "4–3" on their own line.
    const extra = [field("penaltyscore"), field("shootoutscore"), field("penalties"), field("tiebreak")].map(plain).find((t) => /\d\s*[–-]\s*\d/.test(t))?.match(/(\d+)\s*[–-]\s*(\d+)/);
    const [x, y] = extra ? [Number(extra[1]), Number(extra[2])] : [0, 0];
    const winner = a !== b ? (a > b ? 0 : 1) : x !== y ? (x > y ? 0 : 1) : -1;
    const tie = /^field/i.test(box) ? "shoot-out" : "tie-break";
    const lines = (n: number): [string, string][] => {
      const goals = field(`goals${n}`).split(/<br\s*\/?>/i).map((g) => [plain(g), [...g.matchAll(/\|(\d+)(?=[|}])/g)].map((m) => `${m[1]}'`).join(" ")].filter(Boolean).join(" ")).filter((g) => /\p{L}/u.test(g));
      const best = (name: string) => plain(field(`${name}${n}`).split(/<br\s*\/?>/i)[0]);
      return [["Goals", goals.join(", ")], ["Raid", best("raid")], ["Tackle", best("tackle")]].filter((f) => f[1]) as [string, string][];
    };
    const sides = names.map((name, n): Side => ({ name, score: score[n + 1], detail: extra ? `${extra[n + 1]} in the ${tie}` : undefined, won: winner < 0 ? undefined : winner === n, facts: lines(n + 1) }));
    const report = field("report").match(/https?:\/\/[^\s\]|]+/)?.[0];
    return [{
      id: `${page}:${i}`, state: "done", international: names.every((n) => flagOf(n)), competition, sides, ground: plain(field("stadium") || field("venue")), ...when,
      result: winner < 0 ? "Draw" : a === b ? `${names[winner]} won the ${tie}` : `${names[winner]} won ${Math.max(a, b)}–${Math.min(a, b)}`, url: report?.startsWith("https") ? report : link(page), source: "Wikipedia",
    }];
  });
}

/** Badminton finals are drawn as a bracket: semi-finals on the left, final on the right. */
export function readBadminton(wiki: string, page: string): Match[] {
  const year = Number(page.match(/\b20\d\d\b/)?.[0]);
  const info = (name: string) => wiki.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=[ \\t]*(.*)$`, "m"))?.[1] ?? "";
  const when = dates(plain(info("dates") || info("date")), () => year);
  if (!when) return [];
  return wiki.split(/\{\{\s*(?=4TeamBracket)/i).slice(1).flatMap((bracket, n): Match[] => {
    const before = wiki.split(/\{\{\s*(?=4TeamBracket)/i).slice(0, n + 1).join("");
    const event = [...before.matchAll(/^==+\s*((?:Men|Women|Mixed)[^=]*?)\s*==+/gm)].at(-1)?.[1] ?? "";
    const field = (name: string) => bracket.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=[ \\t]*(.*)$`, "m"))?.[1] ?? "";
    return [["RD2", 1, "final"], ["RD1", 1, "semi-final"], ["RD1", 3, "semi-final"]].flatMap(([round, first, label]): Match[] => {
      const sides = [0, 1].map((i): Side & { sets: number[] } => {
        const at = Number(first) + i;
        const who = field(`${round}-team${at}`);
        const sets = [1, 2, 3].map((s) => plain(field(`${round}-score${at}-${s}`))).filter((s) => /^\d+/.test(s)).map((s) => parseInt(s));
        return { name: who.split(/<br\s*\/?>/i).map(plain).filter(Boolean).join(" / "), flag: flagOf(who.match(/flagicon\s*\|\s*([A-Z]{3})/i)?.[1] ?? ""), score: sets.join(" ") || undefined, sets };
      });
      const [a, b] = sides;
      if (!a.name || !b.name || !a.score || !b.score || label === "") return [];
      const games = a.sets.filter((s, i) => s > (b.sets[i] ?? 0)).length;
      const winner = games > a.sets.length / 2 ? 0 : 1;
      return [{
        id: `${page}:${n}:${round}:${first}`, state: "done", international: true, competition: `${page.replace(/^\d{4} /, "")}, ${event.toLowerCase()} ${label}`.replace(/, +/, ", "),
        sides: sides.map(({ sets, ...side }, i) => ({ ...side, won: sets.length ? i === winner : undefined })), ground: plain(info("venue")), from: label === "final" ? when.to : when.from, to: when.to,
        result: `${sides[winner].name} won`, url: link(page), source: "Wikipedia",
      }];
    });
  });
}
