"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MAX_KEYWORDS, parseKeywords } from "../lib/keywords.ts";
import { colouredPosts, leadWithPicture, topStories, twoColumns } from "../lib/layout.ts";
import { popularWords } from "../lib/popular.ts";
import type { FeedItem, FeedResponse, Kind, SourceId } from "../lib/types.ts";
import Deck, { DeckLoading } from "./Deck.tsx";
import Globe from "./Globe.tsx";
import { tilt, untilt } from "./tilt.ts";
import SiteHeader from "./SiteHeader.tsx";
import AddLink from "./AddLink.tsx";
import Explore, { GLOBE, PopularWords } from "./Explore.tsx";
import { NAMES, PlatformIcon } from "./icons.tsx";
import type { Topic } from "./pens.ts";
import Matches from "./Matches.tsx";
import Post, { timeAgo } from "./Post.tsx";
import Summary from "./Summary.tsx";
import TopicBox, { Suggestions } from "./TopicBox.tsx";

type Saved = { item: FeedItem; topics: string[] };
type Loaded = FeedResponse & { at: number };

const TOPICS_KEY = "topic-feed-topics";
const LINKS_KEY = "topic-feed-links";
const OFFICIAL_FIRST = 6;
const CHECK_EVERY = 3 * 60_000;
const SOURCES: SourceId[] = ["youtube", "instagram", "x", "facebook", "bluesky", "mastodon"];
const KINDS: { id: Kind; name: string }[] = [{ id: "video", name: "Videos" }, { id: "image", name: "Images" }, { id: "text", name: "Posts" }];

/** Add topics, giving each the first pen colour that is free. */
function addTopics(topics: Topic[], labels: string[]): Topic[] {
  const next = [...topics];
  for (const raw of labels) {
    const label = raw.replace(/[#,\s]+/g, " ").trim().slice(0, 60);
    const keyword = parseKeywords(label)[0];
    if (!keyword || next.length >= MAX_KEYWORDS || next.some((t) => t.keyword.toLowerCase() === keyword.toLowerCase())) continue;
    const color = [0, 1, 2, 3, 4].find((c) => !next.some((t) => t.color === c))!;
    next.push({ label, keyword, color });
  }
  return next;
}
const START = addTopics([], ["latest AI updates"]);

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep for this visit */ }
}

// The server sends the best posts first, so "Newest first" sorts them here.
const timeOf = (i: FeedItem) => i.publishedAt ?? i.sharedBy?.at ?? "";

/** Take one item from each platform and topic in turn, so a busy one doesn't hide the others. */
function mix(items: FeedItem[]): FeedItem[] {
  const groups = new Map<string, FeedItem[]>();
  for (const item of items) {
    const group = `${item.source}:${item.topic ?? ""}`;
    groups.set(group, [...(groups.get(group) ?? []), item]);
  }
  const longest = Math.max(0, ...[...groups.values()].map((g) => g.length));
  return Array.from({ length: longest }, (_, i) => [...groups.values()].flatMap((g) => g[i] ?? [])).flat();
}

function bestFirst(items: FeedItem[]): FeedItem[] {
  const official = mix(items.filter((i) => i.official)).slice(0, OFFICIAL_FIRST);
  const rest = mix(items.filter((i) => !official.includes(i)));
  return official.length ? [...official, ...rest] : leadWithPicture(rest);
}

async function getFeed(query: string, signal?: AbortSignal): Promise<Loaded> {
  const res = await fetch(`/api/feed?q=${encodeURIComponent(query)}`, { signal });
  if (!res.ok) throw new Error();
  return { ...(await res.json()), at: Date.now() };
}

export default function FeedPage() {
  const [topics, setTopics] = useState<Topic[]>(START);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [ready, setReady] = useState(false); // true after reading this browser's saved topics
  const [feed, setFeed] = useState<Loaded | null>(null);
  const [waiting, setWaiting] = useState<Loaded | null>(null); // newer posts, shown only when asked for
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fresh, setFresh] = useState<string | null>(null); // the topic just added; its marks draw in once
  const [source, setSource] = useState<SourceId | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [newest, setNewest] = useState(false);
  const [notAdded, setNotAdded] = useState<string | null>(null); // asked for, but five topics are already followed
  const [exploring, setExploring] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [wide, setWide] = useState(false); // room for two columns of posts
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const screen = matchMedia("(min-width: 1024px)");
    const check = () => setWide(screen.matches);
    check();
    screen.addEventListener("change", check);
    return () => screen.removeEventListener("change", check);
  }, []);

  const query = topics.map((t) => t.keyword).join(", ");

  useEffect(() => {
    // A link can carry a topic, as in /?topic=cricket
    const asked = new URLSearchParams(window.location.search).get("topic");
    const stored = read<Topic[] | null>(TOPICS_KEY, null);
    const first = asked ? addTopics(stored ?? [], [asked]) : stored ?? START;
    setTopics(first);
    if (asked) {
      write(TOPICS_KEY, first);
      window.history.replaceState(null, "", "/"); // so a reload doesn't add it again
      setNotAdded(first.length === stored?.length && !first.some((t) => t.keyword.toLowerCase() === parseKeywords(asked)[0]?.toLowerCase()) ? asked : null);
    }
    setSaved(read(LINKS_KEY, []));
    setReady(true);
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(clock);
  }, []);

  // Runs whenever the topics change, or on refresh. This is the "dynamic update".
  useEffect(() => {
    if (!ready) return;
    setWaiting(null);
    setFailed(false);
    if (!query) { setFeed(null); setBusy(false); return; }
    const stop = new AbortController(); // cancels an old search so it can't replace a newer one
    setBusy(true);
    getFeed(query, stop.signal)
      .then((next) => {
        const down = next.sources.every((s) => !s.ok);
        setFailed(down);
        if (!down) setFeed(next);
        setNow(Date.now());
        setBusy(false);
      })
      .catch(() => { if (!stop.signal.aborted) { setFailed(true); setBusy(false); } });
    return () => stop.abort();
  }, [query, attempt, ready]);

  // Look for newer posts now and then, but never move the page: they wait behind a button.
  useEffect(() => {
    if (!feed || busy) return;
    const known = new Set(feed.items.map((i) => i.id));
    let current = true;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const next = await getFeed(query);
        if (!current) return;
        if (next.items.some((i) => !known.has(i.id))) setWaiting(next);
        else setFeed((f) => f && { ...f, at: next.at });
      } catch { /* try again next time */ }
    }, CHECK_EVERY);
    return () => { current = false; clearInterval(timer); };
  }, [feed, busy, query]);

  function changeTopics(next: Topic[]) {
    setNotAdded(null);
    setTopics(next);
    write(TOPICS_KEY, next);
  }
  function add(labels: string[]) {
    const next = addTopics(topics, labels);
    if (next.length === topics.length) return;
    setFresh(next.at(-1)!.keyword);
    changeTopics(next);
  }
  const keep = useCallback((next: Saved[]) => { setSaved(next); write(LINKS_KEY, next); }, []);
  const removeLink = useCallback((id: string) => keep(saved.filter((s) => s.item.id !== id)), [saved, keep]);

  const words = topics.map((t) => t.keyword.toLowerCase());
  const added = saved.filter((s) => s.topics.some((t) => words.includes(t))).map((s) => s.item);
  const found = useMemo(
    () => (feed?.items ?? []).filter((i) => topics.some((t) => t.keyword.toLowerCase() === i.topic?.toLowerCase())),
    [feed, topics],
  );
  const matching = found.filter((i) => (!source || i.source === source) && (!kind || i.kind === kind));
  // A post added by link may also have been found by the search; show it once.
  const mine = added.filter((i) => (!source || i.source === source) && (!kind || (i.kind ?? "text") === kind));
  // Official videos first (songs for "music", highlights for "cricket"), then the platforms take turns.
  const shown = [...mine, ...(newest ? [...matching].sort((a, b) => timeOf(b).localeCompare(timeOf(a))) : bestFirst(matching)).filter((i) => !added.some((a) => a.id === i.id))];
  const coloured = colouredPosts(shown);
  const stories = useMemo(() => topStories(bestFirst(found), topics.map((t) => t.keyword)), [found, topics]);
  const popular = useMemo(() => popularWords(found, topics.map((t) => t.keyword)), [found, topics]);
  const newCount = waiting ? waiting.items.filter((i) => !feed?.items.some((f) => f.id === i.id)).length : 0;
  const notes = feed && !busy ? feed.sources.filter((s) => s.message) : [];
  const labels = topics.map((t) => t.label).join(" or ");

  function toTop() { top.current?.scrollIntoView({ behavior: "instant", block: "start" }); }
  function filter(nextSource: SourceId | null, nextKind: Kind | null) {
    setSource(nextSource);
    setKind(nextKind);
    // If the reader is far down, start the filtered list from its first post.
    if (top.current && top.current.getBoundingClientRect().top < 0) requestAnimationFrame(toTop);
  }
  function openPost(id: string) {
    setSource(null);
    setKind(null);
    requestAnimationFrame(() => {
      const post = document.getElementById(id);
      post?.scrollIntoView({ block: "start" });
      post?.focus({ preventScroll: true });
    });
  }

  const count = (test: (i: FeedItem) => boolean) => [...added.filter((a) => !found.some((f) => f.id === a.id)), ...found].filter(test).length;
  const full = topics.length >= MAX_KEYWORDS;
  const explore = ready && (exploring || !topics.length);

  return (
    <>
      {/* The first screen lies on old newspapers; the feed keeps a plain violet stage. */}
      <div className={explore ? "newsroom relative isolate overflow-hidden" : ""}>
      {explore && <img src="/hero/newspapers.webp" alt="" className="absolute inset-0 -z-10 size-full bg-paper object-cover" />}
      {explore && <div className="absolute inset-0 -z-10 bg-night/30" />}
      <SiteHeader action={topics.length > 0 && (
        <button type="button" aria-pressed={explore} onClick={() => setExploring(!exploring)} className="min-h-11 underline-offset-8 hover:underline">{explore ? "My feed" : "Explore"}</button>
      )}>
        <TopicBox topics={topics} max={MAX_KEYWORDS} onAdd={add} onRemove={(t) => changeTopics(topics.filter((x) => x !== t))} />
        {notAdded && <p role="status" className="mt-6 text-lg">You already follow {MAX_KEYWORDS} topics. Remove one to add “{notAdded}”.</p>}
        {!explore && !full && <div className="mt-3 sm:mt-6"><Suggestions topics={topics} onAdd={add} oneRow /></div>}
      </SiteHeader>

      {!explore && query && <div className="-mt-px bg-violet text-white"><Matches topics={query} /></div>}

      {/* The violet stage: a globe to start with, or the top stories of the feed. */}
      {explore ? (
        <div>
          <div className="mx-auto grid max-w-[78rem] items-center gap-x-10 px-4 pb-8 sm:px-6 lg:grid-cols-2">
            <div>
              <h2 className="font-news text-4xl leading-none font-bold text-ink sm:text-6xl">
                <span className="torn inline-block -rotate-2 bg-paper px-4 pt-2 pb-3">Spin the globe,</span>{" "}
                <span className="torn -mt-2 inline-block rotate-1 bg-pen-0 px-4 pt-2 pb-3 sm:ml-8">tap a topic</span>
              </h2>
              <p className="mt-4 max-w-md rounded-2xl bg-night px-5 py-4 text-lg text-white">OnTopic gathers new posts from YouTube, Instagram, X, Facebook, Bluesky and Mastodon.</p>
            </div>
            <Globe labels={GLOBE} topics={topics} full={full} onAdd={add} />
          </div>
        </div>
      ) : stories.length >= 3 && !source && !kind && !newest && (
        <div className="-mt-px bg-violet text-white"><Deck key={query} items={stories} onOpen={openPost} /></div>
      )}
      {!explore && busy && !feed && <div className="-mt-px bg-violet"><DeckLoading /></div>}
      </div>

      <div className="mx-auto max-w-[78rem] px-4 pb-16 sm:px-6">
        {explore ? <Explore topics={topics} full={full} onAdd={add} /> : (
          <div className="mx-auto grid max-w-2xl grid-cols-1 gap-x-8 lg:max-w-none lg:grid-cols-[minmax(0,1fr)_15rem] lg:pt-3">
            <main>
              {(feed || busy) && (
                <div className="flex flex-wrap items-center gap-x-5 pt-2 lg:pt-0">
                  <p role="status" className="text-soft">{busy || !feed ? "Updating…" : `Updated ${timeAgo(feed.at, now).replace(/^(\d+)m/, "$1 min").replace(/^(\d+)h/, "$1 hr")}`}</p>
                  <button type="button" disabled={busy} onClick={() => setAttempt((n) => n + 1)} className="min-h-11 font-semibold underline underline-offset-4 disabled:opacity-60">Refresh</button>
                  <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={newest} onChange={(e) => setNewest(e.target.checked)} className="size-5 accent-pen-0" /> Newest first
                  </label>
                </div>
              )}

              {feed?.summary && found.length > 0 && <Summary query={query} items={found} version={feed.at} onOpen={openPost} />}

              <div ref={top} />
              <div className="sticky top-0 z-30 -mx-4 bg-night sm:-mx-6 lg:mx-0">
                {!(failed && !feed) && <Filters source={source} kind={kind} count={count} onChange={filter} />}
                {newCount > 0 && (
                  <button type="button" onClick={() => { setFeed(waiting); setWaiting(null); setNow(Date.now()); requestAnimationFrame(toTop); }}
                    className="absolute top-full left-1/2 mt-3 min-h-11 -translate-x-1/2 rounded-full border-2 border-white bg-white px-5 font-semibold whitespace-nowrap text-ink">
                    Show {newCount} new {newCount === 1 ? "post" : "posts"}
                  </button>
                )}
              </div>

              <div className="space-y-4 pt-2">
                {notes.map((s) => <p key={s.source} className="rounded-2xl bg-card px-5 py-3 text-soft">{s.message}{found.length > 0 && !s.message!.startsWith("YouTube isn't connected") && " The rest of your feed still works."}</p>)}
                {failed && feed && <p role="alert" className="rounded-2xl bg-card px-5 py-3">We couldn't refresh just now. These are the posts from before.</p>}

                {failed && !feed ? (
                  <section role="alert" className="rounded-3xl bg-card p-6 sm:p-10">
                    <h2 className="mb-2 font-head text-3xl font-bold">We couldn't load any posts</h2>
                    <p className="mb-5">None of the platforms are answering. Check your connection, then try again.</p>
                    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-11 rounded-full bg-white px-6 font-semibold text-ink">Try again</button>
                  </section>
                ) : busy && !found.length ? <Loading />
                : (
                  <>
                    <h2 className="sr-only">Posts</h2>
                    {shown.length > 0 && (
                      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2" onPointerMove={tilt} onPointerOut={untilt}>
                        {(wide ? twoColumns(shown) : [shown]).map((column, i) => (
                          <div key={i} className="min-w-0 space-y-5">
                            {column.map((item) => (
                              <Post key={item.id} item={item} topics={topics} fresh={fresh} now={now} coloured={coloured.has(item.id)} onRemove={added.includes(item) ? removeLink : undefined} />
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                    {!shown.length && (found.length || added.length ? (
                      <section className="rounded-3xl bg-card p-6 sm:p-10">
                        <h2 className="mb-2 font-head text-3xl font-bold">Nothing matches this filter</h2>
                        <p className="mb-5">There are no {kind ? KINDS.find((k) => k.id === kind)!.name.toLowerCase() : "posts"}{source && ` from ${NAMES[source]}`} about {labels} right now.</p>
                        <button type="button" onClick={() => filter(null, null)} className="min-h-11 rounded-full bg-white px-6 font-semibold text-ink">Show all posts</button>
                      </section>
                    ) : (
                      <section className="rounded-3xl bg-card p-6 sm:p-10">
                        <h2 className="mb-2 font-head text-3xl font-bold wrap-anywhere">No recent posts about {labels}</h2>
                        <p className="mb-5">Check the spelling, use a broader word, or add one of these:</p>
                        <Suggestions topics={topics} onAdd={add} count={6} />
                        <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(topics.map((t) => t.keyword).join(" "))}`} target="_blank" rel="noopener noreferrer"
                          className="mt-6 inline-flex min-h-11 items-center rounded-full bg-white px-6 font-semibold text-ink">Search on YouTube instead</a>
                      </section>
                    ))}
                  </>
                )}
              </div>
            </main>

            <aside className="space-y-8 pt-8 lg:pt-3">
              <PopularWords words={popular} topic={topics.length === 1 ? topics[0].keyword : "your topics"} full={full} onAdd={add} />
              <AddLink topics={topics} onAdd={(item) => {
                const old = saved.find((s) => s.item.id === item.id);
                keep([{ item, topics: [...new Set([...(old?.topics ?? []), ...words])] }, ...saved.filter((s) => s !== old)]);
                filter(null, null);
                toTop();
              }} />
              <p className="text-sm text-soft">The most relevant posts from trusted accounts come first, not the newest. Videos are from the last 30 days and Bluesky posts from the last 14; for cricket, 7 and 2. Instagram, X and Facebook posts are public ones whose links people shared on Bluesky.</p>
            </aside>
          </div>
        )}
      </div>
    </>
  );
}

type FilterProps = {
  source: SourceId | null; kind: Kind | null;
  count: (test: (i: FeedItem) => boolean) => number;
  onChange: (s: SourceId | null, k: Kind | null) => void;
};

/** Platforms with nothing to show are left out, except while loading or if one is chosen. */
const useful = ({ source, count }: FilterProps) => SOURCES.filter((s) => s === source || !count(() => true) || count((i) => i.source === s));

/** Filters above the feed. On phones, platforms are icons until chosen, so they all fit. */
function Filters(props: FilterProps) {
  const { source, kind, onChange } = props;
  const look = (on: boolean) => `flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full ${on ? "bg-white px-4 font-semibold text-ink" : "bg-card hover:bg-lift lg:px-3.5"}`;
  // Bring a half-hidden filter fully into the row.
  const peek = (e: React.MouseEvent<HTMLElement>) => e.currentTarget.scrollIntoView({ inline: "center", block: "nearest" });
  return (
    <div role="group" aria-label="Filter the feed" className="flex gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:gap-2 sm:px-6 lg:px-0">
      <button type="button" aria-pressed={!source && !kind} onClick={(e) => { onChange(null, null); peek(e); }} className={`${look(!source && !kind)} px-3!`}>All</button>
      {useful(props).map((s) => (
        <button key={s} type="button" aria-label={NAMES[s]} title={NAMES[s]} aria-pressed={source === s} onClick={(e) => { onChange(source === s ? null : s, kind); peek(e); }} className={look(source === s)}><PlatformIcon source={s} className="size-5" /><span className={source === s ? "" : "hidden lg:inline"}>{NAMES[s]}</span></button>
      ))}
      {KINDS.map((k) => (
        <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={(e) => { onChange(source, kind === k.id ? null : k.id); peek(e); }} className={`${look(kind === k.id)} px-4`}>{k.name}</button>
      ))}
    </div>
  );
}

/** Grey shapes in the same places as a video, a post and a photo. */
function Loading() {
  const line = (width: string, height = "h-4") => <div className={`${height} ${width} rounded-full bg-lift`} />;
  return (
    <div role="status">
      <span className="sr-only">Loading posts</span>
      <div aria-hidden="true" className="wait space-y-4">
        {["video", "text", "image"].map((shape) => (
          <div key={shape} className="overflow-hidden rounded-3xl bg-card">
            {shape !== "text" && <div className={`m-2 mb-0 rounded-[1.25rem] bg-lift ${shape === "video" ? "aspect-video" : "aspect-4/3"}`} />}
            <div className="space-y-3 p-6">
              {shape === "text" ? <>{line("w-full", "h-7")}{line("w-11/12", "h-7")}{line("w-2/3", "h-7")}</> : <>{line("w-11/12", "h-6")}{line("w-3/5")}</>}
              <div className="flex items-center gap-3 pt-3"><div className="size-11 rounded-full bg-lift" /><div className="flex-1 space-y-2">{line("w-28")}{line("w-20")}</div></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
