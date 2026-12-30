"use client";

import { useRef, useState } from "react";
import { PENS, type Topic } from "./pens.ts";

export const SUGGESTED = ["robotics", "climate", "startups", "space", "cricket", "electric cars"];

type Props = { topics: Topic[]; max: number; onAdd: (labels: string[]) => void; onRemove: (topic: Topic) => void };

/** The headline. Topics are part of the sentence, each in its own highlighter colour. */
export default function TopicBox({ topics, max, onAdd, onRemove }: Props) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const full = topics.length >= max;

  function type(value: string) {
    // Phones don't always report the comma key, so look for commas in the text itself.
    const parts = value.split(",");
    if (parts.length > 1) onAdd(parts.slice(0, -1));
    setText(parts.at(-1)!.trimStart());
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAdd([text]); setText(""); input.current?.focus(); }}
      className="flex flex-wrap items-center gap-x-2.5 gap-y-3 font-head text-[1.75rem] leading-none font-extrabold tracking-tight sm:gap-3 sm:text-5xl lg:text-6xl">
      <h1 className="py-1 in-[.newsroom]:torn in-[.newsroom]:bg-paper in-[.newsroom]:px-4 in-[.newsroom]:pt-3 in-[.newsroom]:pb-4 in-[.newsroom]:font-news in-[.newsroom]:text-ink">What's new in</h1>
      {topics.map((t) => (
        <span key={t.label} className={`group flex min-h-11 max-w-full items-center pl-2.5 sm:pl-3 block-3d rounded-xl text-ink [--edge:rgb(11_6_25/0.7)] ${PENS[t.color]}`}>
          {/* Crossed out only while the × has the mouse or keyboard focus, and never on touch screens. */}
          <span className="min-w-0 truncate pt-0.5 pb-2 [@media(hover:hover)]:group-has-[button:is(:hover,:focus-visible)]:line-through [@media(hover:hover)]:group-has-[button:is(:hover,:focus-visible)]:decoration-4 sm:pt-1 sm:pb-3">{t.label}</span>
          <button type="button" aria-label={`Remove topic ${t.label}`} title="Remove" onClick={() => { onRemove(t); input.current?.focus({ preventScroll: true }); }}
            className="flex size-11 shrink-0 items-center justify-center self-center rounded-xl focus-visible:-outline-offset-4 focus-visible:outline-ink">
            <svg viewBox="0 0 12 12" aria-hidden="true" className="size-4 stroke-current stroke-[2.5] sm:size-5"><path d="M1 1l10 10M11 1L1 11" /></svg>
          </button>
        </span>
      ))}
      {!full && (
        <span className="flex min-w-36 flex-1 sm:min-w-48 items-center gap-3">
          <input ref={input} value={text} onChange={(e) => type(e.target.value)} maxLength={60}
            aria-label="Add a topic" aria-describedby="topic-help" enterKeyHint="done" autoComplete="off" autoCapitalize="none"
            placeholder={topics.length ? "add a topic" : "anything"}
            className="min-h-11 w-full min-w-0 border-b-4 border-haze bg-transparent pb-1 outline-none placeholder:text-haze focus:border-white in-[.newsroom]:rounded-xl in-[.newsroom]:border-4 in-[.newsroom]:border-violet in-[.newsroom]:bg-white in-[.newsroom]:px-4 in-[.newsroom]:py-2 in-[.newsroom]:text-ink in-[.newsroom]:placeholder:text-[#6a6485] in-[.newsroom]:focus:border-night" />
          {text.trim() && <button className="min-h-11 shrink-0 rounded-full bg-white in-[.newsroom]:bg-violet in-[.newsroom]:text-white px-5 font-sans text-base font-semibold tracking-normal text-ink">Add</button>}
        </span>
      )}
      <p id="topic-help" className="sr-only">Press Enter or comma to add. You can follow up to {max} topics.</p>
    </form>
  );
}

/** Topics to tap. Also used when a search finds nothing. */
export function Suggestions({ topics, onAdd, count = 3, oneRow }: Pick<Props, "topics" | "onAdd"> & { count?: number; oneRow?: boolean }) {
  const left = SUGGESTED.filter((s) => !topics.some((t) => t.keyword.toLowerCase() === s)).slice(0, count);
  return (
    <ul className={`flex gap-2 ${oneRow ? "overflow-x-auto [scrollbar-width:none] max-sm:-mx-4 max-sm:px-4 max-sm:py-1" : "flex-wrap"}`}>
      {left.map((s) => (
        <li key={s} className="shrink-0"><button type="button" onClick={() => onAdd([s])} aria-label={`Add topic ${s}`} className="min-h-11 rounded-full border-2 border-current px-4 font-semibold hover:underline">{s}</button></li>
      ))}
    </ul>
  );
}
