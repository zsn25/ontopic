"use client";

import { useEffect, useState } from "react";
import type { Match, Side } from "../lib/types.ts";

/** The visitor's own date, as 2026-12-30. */
const today = () => new Date().toLocaleDateString("en-CA");
const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

// The West Indies play under a cricket board's badge, not a country's flag, so they get letters like the league teams.
const FLAGS: Record<string, string> = {
  Australia: "au", "New Zealand": "nz", "South Africa": "za", England: "gb-eng", India: "in", Pakistan: "pk", "Sri Lanka": "lk", Bangladesh: "bd", Afghanistan: "af",
  Ireland: "ie", Zimbabwe: "zw", Scotland: "gb-sct", Netherlands: "nl", "United Arab Emirates": "ae", Oman: "om", Nepal: "np", "United States": "us", Canada: "ca", Namibia: "na",
};
const BADGES = ["bg-pen-1", "bg-pen-2", "bg-pen-3", "bg-pen-4"];

function when(match: Match, day: string): string {
  if (match.from > day) return "Tomorrow";
  if (match.to < day) return "Yesterday";
  if (match.from === match.to) return "Today";
  const number = Math.round((Date.parse(day) - Date.parse(match.from)) / 86_400_000) + 1;
  return `Today, day ${number}`;
}

function Badge({ team }: { team: string }) {
  const flag = FLAGS[team.replace(/ Women$/, "")];
  if (flag) return <img src={`/flags/${flag}.webp`} alt="" width={40} height={27} className="h-7 w-10 shrink-0 rounded-md object-cover" />;
  const letters = team.split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  const color = BADGES[[...team].reduce((sum, c) => sum + c.charCodeAt(0), 0) % BADGES.length];
  return <span aria-hidden="true" className={`flex h-7 w-10 shrink-0 items-center justify-center rounded-md font-head text-sm font-extrabold text-ink ${color}`}>{letters}</span>;
}

function Team({ side, lost }: { side: Side; lost: boolean }) {
  const overs = side.score?.match(/\(([\d.]+) overs?\)/)?.[1];
  return (
    <span className="block">
      <span className="flex items-center gap-3">
        <Badge team={side.name} />
        <span className={`min-w-0 flex-1 font-head text-lg leading-tight font-bold ${lost ? "text-white/75" : ""}`}>{side.name}</span>
        {side.score && (
          <span className="shrink-0 text-right">
            <span className={`block font-head leading-none font-extrabold tabular-nums ${side.score.includes("&") ? "text-xl" : "text-2xl"} ${lost ? "text-white/75" : "text-pen-0"}`}>{side.score.replace(/ \(.*/, "")}</span>
            {overs && <span className="block text-xs text-haze">{overs} overs</span>}
          </span>
        )}
      </span>
      {(side.bat || side.bowl) && (
        <span className="mt-1.5 grid grid-cols-[2.5rem_1fr] gap-x-3 text-sm leading-snug">
          {side.bat && <><span className="text-haze">Bat</span><span>{side.bat}</span></>}
          {side.bowl && <><span className="text-haze">Bowl</span><span>{side.bowl}</span></>}
        </span>
      )}
    </span>
  );
}

/** Today's matches for a sport, before any posts. Shows nothing for other topics. */
export default function Matches({ topics }: { topics: string }) {
  const [found, setFound] = useState<{ topics: string; day: string; matches: Match[] } | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    const day = today();
    fetch(`/api/matches?q=${encodeURIComponent(topics)}&day=${day}`, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : { matches: [] }))
      .then(({ matches }) => setFound({ topics, day, matches }))
      .catch(() => { /* the feed works without it */ });
    return () => stop.abort();
  }, [topics]);

  if (!found?.matches.length || found.topics !== topics) return null;
  const { matches, day } = found;
  return (
    <section aria-labelledby="matches" className="mx-auto max-w-[78rem] pt-2 pb-8 sm:pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 px-4 sm:px-6">
        <h2 id="matches" className="font-head text-2xl font-bold sm:text-3xl">{matches.some((m) => m.from <= day && m.to >= day) ? "Today's cricket" : "Latest cricket"}</h2>
        <p className="text-sm">Scores from <a href="https://en.wikipedia.org/wiki/Portal:Cricket" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Wikipedia</a> (CC BY-SA)</p>
      </div>
      <ul className="flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-4 pb-8 [scrollbar-width:none] sm:scroll-px-6 sm:px-6">
        {matches.map((m) => {
          const label = when(m, day);
          const scored = m.sides.some((s) => s.score);
          const lost = (side: Side) => m.sides.some((s) => s !== side && m.result?.startsWith(`${s.name} won`));
          return (
            <li key={m.id} className="w-84 max-w-[86vw] shrink-0 snap-start">
              <a href={m.url} target="_blank" rel="noopener noreferrer" className="scoreboard flex h-full flex-col overflow-hidden rounded-2xl">
                <span className="flex items-baseline justify-between gap-3 px-4 pt-3.5 text-sm">
                  <span className="truncate font-semibold">{m.competition}</span>
                  <span className={`shrink-0 ${label.startsWith("Today") ? "font-semibold text-pen-0" : "text-haze"}`}>{label}</span>
                </span>
                <span className="flex flex-1 flex-col justify-center gap-4 px-4 py-4">
                  {m.sides.map((side) => <Team key={side.name} side={side} lost={lost(side)} />)}
                </span>
                <span className={`px-4 py-2.5 leading-snug ${m.result ? "bg-pen-0 text-ink" : "bg-white/12"}`}>
                  <strong className="block font-head text-base font-bold">{m.result ?? (label === "Tomorrow" ? `Starts ${shortDay(m.from)}` : label.startsWith("Today") && scored ? "Still playing" : "Score not in yet")}</strong>
                  <span className="flex justify-between gap-3 text-sm">
                    <span className="truncate">{m.ground.split(",")[0]}</span>
                    <span className="shrink-0 font-semibold underline underline-offset-2">{m.url.includes("cricinfo") ? "Full scorecard" : "Wikipedia"}</span>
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
