"use client";

import { useEffect, useRef, useState } from "react";
import { EARTH_SIZE, makeEarth } from "./earth.ts";
import { penColor, type Topic } from "./pens.ts";

type Label = { text: string; color: number };
type Props = { labels: Label[]; topics: Topic[]; full: boolean; onAdd: (labels: string[]) => void };

/** Spreads n points evenly over a ball of radius 1 (a "Fibonacci sphere"). */
function ball(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - ((i + 0.5) / n) * 2;
    const ring = Math.sqrt(1 - y * y);
    const turn = i * Math.PI * (3 - Math.sqrt(5));
    return { x: Math.cos(turn) * ring, y, z: Math.sin(turn) * ring };
  });
}

/** The Earth with topics pinned around it like newspaper cuttings. Drag it to spin, tap a topic to follow it. */
export default function Globe({ labels, topics, full, onAdd }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const earth = useRef<ReturnType<typeof makeEarth>>(null);
  // Starts with India at the front.
  const view = useRef({ tilt: -0.35, turn: -1.36, speed: 0.0035, hold: false });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [spinning, setSpinning] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    earth.current = makeEarth(canvas.current!, () => setReady(true));
    return () => { earth.current?.stop(); earth.current = null; };
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setSpinning(false);
  }, []);

  useEffect(() => {
    const points = ball(labels.length);
    let frame = 0;
    function draw() {
      const v = view.current;
      if (!drag.current) {
        // After a flick, slow down to the resting speed, or to a stop.
        const rest = spinning && !v.hold ? 0.0035 : 0;
        v.speed += (rest - v.speed) * 0.05;
        if (!rest && Math.abs(v.speed) < 0.0002) v.speed = 0;
        v.turn += v.speed;
      }
      frame = requestAnimationFrame(draw);
      const place = box.current!.getBoundingClientRect();
      if (place.bottom < 0 || place.top > innerHeight) return; // off the screen
      earth.current?.draw(v.tilt, v.turn);
      const radius = place.width / 2;
      const reach = Math.max(1.02, Math.min(1.3, (innerWidth / 2 - 62) / radius)); // how far out the cuttings float
      const [sinT, cosT, sinX, cosX] = [Math.sin(v.turn), Math.cos(v.turn), Math.sin(v.tilt), Math.cos(v.tilt)];
      const pins = box.current!.querySelectorAll<HTMLElement>("[data-pin]");
      box.current!.querySelectorAll<HTMLElement>("[data-label]").forEach((el, i) => {
        const p = points[i];
        const x = (p.x * cosT + p.z * sinT) * radius;
        const back = p.z * cosT - p.x * sinT;
        const y = (p.y * cosX - back * sinX) * radius;
        const near = p.y * sinX + back * cosX; // from -1 (far side) to 1 (closest)
        // The Earth is at 100, so cuttings on the far side pass behind it.
        el.style.zIndex = pins[i].style.zIndex = String(Math.round(near * 90) + 100 + (near < 0 ? -1 : 1));
        el.style.transform = `translate(-50%, -50%) translate(${(x * reach).toFixed(1)}px, ${(y * reach).toFixed(1)}px) scale(${(0.88 + near * 0.16).toFixed(3)}) rotate(${(i * 5) % 9 - 4}deg)`;
        pins[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(y, x).toFixed(3)}rad)`;
        pins[i].style.width = `${(Math.hypot(x, y) * (reach - 1)).toFixed(1)}px`;
      });
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [labels, spinning]);

  /** Keyboard users: bring the focused topic to the front. */
  function face(i: number) {
    const p = ball(labels.length)[i];
    view.current.turn = Math.atan2(-p.x, p.z);
    view.current.tilt = Math.max(-0.6, Math.min(0.6, Math.asin(p.y)));
    view.current.hold = true;
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div ref={box} role="group" aria-label="Topics on a globe"
        className="relative my-12 aspect-square w-[min(15.5rem,62vw)] cursor-grab touch-pan-y select-none active:cursor-grabbing sm:w-88 lg:my-16"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
          if (!d.moved && Math.hypot(dx, dy) < 6) return;
          if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, moved: true };
          view.current.speed = dx * 0.006;
          view.current.turn += dx * 0.006;
          view.current.tilt = Math.max(-0.9, Math.min(0.9, view.current.tilt - dy * 0.006));
        }}
        onPointerUp={() => { const moved = drag.current?.moved; setTimeout(() => { drag.current = null; }, moved ? 30 : 0); }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") view.current.hold = true; }}
        onPointerLeave={(e) => { view.current.hold = false; if (!e.currentTarget.hasPointerCapture(e.pointerId)) drag.current = null; }}
        onBlur={() => { view.current.hold = false; }}>
        <div aria-hidden="true" className="space pointer-events-none absolute -z-10 -inset-[45%]" />
        {/* A plain ball until the photos of the Earth arrive, or if this browser can't draw in 3D. It also keeps taps from reaching the far side. */}
        <div aria-hidden="true" className="absolute inset-0 z-100 rounded-full bg-[#0c2a5e]" />
        <canvas ref={canvas} aria-hidden="true" style={{ inset: `${(1 - 1 / EARTH_SIZE) * 50}%`, width: `${100 / EARTH_SIZE}%`, height: `${100 / EARTH_SIZE}%` }} className={`pointer-events-none absolute z-100 transition-opacity duration-700 ${ready ? "" : "opacity-0"}`} />
        {labels.map((l) => <span key={l.text} data-pin aria-hidden="true" style={penColor(l.color)} className="pin" />)}
        {labels.map((l, i) => {
          const on = topics.some((t) => t.keyword.toLowerCase() === l.text.toLowerCase());
          return (
            <button key={l.text} data-label type="button" disabled={on || full} aria-label={on ? `${l.text}, already added` : `Add topic ${l.text}`}
              onClick={() => { if (!drag.current?.moved) onAdd([l.text]); }}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) face(i); }}
              style={penColor(l.color)}
              className="cutting group absolute top-1/2 left-1/2 flex min-h-11 min-w-11 items-center justify-center">
              <span className="torn bg-paper px-3 pt-1.5 pb-2 font-news text-xl leading-none font-bold whitespace-nowrap text-ink sm:text-2xl">
                <span className="pen-stroke">{l.text}</span>{on && " ✓"}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" aria-pressed={!spinning} onClick={() => setSpinning(!spinning)} className="min-h-11 rounded-full bg-night px-5 font-semibold text-white hover:underline">{spinning ? "Stop spinning" : "Spin the globe"}</button>
    </div>
  );
}
