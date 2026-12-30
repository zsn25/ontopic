"use client";

import { useEffect, useState } from "react";
import type { Popular } from "../lib/popular.ts";
import type { Trend } from "../lib/types.ts";
import { penColor, type Topic } from "./pens.ts";
import { tilt, untilt } from "./tilt.ts";

export const COLLECTIONS = [
  { name: "Technology", topics: ["AI", "robotics", "cybersecurity", "electric cars"], wide: true },
  { name: "Sport", topics: ["cricket", "football", "tennis", "Formula 1"] },
  { name: "Science", topics: ["space", "climate", "health"] },
  { name: "Business", topics: ["startups", "investing", "marketing"] },
  { name: "Culture", topics: ["film", "music", "gaming", "books"] },
];

type Props = { topics: Topic[]; full: boolean; onAdd: (labels: string[]) => void };

/** Every topic above, for the globe, in the colour of its subject. */
export const GLOBE = COLLECTIONS.flatMap((c, color) => c.topics.map((text) => ({ text, color })));

/** The start screen: pick a subject, or see what people are talking about now. */
export default function Explore({ topics, full, onAdd }: Props) {
  return (
    <main className="space-y-12 py-8 sm:py-12" onPointerMove={tilt} onPointerOut={untilt}>
      <section aria-labelledby="explore">
        <h2 id="explore" className="mb-5 font-head text-3xl font-bold sm:text-4xl">Or pick by subject</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {COLLECTIONS.map((c, i) => (
            <div key={c.name} className={`tilt block-3d relative isolate flex min-h-60 flex-col justify-between gap-6 overflow-hidden rounded-3xl bg-card p-6 sm:min-h-68 ${c.wide ? "lg:col-span-2" : ""}`}>
              <img src={`/subjects/${c.name.toLowerCase()}.webp`} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
              {/* A dark shade at the top, so the white name is easy to read on any photo. */}
              <div className="absolute inset-0 -z-10 bg-linear-to-b from-night/80 via-night/25 to-transparent" />
              <h3 className="font-head text-4xl font-extrabold tracking-tight sm:text-5xl">{c.name}</h3>
              <ul className="flex flex-wrap gap-x-3 gap-y-1.5">
                {c.topics.map((t, n) => {
                  const on = topics.some((x) => x.keyword.toLowerCase() === t.toLowerCase());
                  return (
                    <li key={t}>
                      <button type="button" disabled={on || full} onClick={() => onAdd([t])} aria-label={on ? `${t}, already added` : `Add topic ${t}`}
                        style={penColor(i)} className={`cutting flex min-h-11 min-w-11 items-center ${n % 2 ? "rotate-1" : "-rotate-2"} ${full && !on ? "opacity-60" : ""}`}>
                        <span className="torn bg-paper px-3.5 pt-2 pb-2.5 font-news text-2xl leading-none font-bold whitespace-nowrap text-ink"><span className="pen-stroke">{t}</span>{on && " ✓"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        {full && <p className="mt-4">You're following 5 topics, which is the most you can add. Remove one above to add another.</p>}
      </section>
      <Trending />
    </main>
  );
}

/** Live topics from Bluesky. Hidden if they can't be loaded. */
function Trending() {
  const [trends, setTrends] = useState<Trend[]>([]);
  useEffect(() => {
    let current = true;
    fetch("/api/trending").then((r) => r.json()).then((d) => { if (current) setTrends(d.trends ?? []); }).catch(() => { /* stays hidden */ });
    return () => { current = false; };
  }, []);
  if (!trends.length) return null;
  return (
    <section aria-labelledby="trending">
      <h2 id="trending" className="mb-5 font-head text-3xl font-bold sm:text-4xl">Being talked about worldwide</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {trends.map((t) => (
          <li key={t.url}>
            <a href={t.url} target="_blank" rel="noreferrer" className="tilt block-3d group block h-full rounded-2xl bg-card p-4">
              <strong className="block font-head text-xl leading-snug group-hover:underline">{t.title}</strong>
              {t.about && <span className="mt-1 block text-sm text-soft">{t.about}</span>}
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-soft">From Bluesky. Opens there.</p>
    </section>
  );
}

/** Words that come up often in this feed. Tapping one follows it. */
export function PopularWords({ words, topic, full, onAdd }: { words: Popular[]; topic: string; full: boolean; onAdd: (labels: string[]) => void }) {
  if (words.length < 3) return null;
  return (
    <section aria-labelledby="popular">
      <h2 id="popular" className="mb-3 font-head text-xl font-bold">Often mentioned with {topic}</h2>
      <ul className="flex flex-wrap gap-2">
        {words.map((w) => (
          <li key={w.word}>
            <button type="button" disabled={full} onClick={() => onAdd([w.word])} aria-label={`Add topic ${w.word}, in ${w.posts} posts`} className="flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-left font-semibold hover:bg-white hover:text-ink disabled:opacity-60">
              {w.word}<span className="font-normal tabular-nums">{w.posts}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-soft">{full ? "Remove a topic to add one of these." : "Tap one to follow it. The number is how many posts use it."}</p>
    </section>
  );
}
