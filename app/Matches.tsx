"use client";

import { useEffect, useState } from "react";
import type { Match } from "../lib/types.ts";

/** The visitor's own date, as 2026-12-30. */
const today = () => new Date().toLocaleDateString("en-CA");
const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function when(match: Match, day: string): string {
  if (match.from > day) return "Tomorrow";
  if (match.to < day) return "Yesterday";
  if (match.from === match.to) return "Today";
  const number = Math.round((Date.parse(day) - Date.parse(match.from)) / 86_400_000) + 1;
  return `Today, day ${number}`;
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
        <p className="text-sm text-haze">Matches from <a href="https://en.wikipedia.org/wiki/Portal:Cricket" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Wikipedia</a> (CC BY-SA)</p>
      </div>
      <ul className="flex snap-x gap-4 overflow-x-auto px-4 pt-4 pb-3 [scrollbar-width:none] sm:px-6">
        {matches.map((m) => {
          const label = when(m, day);
          return (
            <li key={m.id} className="w-80 max-w-[85vw] shrink-0 snap-center">
              <a href={m.url} target="_blank" rel="noopener noreferrer" style={{ "--edge": "var(--color-deep)" } as React.CSSProperties}
                className="block-3d press flex h-full flex-col overflow-hidden rounded-3xl bg-white text-ink">
                <span className={`flex justify-between gap-3 px-5 py-2 font-semibold ${label.startsWith("Today") ? "bg-pen-0" : "bg-haze"}`}>
                  <span>{label}</span><span className="truncate">{m.competition}</span>
                </span>
                <span className="flex flex-1 flex-col px-5 pt-4 pb-5">
                  {m.sides.map((side) => (
                    <span key={side.name} className="mb-3 block last-of-type:mb-0">
                      <span className="flex items-baseline justify-between gap-3 font-head text-xl leading-snug font-bold">
                        <span>{side.name}</span>
                        {side.score && <span className="shrink-0 tabular-nums">{side.score.replace(/ \(.*/, "")}</span>}
                      </span>
                      {/* Overs, then the best batter and bowler, as on a scorecard. */}
                      {side.score && (
                        <span className="block text-sm leading-snug opacity-80">
                          {[side.score.match(/\((.*)\)/)?.[1], side.bat, side.bowl].filter(Boolean).map((fact) => <span key={fact} className="mr-3 inline-block">{fact}</span>)}
                        </span>
                      )}
                    </span>
                  ))}
                  <span className="mt-3 font-semibold">{m.result ?? (label === "Tomorrow" ? shortDay(m.from) : (label.startsWith("Today") && m.sides.some((s) => s.score) ? "Still playing" : "Score not in yet"))}</span>
                  <span className="mt-1 text-sm opacity-75">{m.ground}</span>
                  <span className="mt-auto pt-3 font-semibold underline underline-offset-4">{m.url.includes("cricinfo") ? "Full scorecard on ESPNcricinfo" : "See it on Wikipedia"}</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
