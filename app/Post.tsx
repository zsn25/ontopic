"use client";

import { memo, useState } from "react";
import { clip, segments, shortLinks } from "../lib/highlight.ts";
import type { FeedItem } from "../lib/types.ts";
import { NAMES, PlatformBadge } from "./icons.tsx";
import { PENS, penColor, type Topic } from "./pens.ts";

export function timeAgo(iso: string | number, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h ago`;
  if (minutes < 60 * 24 * 7) return `${Math.round(minutes / 60 / 24)}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function Marked({ text, topics, fresh, onColor }: { text: string; topics: Topic[]; fresh: string | null; onColor?: boolean }) {
  return segments(text, topics).map((s, i) =>
    s.color === null ? s.text : (
      <mark key={i} style={onColor ? { "--pen": "#fff" } as React.CSSProperties : penColor(s.color)}
        className={`mark ${topics.find((t) => t.color === s.color)?.keyword === fresh ? "mark-new" : ""}`}>{s.text}</mark>
    ));
}

type Props = { item: FeedItem; topics: Topic[]; fresh: string | null; now: number; coloured: boolean; onRemove?: (id: string) => void };

function Post({ item, topics, fresh, now, coloured, onRemove }: Props) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false); // "Read more" was tapped
  const isYouTube = item.source === "youtube";
  const platform = NAMES[item.source];
  const canEmbed = !isYouTube && item.embedUrl !== null;
  const showEmbed = canEmbed && (open || onRemove !== undefined);

  // Facebook gives us no text, so use the words of the person who shared the post.
  const quote = !item.text && item.sharedBy?.text ? item.sharedBy.text : "";
  const whole = shortLinks(item.text || quote);
  const short = clip(whole, isYouTube ? 140 : item.kind === "text" ? 320 : 200);
  const text = long ? whole : short;
  const link = item.linkTitle && !text.includes(item.linkTitle) ? clip(item.linkTitle, 120) : "";
  const topic = topics.find((t) => t.keyword.toLowerCase() === item.topic?.toLowerCase());

  // Short posts become big quotes on their topic's colour, so the feed has rhythm.
  const isQuote = coloured && topic !== undefined && !showEmbed && !link;
  const marks = { topics, fresh, onColor: isQuote };
  const quiet = isQuote ? "" : "text-soft";

  // If no matching word is visible, say which topic brought the post here.
  const visible = segments(`${item.title} ${text} ${link}`, topics).some((s) => s.color !== null);
  const creator = item.creator || "Named in the post";

  return (
    <article id={item.id} tabIndex={-1} aria-label={`${platform} post by ${creator}`}
      className={`block-3d scroll-mt-20 overflow-hidden rounded-3xl ${showEmbed ? "" : "tilt"} ${isQuote ? `on-pen text-ink ${PENS[topic.color]}` : "bg-card"}`}>
      {showEmbed ? (
        /* sandbox: the platform's post can run, but it can't take over our page */
        <iframe src={item.embedUrl!} title={`${platform} post by ${creator}`} loading="lazy" allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className={`block w-full ${item.source === "instagram" ? "h-180" : item.source === "x" ? "h-120" : "h-140"}`} />
      ) : isYouTube ? <Video item={item} /> : item.image && <Picture item={item} onOpen={canEmbed ? () => setOpen(true) : undefined} />}

      <div className="p-5 sm:p-6">
        {item.title && <h3 className="mb-2 font-head text-2xl leading-tight font-bold text-pretty wrap-anywhere"><Marked text={item.title} {...marks} /></h3>}
        {text && !(showEmbed && !quote) && (
          <p className={`whitespace-pre-line wrap-anywhere ${isQuote ? "font-head text-[1.625rem] leading-snug font-semibold text-pretty " : isYouTube ? "text-soft" : item.kind === "text" ? "text-lg leading-relaxed" : ""}`}>
            <Marked text={isQuote ? text.replace(/\n{2,}/g, "\n") : text} {...marks} />
          </p>
        )}
        {short !== whole && !isYouTube && !(showEmbed && !quote) && (
          <button type="button" aria-expanded={long} onClick={() => setLong(!long)} className="min-h-11 font-semibold underline underline-offset-4">{long ? "Show less" : "Read more"}</button>
        )}
        {link && <a href={item.url} target="_blank" rel="noreferrer" className="mt-4 block rounded-2xl bg-lift p-4 font-semibold wrap-anywhere hover:underline"><Marked text={link} {...marks} /></a>}
        {!visible && topic && <p className="mt-3 text-sm"><span className={`rounded px-1.5 py-0.5 text-ink ${isQuote ? "bg-white" : PENS[topic.color]}`}>Found under {topic.label}</span></p>}
        {canEmbed && !showEmbed && !item.image && (
          <button type="button" onClick={() => setOpen(true)} className="mt-3 block min-h-11 rounded-full bg-white px-5 font-semibold text-ink hover:underline">Show the {platform} post here</button>
        )}

        <footer className="mt-5 flex items-center gap-3">
          <Face item={item} />
          <CreatorLink url={item.creatorUrl}>
            <span className="line-clamp-2 font-semibold wrap-anywhere group-hover:underline">{creator}</span>
            <span className={`flex flex-wrap items-center gap-x-3 ${quiet}`}>
              <span>{platform}</span>
              {item.publishedAt
                ? <time dateTime={item.publishedAt} title={new Date(item.publishedAt).toLocaleString("en-IN")}>{timeAgo(item.publishedAt, now)}</time>
                : item.sharedBy && <span>Shared {timeAgo(item.sharedBy.at, now)}</span>}
            </span>
          </CreatorLink>
          <a href={item.url} target="_blank" rel="noreferrer" aria-label={`View original on ${platform}`} className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-[0.9375rem] font-semibold hover:underline ${isQuote ? "bg-ink text-white" : "bg-lift"}`}>View original</a>
        </footer>
        {item.sharedBy && (
          <p className={`mt-3 text-sm ${quiet}`}>{quote ? "Words and link" : "Link"} shared on Bluesky by <a href={item.sharedBy.url} target="_blank" rel="noreferrer" className="-my-3.5 inline-block min-w-11 py-3.5 underline underline-offset-2">{item.sharedBy.name}</a></p>
        )}
        {onRemove && <button type="button" onClick={() => onRemove(item.id)} className="mt-1 min-h-11 text-sm text-soft underline underline-offset-4">Remove from my feed</button>}
      </div>
    </article>
  );
}
export default memo(Post);

/** The creator's name, platform and time; opens their page if we know it. */
function CreatorLink({ url, children }: { url: string | null; children: React.ReactNode }) {
  const look = "group min-h-11 min-w-0 flex-1 text-[0.9375rem] leading-snug";
  return url ? <a href={url} target="_blank" rel="noreferrer" className={look}>{children}</a> : <div className={look}>{children}</div>;
}

function Face({ item }: { item: FeedItem }) {
  const [broken, setBroken] = useState(false);
  if (!item.avatar || broken) return <PlatformBadge source={item.source} className="size-11" />;
  return (
    <span className="relative shrink-0">
      <img src={item.avatar} alt="" loading="lazy" onError={() => setBroken(true)} className="size-11 rounded-full bg-lift object-cover" />
      <PlatformBadge source={item.source} className="absolute -right-1.5 -bottom-1.5 size-6 ring-2 ring-card" />
    </span>
  );
}

function PlayShape() {
  return (
    <span className="absolute bottom-4 left-4 flex size-16 items-center justify-center rounded-full bg-white text-ink">
      <svg viewBox="0 0 12 12" aria-hidden="true" className="ml-1 size-6 fill-current"><path d="M2 0l9 6-9 6z" /></svg>
    </span>
  );
}

function Video({ item }: { item: FeedItem }) {
  const [playing, setPlaying] = useState(false);
  const shape = "relative block aspect-video w-full bg-lift";
  if (playing && item.embedUrl) {
    return <iframe src={`${item.embedUrl}?autoplay=1`} title={item.title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className={shape} />;
  }
  return (
    <button type="button" onClick={() => setPlaying(true)} aria-label={`Play ${item.title}`} className={`${shape} -outline-offset-4`}>
      {item.image && <img src={item.image.url} alt="" loading="lazy" className="size-full object-cover" />}
      <PlayShape />
    </button>
  );
}

/** A photo, or the still of a video that plays on its own platform. */
function Picture({ item, onOpen }: { item: FeedItem; onOpen?: () => void }) {
  const { url, alt, width, height, count } = item.image!;
  const isVideo = item.kind === "video";
  // The space is kept before the picture loads, so nothing below it moves. Very tall pictures are cropped, and
  // tall video stills become square, so the words below stay on the screen.
  const look = { style: { aspectRatio: Math.max(width / height, isVideo ? 1 : 0.8) }, className: "relative block w-full overflow-hidden bg-lift -outline-offset-4" };
  const inside = (
    <>
      <img src={url} alt={alt} loading="lazy" className="size-full object-cover" />
      {isVideo && !onOpen && <PlayShape />}{/* Instagram stills already show a play sign */}
      {count > 1 && <span className="absolute right-4 bottom-4 rounded-full bg-white px-3 py-1 text-ink text-sm font-semibold">1 of {count} photos</span>}
    </>
  );
  if (onOpen) return <button type="button" onClick={onOpen} aria-label={`Show the ${NAMES[item.source]} post here`} {...look}>{inside}</button>;
  return <a href={item.url} target="_blank" rel="noreferrer" aria-label={isVideo ? `Watch on ${NAMES[item.source]}` : `Open ${alt || "photo"} on ${NAMES[item.source]}`} {...look}>{inside}</a>;
}
