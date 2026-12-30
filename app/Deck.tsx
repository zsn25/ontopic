"use client";

import { useRef, useState } from "react";
import { clip, shortLinks } from "../lib/highlight.ts";
import type { FeedItem } from "../lib/types.ts";
import { NAMES, PlatformBadge } from "./icons.tsx";

/** Top stories as a deck of cards standing in 3D. Swipe, use the arrows, or tap a side card. */
export default function Deck({ items, onOpen }: { items: FeedItem[]; onOpen: (id: string) => void }) {
  const [front, setFront] = useState(0);
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  const at = Math.min(front, items.length - 1);
  const half = Math.floor(items.length / 2);
  const go = (to: number) => setFront((to + items.length) % items.length); // the last card leads back to the first
  const arrow = "flex size-12 items-center justify-center rounded-full bg-white text-ink";

  return (
    <section aria-labelledby="top" className="overflow-hidden pb-5"
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(at + 1); if (e.key === "ArrowLeft") go(at - 1); }}>
      <h2 id="top" className="sr-only">Top stories</h2>
      <ul className="relative mx-auto h-76 w-[min(82vw,31rem)] touch-pan-y perspective-[1100px] select-none sm:h-88"
        onPointerDown={(e) => { start.current = e.clientX; swiped.current = false; }}
        onPointerUp={(e) => {
          const moved = e.clientX - (start.current ?? e.clientX);
          start.current = null;
          if (Math.abs(moved) < 40) return;
          swiped.current = true; // so the click that ends a swipe doesn't open the card
          setTimeout(() => { swiped.current = false; }, 50);
          go(at + (moved < 0 ? 1 : -1));
        }}>
        {items.map((item, i) => {
          const off = ((i - at + half + items.length) % items.length) - half; // 0 is the front card
          const far = Math.abs(off);
          const title = clip(shortLinks(item.title || item.text), 90);
          return (
            <li key={item.id} aria-hidden={off !== 0} className="deck-card absolute inset-x-0 top-0 h-68 sm:h-80"
              style={{ transform: `translateX(${off * 56}%) translateZ(${-far * 190}px) rotateY(${off === 0 ? 0 : off < 0 ? 42 : -42}deg)`, zIndex: 20 - far, visibility: far > 2 ? "hidden" : "visible", filter: `brightness(${1 - far * 0.25})` }}>
              <button type="button" tabIndex={off === 0 ? 0 : -1} draggable={false}
                onClick={() => { if (swiped.current) return; if (off === 0) onOpen(item.id); else go(i); }}
                className="on-pen flex size-full flex-col overflow-hidden rounded-3xl bg-white text-left text-ink">
                <span className="relative block min-h-0 w-full flex-1 overflow-hidden bg-lift">
                  <img src={item.image!.url} alt="" draggable={false} className="size-full object-cover" />
                </span>
                <span className="flex w-full items-start gap-3 p-4">
                  <PlatformBadge source={item.source} className="size-9" />
                  <span className="min-w-0">
                    <strong className="line-clamp-3 font-head text-xl leading-tight font-bold wrap-anywhere sm:line-clamp-2 sm:text-2xl">{title}</strong>
                    <span className="block truncate text-sm">{item.creator || NAMES[item.source]} on {NAMES[item.source]}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-center gap-4">
        <button type="button" aria-label="Previous story" onClick={() => go(at - 1)} className={arrow}><svg viewBox="0 0 12 12" aria-hidden="true" className="size-5 fill-none stroke-current stroke-2"><path d="M8 1L3 6l5 5" /></svg></button>
        <p aria-live="polite" className="min-w-28 text-center font-semibold tabular-nums">Top story {at + 1} of {items.length}</p>
        <button type="button" aria-label="Next story" onClick={() => go(at + 1)} className={arrow}><svg viewBox="0 0 12 12" aria-hidden="true" className="size-5 fill-none stroke-current stroke-2"><path d="M4 1l5 5-5 5" /></svg></button>
      </div>
    </section>
  );
}

/** Empty cards in the same places, so the page doesn't jump when the stories arrive. */
export function DeckLoading() {
  return (
    <div aria-hidden="true" className="overflow-hidden pb-5">
      <div className="wait relative mx-auto h-76 w-[min(82vw,31rem)] perspective-[1100px] sm:h-88">
        {[-1, 1, 0].map((off) => (
          <div key={off} className="absolute inset-x-0 top-0 h-68 rounded-3xl bg-lift sm:h-80"
            style={{ transform: `translateX(${off * 56}%) translateZ(${-Math.abs(off) * 190}px) rotateY(${off * -42}deg)` }} />
        ))}
      </div>
      <div className="h-12" />
    </div>
  );
}
