import { flagOf } from "./flags.ts";
import type { Match, Side } from "./types.ts";

// Reads the scoreboards behind espn.com. They are public and need no key, but ESPN doesn't document them,
// so anything missing is skipped instead of guessed.

type Flag = { href?: string; alt?: string };
type Competitor = {
  order?: number; homeAway?: string; winner?: boolean; score?: string; shootoutScore?: number;
  linescores?: { value?: number }[];
  team?: { id?: string; displayName?: string; abbreviation?: string; color?: string };
  athlete?: { displayName?: string; flag?: Flag };
  leaders?: { name: string; leaders?: { displayValue?: string; athlete?: { displayName?: string } }[] }[];
};
type Status = { period?: number; type?: { state?: string; completed?: boolean; name?: string; detail?: string; shortDetail?: string } };
type Goal = { scoringPlay?: boolean; ownGoal?: boolean; shootout?: boolean; clock?: { displayValue?: string }; team?: { id?: string }; athletesInvolved?: { shortName?: string; displayName?: string }[] };
type Competition = {
  id: string; date?: string; startDate?: string; endDate?: string; type?: { abbreviation?: string; text?: string }; altGameNote?: string; round?: { displayName?: string }; details?: Goal[];
  status?: Status; venue?: { fullName?: string }; competitors?: Competitor[];
};
export type EspnEvent = {
  id: string; date: string; name: string; status?: Status; links?: { href?: string }[]; venue?: { displayName?: string }; circuit?: { fullName?: string };
  competitions?: Competition[]; groupings?: { grouping?: { displayName?: string }; competitions?: Competition[] }[];
};
export type Board = { leagues?: { name?: string; abbreviation?: string }[]; events?: EspnEvent[] };
export type Kind = "goals" | "points" | "race" | "golf" | "tennis" | "fights";

const STATES: Record<string, Match["state"]> = { pre: "next", in: "live", post: "done" };
/** A match that was put off or stopped has no result, so it isn't shown. */
function stateOf(status?: Status): Match["state"] | null {
  const type = status?.type;
  if (!type?.state || /POSTPONED|CANCEL|ABANDON|SUSPEND|WALKOVER|BYE/i.test(type.name ?? "")) return null;
  if (type.state === "post" && type.completed === false) return null;
  return STATES[type.state] ?? null;
}
const common = (event: EspnEvent, c: Competition | undefined, state: Match["state"]) => {
  const start = c?.startDate ?? c?.date ?? event.date;
  const day = new Date(start).toISOString().slice(0, 10);
  return { id: `espn:${event.id}:${c?.id ?? ""}`, state, start, from: day, to: day, url: event.links?.[0]?.href ?? "https://www.espn.com", source: "ESPN" as const };
};
const flagFrom = (flag?: Flag) => flagOf(flag?.alt ?? "") ?? flagOf((flag?.href?.match(/(\w{3})\.png/)?.[1] ?? "").toUpperCase());
const ORDINALS = ["1st", "2nd", "3rd"];

function teams(event: EspnEvent, kind: "goals" | "points", league: string): Match[] {
  const c = event.competitions?.[0];
  const state = stateOf(c?.status ?? event.status);
  const both = [...(c?.competitors ?? [])].sort((a) => (a.homeAway === "home" ? -1 : 1));
  if (!c || !state || both.length !== 2 || both.some((t) => !t.team?.displayName || /^TB[DC]$/i.test(t.team.displayName))) return [];
  const started = state !== "next";
  if (started && both.some((t) => t.score === undefined || t.score === "")) return [];
  const sides = both.map((t): Side => {
    const goals = (c.details ?? []).filter((d) => d.scoringPlay && !d.shootout && d.team?.id === t.team!.id && d.athletesInvolved?.[0])
      .map((d) => `${d.athletesInvolved![0].shortName ?? d.athletesInvolved![0].displayName} ${d.clock?.displayValue ?? ""}${d.ownGoal ? " (own goal)" : ""}`.trim());
    const top = started ? t.leaders?.find((l) => l.name === "points")?.leaders?.[0] : undefined;
    return {
      name: t.team!.displayName!, short: t.team!.abbreviation, color: /^[0-9a-f]{6}$/i.test(t.team!.color ?? "") ? `#${t.team!.color}` : undefined,
      score: started ? t.score : undefined,
      detail: t.shootoutScore !== undefined ? `${t.shootoutScore} on penalties` : undefined,
      facts: goals.length ? [["Goals", goals.join(", ")]] : top?.athlete?.displayName && kind === "points" ? [["Best", `${top.athlete.displayName} ${top.displayValue} points`]] : undefined,
    };
  });
  const [a, b] = both.map((t) => Number(t.score) + (t.shootoutScore ?? 0) / 100);
  const winner = a === b ? both.findIndex((t) => t.winner) : a > b ? 0 : 1;
  const extra = `${c.status?.type?.name ?? ""} ${c.status?.type?.detail ?? ""}`;
  const late = /AET/i.test(extra) ? " after extra time" : /OT\b/.test(extra) ? " after overtime" : "";
  let result: string | null = null;
  if (state === "done") {
    if (both.some((t) => t.shootoutScore !== undefined) && winner >= 0) result = `${sides[winner].name} won on penalties`;
    else if (a === b) result = "Draw";
    else result = kind === "points" ? `${sides[winner].name} won by ${Math.abs(a - b)}${late}` : `${sides[winner].name} won ${sides[winner].score}–${sides[1 - winner].score}${late}`;
  }
  return [{
    ...common(event, c, state), sides: sides.map((s, i) => ({ ...s, won: state === "done" && a !== b ? i === winner : undefined })),
    international: sides.every((s) => flagOf(s.name)),
    competition: c.altGameNote || league, ground: c.venue?.fullName ?? event.venue?.displayName ?? "",
    clock: state === "live" ? c.status?.type?.shortDetail : undefined, result,
  }];
}

/** "Etihad Airways Abu Dhabi Grand Prix" -> "Abu Dhabi Grand Prix". The sponsor comes first. */
export const raceName = (name: string) => name.match(/(?:Abu Dhabi|Las Vegas|São Paulo|Mexico City|Saudi Arabian|United States|Emilia[- ]Romagna|[\p{L}-]+) Grand Prix$/u)?.[0] ?? name;

/** The first three in a race or a golf tournament. */
function podium(event: EspnEvent, kind: "race" | "golf"): Match[] {
  const c = kind === "race" ? event.competitions?.find((x) => x.type?.abbreviation === "Race") ?? (event.competitions?.length === 1 ? event.competitions[0] : undefined) : event.competitions?.[0];
  const state = stateOf(c?.status ?? event.status);
  const first = [...(c?.competitors ?? [])].filter((x) => x.athlete?.displayName).sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).slice(0, 3);
  if (!c || !state) return [];
  if (state === "next") return []; // the order before a race is not a result
  if (first.length < 3) return [];
  // A golf tournament takes days, so it counts on its last one.
  const last = kind === "golf" && c.endDate && state === "done" ? { from: c.endDate.slice(0, 10), to: c.endDate.slice(0, 10), start: undefined } : {};
  return [{
    ...common(event, c, state), ...last, international: true, competition: raceName(event.name), ground: event.circuit?.fullName ?? c.venue?.fullName ?? "",
    sides: first.map((x, i) => ({ name: x.athlete!.displayName!, flag: flagFrom(x.athlete!.flag), score: kind === "golf" ? x.score : ORDINALS[i], won: state === "done" && i === 0 ? true : undefined })),
    clock: state === "live" ? c.status?.type?.shortDetail : undefined, result: state === "done" ? `${first[0].athlete!.displayName} won` : null,
  }];
}

function duels(event: EspnEvent, kind: "tennis" | "fights"): Match[] {
  const all = kind === "tennis"
    ? (event.groupings ?? []).filter((g) => /singles/i.test(g.grouping?.displayName ?? "")).flatMap((g) => (g.competitions ?? []).map((c) => ({ c, about: `${event.name}, ${(c.round?.displayName ?? "").toLowerCase()}`.replace(/, $/, "") })))
    : [...(event.competitions ?? [])].reverse().map((c) => ({ c, about: event.name.split(":")[0] + (c.type?.abbreviation ? `, ${c.type.abbreviation.toLowerCase()}` : "") })); // the main fight is last on the card
  return all.flatMap(({ c, about }): Match[] => {
    const state = stateOf(c.status);
    const both = c.competitors ?? [];
    if (!state || both.length !== 2 || both.some((x) => !x.athlete?.displayName || /^TBD$/i.test(x.athlete.displayName))) return [];
    const winner = both.findIndex((x) => x.winner);
    const sides = both.map((x, i): Side => ({
      name: x.athlete!.displayName!, flag: flagFrom(x.athlete!.flag), won: state === "done" && winner >= 0 ? i === winner : undefined,
      score: state === "next" ? undefined : kind === "tennis" ? x.linescores?.map((s) => s.value ?? 0).join(" ") || undefined : winner === i ? "Won" : undefined,
    }));
    if (state === "done" && kind === "tennis" && !sides.every((s) => s.score)) return [];
    const round = kind === "fights" && c.status?.period ? ` in round ${c.status.period}` : "";
    return [{
      ...common(event, c, state), international: true, competition: about, sides, ground: c.venue?.fullName ?? "",
      clock: state === "live" ? c.status?.type?.shortDetail : undefined, result: state === "done" ? (winner >= 0 ? `${sides[winner].name} won${round}` : "Draw") : null,
    }];
  });
}

export function readBoard(board: Board, kind: Kind): Match[] {
  const league = board.leagues?.length === 1 ? board.leagues[0].abbreviation || board.leagues[0].name || "" : "";
  return (board.events ?? []).flatMap((e) =>
    kind === "goals" || kind === "points" ? teams(e, kind, board.leagues?.[0]?.name && league.length > 5 ? board.leagues[0].name : league) : kind === "race" || kind === "golf" ? podium(e, kind) : duels(e, kind));
}
