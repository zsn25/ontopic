"use client";

import { useEffect, useState } from "react";
import type { FeedItem, SummaryPoint } from "../lib/types.ts";
import { NAMES } from "./icons.tsx";

type Props = { query: string; items: FeedItem[]; version: number; onOpen: (id: string) => void };

/** Three short points written by AI. Shows nothing at all if the AI can't answer. */
export default function Summary({ query, items, version, onOpen }: Props) {
  const [points, setPoints] = useState<SummaryPoint[] | null | "loading">("loading");

  useEffect(() => {
    const stop = new AbortController();
    setPoints("loading");
    fetch(`/api/summary?q=${encodeURIComponent(query)}`, { signal: stop.signal })
      .then((res) => res.json())
      .then((data: { points: SummaryPoint[] | null }) => setPoints(data.points))
      .catch(() => { if (!stop.signal.aborted) setPoints(null); });
    return () => stop.abort();
  }, [query, version]);

  if (points === null) return null;

  // Number the sources in the order they are read. Every point must lead to a post on this page.
  const numbers = new Map<string, number>();
  const shown = points === "loading" ? [] : points.map((p) => ({ ...p, sources: p.sources.filter((id) => items.some((i) => i.id === id)) }));
  for (const id of shown.flatMap((p) => p.sources)) if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
  if (points !== "loading" && shown.some((p) => !p.sources.length)) return null;

  return (
    <section aria-labelledby="summary" aria-busy={points === "loading"} className="block-3d mb-5 rounded-3xl bg-card p-5 sm:p-6">
      <h2 id="summary" className="mb-3 font-head text-2xl font-bold">What people are saying</h2>
      {points === "loading"
        ? <div className="wait space-y-3" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="h-14 bg-lift" />)}</div>
        : (
          <ul className="space-y-2">
            {shown.map((p, i) => (
              <li key={i}>
                {p.text}{" "}
                <span className="-mx-2 inline-flex">{p.sources.map((id) => {
                  const post = items.find((item) => item.id === id)!;
                  return (
                    <button key={id} type="button" onClick={() => onOpen(id)} aria-label={`Source ${numbers.get(id)}: ${NAMES[post.source]} post by ${post.creator}`}
                      className="group -my-2 -mr-1 inline-flex size-11 items-center justify-center ">
                      <span className="flex size-7 items-center justify-center rounded-full bg-lift text-sm font-semibold group-hover:bg-white group-hover:text-ink">{numbers.get(id)}</span>
                    </button>
                  );
                })}</span>
              </li>
            ))}
          </ul>
        )}
      <p className="mt-3 text-sm text-soft">Summary written by AI from the posts below</p>
    </section>
  );
}
