import { wordPattern } from "./keywords.ts";

export type Marker = { keyword: string; color: number };
export type Segment = { text: string; color: number | null };

/** Cut a text into pieces, so matching words can be marked in their topic's colour. */
export function segments(text: string, markers: Marker[]): Segment[] {
  if (!markers.length || !text) return [{ text, color: null }];
  const parts: Segment[] = [];
  let end = 0;
  for (const match of text.matchAll(wordPattern(markers.map((m) => m.keyword), "giu"))) {
    if (match.index > end) parts.push({ text: text.slice(end, match.index), color: null });
    const marker = markers.find((m) => wordPattern([m.keyword]).exec(match[0])?.[0] === match[0]);
    parts.push({ text: match[0], color: marker?.color ?? null });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), color: null });
  return parts;
}

/** Shorten a long text at a space. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.search(/\s\S*$/) > 0 ? cut.search(/\s\S*$/) : max).trimEnd()}…`;
}

/** "https://www.example.com/a/very/long/address" -> "example.com/…". The full link is one tap away in the original. */
export function shortLinks(text: string): string {
  return text.replace(/(?:https?:\/\/(?:www\.)?|\bwww\.)([^\s/?#]+)([^\s]*)/gi, (_, host: string, rest: string) => host + (rest.length > 1 ? "/…" : ""));
}
