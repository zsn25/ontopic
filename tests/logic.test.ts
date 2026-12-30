import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePostLink, xPostTime } from "../lib/embed.ts";
import { htmlToText, mentions, parseKeywords, wantsNewest } from "../lib/keywords.ts";
import { clip, segments, shortLinks } from "../lib/highlight.ts";
import { type BlueskyPost, fromBluesky } from "../lib/bluesky.ts";
import { bestFirst, colouredPosts, isTidyTitle, leadWithPicture, newestFirst, topStories, twoColumns } from "../lib/layout.ts";
import { readBadminton, readBoxes } from "../lib/boxes.ts";
import { about, dates, isCricket, isCricketTalk, pick, readLeague, readTours } from "../lib/cricket.ts";
import { flagOf } from "../lib/flags.ts";
import { fromDatabase, order, sportOf } from "../lib/sports.ts";
import { isKnown } from "../lib/known.ts";
import { ownBackdrop, pickPhoto } from "../lib/backdrop.ts";
import { guideFor } from "../lib/guide.ts";
import { isAbout, relevance, score, seconds, trustedFirst } from "../lib/trust.ts";
import { fromLemmy } from "../lib/lemmy.ts";
import { popularWords } from "../lib/popular.ts";
import { dropCopies } from "../lib/similar.ts";
import { instagramCaption, instagramTime, xText } from "../lib/shared.ts";
import { aboutMatch, share, tidy } from "../lib/sources.ts";
import { maySearch, SEARCHES_PER_VISITOR, visitorOf, youtubeDay } from "../lib/allowance.ts";
import { isClean, isRude } from "../lib/clean.ts";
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
  // A post about the topic beats a newer one that only mentions it, but not for long: after three weeks the newer one wins.
  const same = { followers: 1_000_000, reactions: 10_000 };
  assert.ok(score({ ...same, relevance: 3, publishedAt: "2026-12-24T00:00:00Z" }, now) > score({ ...same, relevance: 1, publishedAt: at }, now));
  assert.ok(score({ ...same, relevance: 3, publishedAt: "2026-12-05T00:00:00Z" }, now) < score({ ...same, relevance: 1, publishedAt: at }, now));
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
  assert.ok(guideFor("music")!.isOfficial!.test("SZA - Low (Official Video)") && !guideFor("music")!.isOfficial!.test("My music room tour"));
  assert.equal(guideFor("imran hashmi song")?.category, "10");
  assert.equal(guideFor("pottery"), null);
  // Every other topic on the globe reads well-known channels, so it is full even when the daily searches are used up.
  for (const topic of ["AI", "robotics", "cybersecurity", "electric cars", "football", "tennis", "Formula 1", "space", "climate", "health", "startups", "investing", "marketing", "books"]) {
    const guide = guideFor(topic);
    assert.ok(guide?.everything && guide.channels!.length >= 4 && guide.channels!.every((id) => /^UC[\w-]{22}$/.test(id)), topic);
    assert.equal(new Set(guide.channels).size, guide.channels!.length, topic);
  }
  assert.equal(guideFor("football boots"), null); // a narrower topic is a normal search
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

test("a topic finds its sport", () => {
  const sports = ["IPL", "football", "NFL", "premier league", "real madrid", "NBA", "Formula 1", "hockey", "ice hockey", "PKL", "wimbledon", "live scores"].map(sportOf);
  assert.deepEqual(sports, ["Cricket", "Football", "American football", "Football", "Football", "Basketball", "Racing", "Hockey", "Ice hockey", "Kabaddi", "Tennis", "Sports"]);
  assert.ok([sportOf("AI"), sportOf("music"), sportOf("startups"), sportOf("space")].every((s) => s === null));
  assert.deepEqual([flagOf("South Africa Women"), flagOf("GER"), flagOf("England"), flagOf("West Indies"), flagOf("Leeds United")], ["za", "de", "gb-eng", undefined, undefined]);
});

test("a result from TheSportsDB has its score and winner, and an unfinished match is left out", () => {
  const event = { idEvent: "1", strLeague: "NBA", strHomeTeam: "Lakers", strAwayTeam: "Rockets", intHomeScore: "131", intAwayScore: "113", strTimestamp: "2026-12-30T03:30:00", dateEvent: "2026-12-30", strStatus: "FT" };
  const m = fromDatabase(event)!;
  assert.deepEqual([m.result, m.sides[0].won, m.source, m.url], ["Lakers won 131–113", true, "TheSportsDB", "https://www.thesportsdb.com/event/1"]);
  assert.equal(fromDatabase({ ...event, intHomeScore: "113" })?.result, "Draw");
  assert.equal(fromDatabase({ ...event, strStatus: "NS", intHomeScore: null }), null);
  assert.equal(fromDatabase({ ...event, strStatus: "2H" }), null);
  assert.deepEqual(order([m, { ...m, id: "new", start: "2026-12-31T00:00:00Z" }]).map((x) => x.id), ["new", "sportsdb:1"]);
});

test("hockey, kabaddi and badminton results are read from Wikipedia", () => {
  const [hockey] = readBoxes("{{fieldhockeybox\n| date    = 22 December 2026\n| team1   = {{fh-rt|NED}}\n| score   = 2–0\n| team2   = {{fh|GER}}\n| goals1  = [[Joep|Van der Elst]] {{fhgoal|FG|21|PC|32}}\n| stadium = [[Tarongers]]}}", "2026–27 Men's FIH Pro League");
  assert.deepEqual([hockey.competition, hockey.sides[0].name, hockey.sides[0].facts, hockey.result, hockey.ground], ["FIH Pro League", "Netherlands", [["Goals", "Van der Elst 21' 32'"]], "Netherlands won 2–0", "Tarongers"]);
  const [kabaddi] = readBoxes("{{Kabaddiresult\n|date= 26 September\n|team1= {{WKabaddi-rt|IND}}\n|score= 37–34\n|team2= {{WKabaddi|IRI}}\n|stadium= Tokai\n}}", "Kabaddi at the 2026 Asian Games – Women's tournament");
  assert.deepEqual([kabaddi.from, kabaddi.competition, kabaddi.result], ["2026-09-26", "Asian Games", "India Women won 37–34"]);
  const [final] = readBadminton("| dates = 9–13 December\n===Men's singles===\n{{4TeamBracket-Tennis3\n| RD2-team1 = {{flagicon|INA}} [[Alwi Farhan]]\n| RD2-score1-1 = 9\n| RD2-score1-2 = 9\n| RD2-team2 = '''{{flagicon|DEN}} [[Anders Antonsen]]'''\n| RD2-score2-1 = '''21'''\n| RD2-score2-2 = '''21'''\n}}", "2026 BWF World Tour Finals");
  assert.deepEqual([final.competition, final.to, final.sides[1].flag, final.sides[1].score, final.result], ["Men's singles final, World Tour Finals", "2026-12-13", "dk", "21 21", "Anders Antonsen won"]);
});

test("Lemmy posts are kept only when they are about the topic, liked and clean", () => {
  const post = (name: string, score = 50, more = {}, community = "Art Share") => ({
    post: { id: 1, name, body: "See ![](https://a.b/c.png) my [new bowl](https://a.b)", published: "2026-12-20T10:00:00Z", nsfw: false, removed: false, deleted: false, ap_id: "https://lemmy.world/post/1", language_id: 37, ...more },
    creator: { name: "ann", actor_id: "https://lemmy.world/u/ann", bot_account: false },
    community: { name: community.toLowerCase(), title: community, nsfw: false }, counts: { score, comments: 2 },
  });
  const kept = fromLemmy(post("My first pottery bowl"), "pottery");
  assert.deepEqual([kept?.source, kept?.creator, kept?.url, kept?.text], ["lemmy", "ann", "https://lemmy.world/post/1", "See  my new bowl"]);
  assert.ok(fromLemmy(post("What do you think?", 50, {}, "Pottery"), "pottery")); // posted in a community about the topic
  assert.equal(fromLemmy(post("A phone tray"), "pottery"), null);
  assert.equal(fromLemmy(post("My first pottery bowl", 1), "pottery"), null);
  assert.equal(fromLemmy(post("My first pottery bowl", 50, { nsfw: true }), "pottery"), null);
  assert.equal(fromLemmy(post("Pottery aus Berlin", 50, { language_id: 32 }), "pottery"), null);
});

test("looser rules are used only while a topic has too few posts", () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  assert.deepEqual(trustedFirst(all, (n) => n <= 5, () => true, 5, () => true), [1, 2, 3, 4, 5]);
  assert.deepEqual(trustedFirst(all, (n) => n <= 2, (n) => n <= 4, 5), [1, 2, 3, 4]);
  assert.deepEqual(trustedFirst(all, (n) => n <= 2, (n) => n <= 4, 5, (n) => n <= 6), [1, 2, 3, 4, 5, 6]);
});

test("posts of the last 7 days come before older ones, and \"latest\" asks for the newest", () => {
  const now = Date.parse("2026-12-31T00:00:00Z");
  const post = (id: string, source: FeedItem["source"], day: string) => ({ id, source, kind: "text", title: "", text: "", publishedAt: `2026-12-${day}T00:00:00Z`, image: null }) as unknown as FeedItem;
  const all = [post("oldA", "youtube", "10"), post("a", "youtube", "25"), post("b", "bluesky", "28"), post("oldB", "lemmy", "20"), post("oldC", "mastodon", "02"), post("c", "bluesky", "30")];
  assert.deepEqual(bestFirst(all, now).map((i) => i.id), ["a", "b", "oldB", "c", "oldA", "oldC"]); // Lemmy has nothing new, so its newest one is kept near the top
  assert.deepEqual(newestFirst(all).map((i) => i.id), ["c", "b", "a", "oldB", "oldA", "oldC"]);
  assert.ok(["latest AI updates", "AI today", "Newest robots", "new videos about chess"].every(wantsNewest));
  assert.ok(!["AI", "New York", "new zealand cricket", "newspapers"].some(wantsNewest));
  assert.deepEqual(parseKeywords("New York, new AI videos"), ["New York", "AI"]);
});

test("swear words are found on every platform, and harmless words are left alone", () => {
  for (const bad of ["Fuck AI", "this is fucking great", "f*ck this", "f**k", "unfuckingbelievable", "bullshit", "Sh*t happens", "what an asshole", "NSFW art", "तू चूतिया है"]) assert.ok(isRude(bad), bad);
  for (const fine of ["Fukushima and Fukuoka", "Scunthorpe United", "shiitake mushrooms", "a mishit to cover", "Dick Van Dyke", "blue tits", "class assessment", "F.K. Partizan", "cocktail bar", "flame retardant"]) assert.ok(!isRude(fine), fine);
  const post = { title: "", text: "Good news", creator: "Ann", image: null } as unknown as FeedItem;
  assert.ok(isClean(post));
  assert.ok(!isClean({ ...post, linkTitle: "The shit show" }) && !isClean({ ...post, sharedBy: { name: "Bo", url: "", text: "wtf", at: "" } }));
});

test("one visitor can start only a few new YouTube searches a day, and repeated topics are free", async () => {
  const from = (ip: string) => visitorOf(new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` }));
  assert.ok(from("1.2.3.4") !== from("1.2.3.5") && !from("1.2.3.4").includes("1.2.3.4"));
  assert.equal(from("2001:db8:1:2:3::1"), from("2001:db8:1:2:9::7")); // one home
  assert.equal(youtubeDay(new Date("2026-12-31T07:59:00Z")), "2026-12-30"); // still yesterday in California
  const asked = await Promise.all(Array.from({ length: SEARCHES_PER_VISITOR + 5 }, (_, i) => maySearch(from("1.2.3.4"), `topic ${i}`)));
  assert.equal(asked.filter(Boolean).length, SEARCHES_PER_VISITOR); // even when asked at the same moment
  assert.ok(await maySearch(from("1.2.3.4"), "Topic 0"));
  assert.ok(!(await maySearch(from("1.2.3.4"), "something else")));
  assert.ok(await maySearch(from("1.2.3.5"), "something else"));
});
