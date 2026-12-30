import type { Marker } from "../lib/highlight.ts";

/** One followed topic: what the person typed, the word we search for, and its pen colour. */
export type Topic = Marker & { label: string };

// Full class names, because Tailwind only keeps classes it can read in the code.
export const PENS = ["bg-pen-0", "bg-pen-1", "bg-pen-2", "bg-pen-3", "bg-pen-4"];
export const penColor = (color: number) => ({ "--pen": `var(--color-pen-${color})` }) as React.CSSProperties;
