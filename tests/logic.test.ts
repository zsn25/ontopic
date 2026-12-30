import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePostLink, xPostTime } from "../lib/embed.ts";
import { htmlToText, mentions, parseKeywords } from "../lib/keywords.ts";
import { clip, segments, shortLinks } from "../lib/highlight.ts";
import { type BlueskyPost, fromBluesky } from "../lib/bluesky.ts";
import { colouredPosts, isTidyTitle, leadWithPicture, topStories, twoColumns } from "../lib/layout.ts";
import { popularWords } from "../lib/popular.ts";
import { dropCopies } from "../lib/similar.ts";
import { instagramCaption, instagramTime, xText } from "../lib/shared.ts";
import { share, tidy } from "../lib/sources.ts";
import { parseSummary } from "../lib/summary.ts";
import type { FeedItem } from "../lib/types.ts";

test("keywords are cleaned", () => {
  assert.deepEqual(parseKeywords("latest AI updates, #robotics, ai"), ["AI", "robotics"]);
  assert.deepEqual(parseKeywords("news"), ["news"]);
  assert.deepEqual(parseKeywords(" , "), []);
  assert.ok(mentions("New AI model", "ai"));
  assert.ok(!mentions("Airport opens", "ai"));
  assert.equal(htmlToText("<p>A &amp; B&#39;s</p><script>x</script>"), "A & B's\nx");
});

test("only real post links are accepted", () => {
  assert.equal(parsePostLink("https://twitter.com/jack/status/20?s=1")?.url, "https://x.com/jack/status/20");
  assert.equal(parsePostLink("instagram.com/reel/AbC_1/?x=1")?.url, "https://www.instagram.com/reel/AbC_1/");
  assert.equal(parsePostLink("https://www.facebook.com/facebook/posts/123")?.source, "facebook");
  for (const bad of ["https://evil.com/jack/status/20", "https://x.com.evil.com/a/status/1", "https://x.com/jack", "javascript:alert(1)", ""]) {
    assert.equal(parsePostLink(bad), null, bad);
  }
});

test("X post time comes from its number", () => {
  assert.equal(xPostTime("20"), null);
  assert.equal(xPostTime("1541815603606036480")?.slice(0, 10), "2022-06-28");
});

test("one account can't fill the feed", () => {
  const item = (id: string, creator: string) => ({ id, creator, publishedAt: `2026-12-30T00:00:0${id}Z` }) as FeedItem;
  assert.deepEqual(tidy([item("1", "a"), item("2", "a"), item("3", "a"), item("4", "b")]).map((i) => i.id), ["4", "3", "2"]);
});

test("a busy topic can't push out a quiet one", () => {
  const post = (id: string, topic: string, publishedAt: string): FeedItem => ({
    id, topic, publishedAt, source: "mastodon", kind: "text", title: "", text: "", creator: id, creatorUrl: null, url: "", image: null, embedUrl: null,
  });
  // 40 AI posts from today and 12 climate posts from last week.
  const ai = Array.from({ length: 40 }, (_, i) => post(`ai${i}`, "AI", "2026-12-30T10:00:00Z"));
  const climate = Array.from({ length: 12 }, (_, i) => post(`c${i}`, "climate", "2026-12-23T10:00:00Z"));
  const count = (items: FeedItem[], topic: string) => items.filter((i) => i.topic === topic).length;

  const both = share([ai, climate]);
  assert.equal(count(both, "AI"), 10);
  assert.equal(count(both, "climate"), 10);
  // If one topic has few posts, the other fills the space.
  assert.equal(count(share([ai, climate.slice(0, 3)]), "AI"), 17);
  // A post found under both topics is shown once.
  assert.equal(share([[ai[0]], [{ ...ai[0], topic: "climate" }]]).length, 1);
});

test("matching words are marked in their topic's colour", () => {
  const marked = (text: string, ...words: string[]) =>
    segments(text, words.map((keyword, color) => ({ keyword, color }))).filter((s) => s.color !== null).map((s) => [s.text, s.color]);
  assert.deepEqual(marked("AI and climate, not airports or #aicoding", "AI", "climate"), [["AI", 0], ["climate", 1]]);
  assert.deepEqual(marked("#MachineLearning and machine-learning", "machine learning"), [["MachineLearning", 0], ["machine-learning", 0]]);
  assert.deepEqual(marked("AI safety now", "AI", "AI safety"), [["AI safety", 1]]);
  assert.equal(segments("C++ is (still) here", [{ keyword: "C++", color: 0 }]).map((s) => s.text).join(""), "C++ is (still) here");
  assert.equal(clip("one two three", 9), "one two…");
  assert.equal(shortLinks("See https://www.example.com/a/ai-news?x=1 and http://b.org/ or www.c.com/ai-x"), "See example.com/… and b.org or c.com/…");
});

test("Bluesky posts keep their shape, and people's wishes are respected", () => {
  const post: BlueskyPost = {
    uri: "at://did:plc:abc/app.bsky.feed.post/xyz", author: { did: "did:plc:abc", handle: "a.bsky.social" },
    record: { text: "Hi", createdAt: "2026-12-30T00:00:00Z" },
    embed: { images: [{ thumb: "https://cdn.bsky.app/1", alt: "A cat", aspectRatio: { width: 3, height: 2 } }] },
  };
  const item = fromBluesky(post)!;
  assert.equal(item.url, "https://bsky.app/profile/did:plc:abc/post/xyz");
  assert.equal(item.kind, "image");
  assert.deepEqual(item.image, { url: "https://cdn.bsky.app/1", alt: "A cat", width: 3, height: 2, count: 1 });
  assert.equal(fromBluesky({ ...post, author: { ...post.author, labels: [{ val: "!no-unauthenticated" }] } }), null);
  assert.equal(fromBluesky({ ...post, labels: [{ val: "porn" }] }), null);
  assert.equal(fromBluesky({ ...post, record: { ...post.record, reply: {} } }), null);
});

test("an AI summary is shown only if every point has a real source", () => {
  const ids = ["a", "b", "c"];
  const points = (...sources: number[][]) => JSON.stringify({ points: sources.map((s) => ({ text: "Point", sources: s })) });
  assert.deepEqual(parseSummary("```json\n" + points([1], [2, 3], [3, 3]) + "\n```", ids)?.map((p) => p.sources), [["a"], ["b", "c"], ["c"]]);
  assert.equal(parseSummary(points([1], [2], [9]), ids), null);
  assert.equal(parseSummary(points([1]), ids), null);
  assert.equal(parseSummary("Sorry, I can't", ids), null);
});

test("shared Instagram and X posts keep their creator, words and time", () => {
  assert.equal(instagramTime("https://www.instagram.com/reel/DhgQeIno5Se/")?.slice(0, 10), "2026-12-28");
  assert.equal(instagramTime("https://www.instagram.com/p/short/"), null);
  assert.deepEqual(instagramCaption('WFLA on Instagram: "STAYING WARM: hello"'), { creator: "WFLA", text: "STAYING WARM: hello" });
  assert.equal(instagramCaption("Login • Instagram"), null);
  assert.deepEqual(xText('<blockquote><p lang="en" dir="ltr">Big &amp; new <a href="https://t.co/a">https://t.co/a</a> <a href="https://t.co/b">pic.twitter.com/b1</a></p>&mdash; A</blockquote>'), { lang: "en", text: "Big & new" });
});

test("near-copies are removed and popular words are found", () => {
  const post = (id: string, text: string, linkTitle?: string) => ({ id, creator: id, title: "", text, linkTitle }) as FeedItem;
  const story = "Rain denies tourists chance of victory in third Test";
  const kept = dropCopies([
    post("a", "Rain wins again", story), post("b", "Oh no, the weather", story),
    post("c", "India beat England by six wickets in Mumbai"), post("d", "India beat England by six wickets in Mumbai! #cricket"),
    post("e", "Good morning"), post("f", "Good morning"),
  ]);
  assert.deepEqual(kept.map((i) => i.id), ["a", "c", "e", "f"]);

  const words = popularWords([
    post("a", "New Zealand look strong #WorldCup #AUSvNZ #cricket"), post("b", "Will New Zealand win? #AUSvNZ #news"), post("c", "#worldcup starts soon #news"),
  ], ["cricket"]);
  assert.deepEqual(words, [{ word: "New Zealand", posts: 2 }, { word: "World Cup", posts: 2 }, { word: "AUSvNZ", posts: 2 }]);
});

test("the feed opens well, and coloured posts stay apart", () => {
  assert.ok(isTidyTitle("Altman adds prepper amenities to house"));
  assert.ok(!isTidyTitle("#tirunelveli Morning #climate #viral #shorts"));
  assert.ok(!isTidyTitle("THIS CHANGES EVERYTHING ABOUT AI"));
  const post = (id: string, more: Partial<FeedItem> = {}) => ({ id, title: "", text: "Short words", image: null, ...more }) as FeedItem;
  const wide = { url: "", alt: "", width: 16, height: 9, count: 1 };
  const feed = [post("a"), post("b", { title: "#one #two #three", image: wide }), post("c", { title: "A clear video title", image: wide }), post("d")];
  assert.deepEqual(leadWithPicture(feed).map((i) => i.id), ["c", "a", "b", "d"]);
  const photo = post("p", { text: "A clear photo post", image: wide, kind: "image" });
  const video = post("v", { title: "A clear video title", image: wide, kind: "video" });
  assert.equal(leadWithPicture([photo, video])[0].id, "v");
  const short = Array.from({ length: 9 }, (_, i) => post(String(i)));
  assert.deepEqual([...colouredPosts(short)], ["0", "4", "8"]);
});

test("top stories need a picture and a clear title, and two columns keep every post once", () => {
  const image = { url: "", alt: "", width: 16, height: 9, count: 1 };
  const post = (id: string, title: string, picture: typeof image | null) => ({ id, title, text: "", image: picture, source: "youtube", kind: "video" }) as FeedItem;
  const items = [post("a", "A clear video title", image), post("b", "#one #two #three", image), post("c", "No picture on this", null), post("d", "Another clear title here", image)];
  assert.deepEqual(topStories(items).map((i) => i.id), ["a", "d"]);
  assert.deepEqual(topStories(items, ["another"]).map((i) => i.id), ["d", "a"]);
  const [left, right] = twoColumns(items);
  assert.equal(left[0].id, "a");
  assert.equal(right[0].id, "b");
  assert.deepEqual([...left, ...right].map((i) => i.id).sort(), ["a", "b", "c", "d"]);
});
