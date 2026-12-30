import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePostLink, xPostTime } from "../lib/embed.ts";
import { htmlToText, mentions, parseKeywords } from "../lib/keywords.ts";
import { clip, segments, shortLinks } from "../lib/highlight.ts";
import { type BlueskyPost, fromBluesky } from "../lib/bluesky.ts";
import { colouredPosts, isTidyTitle, leadWithPicture, topStories, twoColumns } from "../lib/layout.ts";
import { about, dates, isCricket, isCricketTalk, pick, readLeague, readTours } from "../lib/cricket.ts";
import { isKnown } from "../lib/known.ts";
import { ownBackdrop, pickPhoto } from "../lib/backdrop.ts";
import { guideFor } from "../lib/guide.ts";
import { isAbout, relevance, score, seconds, trustedFirst } from "../lib/trust.ts";
import { popularWords } from "../lib/popular.ts";
import { dropCopies } from "../lib/similar.ts";
import { instagramCaption, instagramTime, xText } from "../lib/shared.ts";
import { aboutMatch, share, tidy } from "../lib/sources.ts";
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

test("big accounts and watched posts come first, and tiny accounts are left out", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const at = "2026-12-30T00:00:00Z";
  const official = score({ followers: 10_600_000, reactions: 1_600_000, publishedAt: at, relevance: 2 }, now);
  assert.ok(official > score({ followers: 15_000, reactions: 800, publishedAt: at, relevance: 2 }, now));
  assert.ok(official > score({ followers: 10_600_000, reactions: 1_600_000, publishedAt: "2026-12-25T00:00:00Z", relevance: 2 }, now));
  // Relevance beats newness: a two-week-old post about the topic comes before today's post that only mentions it.
  const same = { followers: 1_000_000, reactions: 10_000 };
  assert.ok(score({ ...same, relevance: 3, publishedAt: "2026-12-16T00:00:00Z" }, now) > score({ ...same, relevance: 1, publishedAt: at }, now));
  assert.ok(relevance({ headline: "AI news today", rich: true }, "AI") > relevance({ text: "I said something about AI" }, "AI"));
  assert.ok(isAbout("Jazz musician", "music") && isAbout("I build robots", "robotics") && isAbout("AI reporter", "AI"));
  assert.ok(!isAbout("Artist. No AI.", "AI") && !isAbout("I said it again", "AI"));
  // Enough trusted posts: nothing else gets in. Too few: the next best fill up, never the worst.
  const big = (n: number) => n >= 100;
  const fair = (n: number) => n >= 10;
  assert.deepEqual(trustedFirst([100, 50, 200, 5], big, fair, 2), [100, 200]);
  assert.deepEqual(trustedFirst([100, 50, 5], big, fair, 2), [100, 50]);
  assert.equal(seconds("PT1H2M3S"), 3723);
  assert.equal(seconds("P0D"), 0);
  assert.ok(isKnown("@BBCSport") && isKnown("BBC SPORT") && !isKnown("QuizHob"));
});

test("music starts with official songs, and other topics are a normal search", () => {
  assert.equal(guideFor("music")?.chart, "10");
  assert.ok(guideFor("cricket")!.channels!.every((id) => /^UC[\w-]{22}$/.test(id)) && guideFor("film")!.channels!.every((id) => /^UC[\w-]{22}$/.test(id)));
  assert.ok(guideFor("music")!.isOfficial.test("SZA - Low (Official Video)") && !guideFor("music")!.isOfficial.test("My music room tour"));
  assert.equal(guideFor("imran hashmi song")?.category, "10");
  assert.equal(guideFor("climate"), null);
});

test("the background shows the topic", () => {
  assert.equal(ownBackdrop("cricket")?.url, "/topics/cricket.webp");
  assert.equal(ownBackdrop("AI")?.url, "/topics/ai.webp");
  assert.equal(ownBackdrop("pottery"), null);
  const page = (title: string, index: number, pageimage: string, width = 1280, height = 850) => ({ title, index, pageimage, thumbnail: { source: `https://x/${pageimage}`, width, height } });
  assert.equal(pickPhoto([page("Pottery", 1, "Pots.jpg")], "pottery")?.credit?.title, "Pottery");
  // A person's photo is tall, a logo is no photo, and a page about something else isn't used.
  assert.equal(pickPhoto([page("Emraan Hashmi", 1, "Emraan.jpg", 382, 556)], "imran hashmi song")?.tall, true);
  assert.equal(pickPhoto([page("Chess.com", 1, "Chess_logo.svg")], "chess"), null);
  assert.equal(pickPhoto([page("Weather", 1, "Rain.jpg")], "quidditch"), null);
});

test("a Test match box gives both innings and the best players", () => {
  const [m] = readLeague(`{{Two-innings cricket match
| date = [[Boxing Day Test|26–30 December]] 2026
| team1 = {{cr-rt|AUS}}
| team2 = {{cr|NZ}}
| score-team1-inns1 = 228 (75.4 overs)
| runs-team1-inns1 = [[Pat Cummins]] 58 (125)
| wickets-team1-inns1 = [[Rachin Ravindra]] 4/14 (9.4 overs)
| score-team2-inns1 = 374 (145.2 overs)
| runs-team2-inns1 = [[Tom Blundell (cricketer)|Tom Blundell]] 112 (200)
| wickets-team2-inns1 = [[Cameron Green]] 2/41 (22 overs)
| score-team1-inns2 = 8/329[[Declaration and forfeiture|d]] (122.2 overs)
| runs-team1-inns2 = [[Steve Smith (cricketer)|Steve Smith]] 84 (199)
| wickets-team1-inns2 = [[Nathan Smith (New Zealand cricketer)|Nathan Smith]] 6/77 (27.2 overs)
| score-team2-inns2 =
| result = Match drawn
| report = [https://www.cricinfo.com/ci/engine/match/1528713.html Scorecard]
| venue = [[Melbourne Cricket Ground]], [[Melbourne]]
}}`, "Page", "tour");
  assert.deepEqual([m.from, m.to, m.result], ["2026-12-26", "2026-12-30", "Match drawn"]);
  assert.deepEqual(m.sides[0], { name: "Australia", score: "228 & 8/329d", bat: "Steve Smith 84 (199)", bowl: "Cameron Green 2/41" });
  assert.deepEqual(m.sides[1], { name: "New Zealand", score: "374 (145.2 overs)", bat: "Tom Blundell 112 (200)", bowl: "Nathan Smith 6/77" });
});

test("cricket matches are read from Wikipedia, and today's internationals come first", () => {
  const yearOf = (month: number) => (month >= 7 ? 2026 : 2027);
  assert.deepEqual(dates("26–30 December", yearOf), { from: "2026-12-26", to: "2026-12-30" });
  assert.deepEqual(dates("30 December – 3 January", yearOf), { from: "2026-12-30", to: "2027-01-03" });
  assert.equal(dates("TBA", yearOf), null);

  const tours = readTours(`==December==
===India women in South Africa===
{| class="wikitable"
! colspan="4"| WT20I series
|-
| [https://www.cricinfo.com/ci/engine/match/1.html WT20I 3109] || 29 December || [[JB Marks Oval]], [[Potchefstroom]] || {{crw|SA}} by 29 runs
|-
| [https://www.cricinfo.com/ci/engine/match/2.html WT20I 3112] || 30 December || [[JB Marks Oval]], [[Potchefstroom]] ||
|}
===2026 Oman Tri-Nation Series (round 23)===
{|
|-
| [https://www.cricinfo.com/ci/engine/match/3.html ODI 5028] || 30 December || {{cr|OMA}} || {{cr|CAN}} || [[Al Amarat]] || {{cr|OMA}} by 41 runs
|}`, "Page", yearOf);
  assert.deepEqual(tours.map((m) => [m.competition, m.sides[0].name, m.sides[1].name, m.result]), [
    ["1st T20I", "South Africa Women", "India Women", "South Africa Women won by 29 runs"],
    ["2nd T20I", "South Africa Women", "India Women", null],
    ["2026 Oman Tri-Nation Series", "Oman", "Canada", "Oman won by 41 runs"],
  ]);

  const league = readLeague(`{{Single-innings cricket match
| date = 30 December 2026
| team1 = [[Perth Scorchers]] (H)
| team2 = [[Sydney Thunder|Thunder]]
| score1 = 4/204 (20 overs)
| score2 =
| result =
| report = [https://www.cricinfo.com/ci/engine/match/4.html Scorecard]
| venue = [[Perth Stadium]], [[Perth]]
}}`, "Page", "Big Bash League");
  assert.deepEqual(league[0].sides, [{ name: "Perth Scorchers", score: "4/204 (20 overs)", bat: undefined, bowl: undefined }, { name: "Thunder", score: undefined, bat: undefined, bowl: undefined }]);

  const all = [...league, ...tours];
  assert.deepEqual(pick(all, "2026-12-30").map((m) => m.id.match(/\d+/)![0]), ["2", "3", "4", "1"]);
  assert.deepEqual(about(all, "BBL").map((m) => m.competition), ["Big Bash League"]);
  assert.equal(about(all, "India cricket").length, 2);
  assert.ok(isCricket("IPL") && isCricket("cricket") && !isCricket("AI"));
  assert.ok(aboutMatch("SA vs IND 2nd T20I Highlights", tours) && !aboutMatch("India in space", tours));
  assert.ok(isCricketTalk("Stars win the match by 62 runs") && !isCricketTalk("Brent crude settled at $89.66/bbl"));
});
