"use client";

import { useEffect, useState } from "react";
import { flagOf } from "../lib/flags.ts";
import type { Match, Side } from "../lib/types.ts";

/** A day where the visitor is, as 2026-12-30. */
const localDay = (date = new Date()) => date.toLocaleDateString("en-CA");
const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(day.slice(0, 4) === localDay().slice(0, 4) ? {} : { year: "numeric" }) });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const nameOfDay = (day: string, today: string) => ({ "-1": "Yesterday", "0": "Today", "1": "Tomorrow" })[String(daysBetween(today, day))] ?? shortDay(day);

function when(match: Match, today: string): string {
  if (match.state === "live") return "Live";
  if (match.from !== match.to && match.from <= today && match.to >= today) return `Today, day ${daysBetween(match.from, today) + 1}`; // a Test match
  const start = match.start && match.from === match.to ? new Date(match.start) : null;
  if (match.state === "next" && start) return `${nameOfDay(localDay(start), today)}, ${start.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
  if (match.from !== match.to && daysBetween(match.to, today) > 1) return `${shortDay(match.from)} – ${shortDay(match.to)}`;
  return nameOfDay(start ? localDay(start) : match.to, today);
}

const BADGES = ["bg-pen-1", "bg-pen-2", "bg-pen-3", "bg-pen-4"];
/** Dark letters on a light colour, white letters on a dark one. */
const isLight = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140; };

/** A country's flag, or a club's letters in its own colour. */
function Badge({ side, country }: { side: Side; country: boolean }) {
  const flag = side.flag ?? (country ? flagOf(side.name) : undefined);
  if (flag) return <img src={`/flags/${flag}.webp`} alt="" width={40} height={28} className="h-7 w-10 shrink-0 rounded-md object-cover" />;
  const letters = (side.short ?? side.name.split(/\s+/).map((w) => w[0]).join("")).slice(0, 3).toUpperCase();
  const own = BADGES[[...side.name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % BADGES.length];
  return (
    <span aria-hidden="true" style={side.color ? { background: side.color, color: isLight(side.color) ? "#170f2e" : "#fff" } : undefined}
      className={`flex h-7 w-10 shrink-0 items-center justify-center rounded-md font-head text-xs font-extrabold ring-1 ring-white/25 ${side.color ? "" : `text-ink ${own}`}`}>{letters}</span>
  );
}

function Team({ side, lost, country }: { side: Side; lost: boolean; country: boolean }) {
  const overs = side.detail ?? side.score?.match(/\(([\d.]+ overs?)\)/)?.[1];
  const facts = [...(side.bat ? [["Bat", side.bat]] : []), ...(side.bowl ? [["Bowl", side.bowl]] : []), ...(side.facts ?? [])];
  const score = side.score?.replace(/ \(.*/, "");
  return (
    <span className="block">
      <span className="flex items-center gap-3">
        <Badge side={side} country={country} />
        <span className={`min-w-0 flex-1 font-head text-lg leading-tight font-bold ${lost ? "text-white/75" : ""}`}>{side.name}</span>
        {score && (
          <span className="shrink-0 text-right">
            <span className={`block font-head leading-none font-extrabold tabular-nums ${score.length > 6 ? "text-lg" : "text-2xl"} ${/^\d+( \d+)+$/.test(score) ? "[word-spacing:0.3em]" : ""} ${lost ? "text-white/75" : "text-pen-0"}`}>{score}</span>
            {overs && <span className="block pt-0.5 text-xs text-haze">{overs}</span>}
          </span>
        )}
      </span>
      {facts.length > 0 && (
        <span className="mt-1.5 grid grid-cols-[2.5rem_1fr] gap-x-3 text-sm leading-snug">
          {facts.map(([label, text]) => <span key={label} className="contents"><span className="text-haze">{label}</span><span className="line-clamp-2">{text}</span></span>)}
        </span>
      )}
    </span>
  );
}

const SOURCES = {
  ESPN: { name: "ESPN", url: "https://www.espn.in" },
  Wikipedia: { name: "Wikipedia (CC BY-SA)", url: "https://en.wikipedia.org/wiki/Portal:Sports" },
  TheSportsDB: { name: "TheSportsDB", url: "https://www.thesportsdb.com" },
};

type Found = { topics: string; day: string; title: string; matches: Match[] };

/** Score cards for a sport, before any posts. Shows nothing for other topics. */
export default function Matches({ topics }: { topics: string }) {
  const [found, setFound] = useState<Found | null>(null);
  const live = found?.topics === topics && found.matches.some((m) => m.state === "live");

  useEffect(() => {
    const stop = new AbortController();
    const load = () => {
      const day = localDay();
      fetch(`/api/matches?q=${encodeURIComponent(topics)}&day=${day}`, { signal: stop.signal })
        .then((res) => (res.ok ? res.json() : { matches: [] }))
        .then(({ matches, title = "" }) => setFound((old) => (!matches.length && old?.topics === topics ? old : { topics, day, title, matches })))
        .catch(() => { /* the feed works without it */ });
    };
    if (!live) load();
    // While a match is being played, look again every minute.
    const timer = live ? setInterval(() => { if (!document.hidden) load(); }, 60_000) : undefined;
    return () => { stop.abort(); clearInterval(timer); };
  }, [topics, live]);

  if (!found?.matches.length || found.topics !== topics) return null;
  const { matches, day, title } = found;
  const sources = [...new Set(matches.flatMap((m) => [m.source ?? "Wikipedia", ...(m.sides.some((s) => s.bat || s.bowl) ? ["Wikipedia" as const] : [])]))];
  return (
    <section aria-labelledby="matches" className="mx-auto w-full max-w-[78rem] pt-2 pb-8 sm:pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 px-4 sm:px-6">
        <h2 id="matches" className="font-head text-2xl font-bold sm:text-3xl">{title === "Sports" ? "Latest scores" : `${title} ${["Racing", "Golf", "UFC"].includes(title) ? "results" : "scores"}`}</h2>
        <p className="text-sm">Scores from {sources.map((s, i) => <span key={s}>{i > 0 && " and "}<a href={SOURCES[s].url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{SOURCES[s].name}</a></span>)}</p>
      </div>
      <ul className="flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-4 pb-8 [scrollbar-width:none] sm:scroll-px-6 sm:px-6">
        {matches.map((m) => {
          const label = when(m, day);
          const lost = (side: Side) => (side.won !== undefined || m.sides.some((s) => s.won) ? m.sides.length === 2 && side.won === false : m.sides.some((s) => s !== side && m.result?.startsWith(`${s.name} won`)));
          return (
            <li key={m.id} className="w-84 max-w-[86vw] shrink-0 snap-start">
              <a href={m.url} target="_blank" rel="noopener noreferrer" className="scoreboard flex h-full flex-col overflow-hidden rounded-2xl">
                <span className="flex items-center justify-between gap-3 px-4 pt-3.5 text-sm">
                  <span className="truncate font-semibold">{m.competition}</span>
                  {m.state === "live"
                    ? <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-pen-1 px-2.5 py-0.5 font-bold text-ink"><span aria-hidden="true" className="size-2 rounded-full bg-ink motion-safe:animate-pulse" />Live</span>
                    : <span className={`shrink-0 ${label.startsWith("Today") ? "font-semibold text-pen-0" : "text-haze"}`}>{label}</span>}
                </span>
                <span className="flex flex-1 flex-col justify-center gap-4 px-4 py-4">
                  {m.sides.map((side) => <Team key={side.name} side={side} lost={lost(side)} country={m.international} />)}
                </span>
                <span className={`px-4 py-2.5 leading-snug ${m.result ? "bg-pen-0 text-ink" : "bg-white/12"}`}>
                  <strong className="line-clamp-2 font-head text-base font-bold">{m.result ?? m.clock ?? (m.state === "next" || m.from > day ? "Not started yet" : m.sides.some((s) => s.score) ? "Still playing" : "Score not in yet")}</strong>
                  <span className="flex justify-between gap-3 text-sm">
                    <span className="truncate">{m.ground.split(",")[0]}</span>
                    <span className="shrink-0 font-semibold underline underline-offset-2">{m.url.includes("wikipedia.org") ? "Wikipedia" : m.result ? "Full scorecard" : "Match page"}</span>
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
