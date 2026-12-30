# OnTopic: topic-based social feed

A working prototype that brings recent posts on your topics from seven platforms into one feed: YouTube, Instagram, X, Facebook, Bluesky, Mastodon and Lemmy. Matching words are marked in each topic's colour, so you can see why a post is there.

Live: https://ontopic.vercel.app

## Run it

You need Node.js 22.18 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Everything except YouTube works without any key.

### Add YouTube (free)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable **YouTube Data API v3**.
2. Create an API key and restrict it to that API.
3. Copy `.env.example` to `.env.local` and paste the key after `YOUTUBE_API_KEY=`.
4. Restart the app.

The key stays on the server and is never sent to the browser. `.env.local` is ignored by git.

### Add the AI summary (optional)

"What people are saying" is hidden until you set `SUMMARY_API_URL`, `SUMMARY_API_KEY` and `SUMMARY_MODEL`. Any AI service with the common "chat completions" format should work.

## Try these

- Start with `latest AI updates`, then add `climate, robotics`
- Remove every topic to see the start screen
- Add a public Instagram, Facebook or X post link to the feed

## How posts are chosen

Thousands of posts a day use a word like "cricket", so the word alone is not enough.

1. **Only established accounts.** YouTube channels with 500,000+ subscribers; verified Bluesky accounts; Mastodon accounts with 1,000+ followers; for Instagram, X and Facebook, known official and news accounts, or a verified sharer. If a topic has fewer than five of these, the next best are allowed, but never the smallest.
2. **This week first, then relevance.** The best posts of the last 7 days come before older ones (`bestFirst` in `lib/layout.ts`). If a platform has nothing new this week, up to two of its posts from the week before keep a place near the top. Among them, a post scores most when its title is about the topic, its creator writes about the topic, and it has a story or picture. Then come followers, views and likes, and each day of age takes some off (`lib/trust.ts`). Typing "latest" or "today", as in "latest AI updates", turns on "Newest first", which sorts by time alone.
3. **Official first.** "music" starts with YouTube's own charts for India and the US, "film" and "gaming" with trailers from the studios' channels, and "cricket" with highlights from the ICC, broadcasters and leagues (`lib/guide.ts`). The other topics on the globe, such as "space" or "marketing", read well-known channels on that subject, such as NASA or HubSpot, chosen by hand. Related videos and posts follow. A search for a song or singer looks at songs of any age.
4. **Cricket starts with scorecards.** Internationals, then leagues such as the IPL and Big Bash, then yesterday's results and tomorrow. Each card shows both scores, the best batter and the best bowler, read from Wikipedia. Videos under a minute and "live score" streams are left out.
5. **No swearing.** One list of rude words, in English and Hindi, is checked on every platform: title, text, link title, creator and sharer (`lib/clean.ts`).

## Where the data comes from

| Data | Service | Why |
|---|---|---|
| Videos | YouTube Data API | Official search with a free daily limit; also gives subscribers and views, used for ranking |
| Scores | [Wikipedia](https://en.wikipedia.org/wiki/Portal:Sports) (CC BY-SA): cricket, field hockey, kabaddi and badminton | Open, with links to the scorecards |
| Scores | [TheSportsDB](https://www.thesportsdb.com) free service: the newest result of big football leagues, the NBA, NFL, NHL and MLB, and some basketball, ice hockey, volleyball and handball matches | A documented, free API |
| Posts | Mastodon public hashtags | Open and free |
| Posts | Bluesky public search (people who write about the topic and verified accounts; the top posts of the last 3 and 14 days; cricket 2) | Open and free, no key |
| Posts | [Lemmy](https://join-lemmy.org) public search (communities like Reddit; the best-voted posts of the last week and month) | Open and free, no key |
| Instagram, X, Facebook | Public posts whose links people shared on Bluesky, checked with each platform's official embed service | These platforms have no free public search; scraping would break their rules |
| Trending topics | Bluesky | Open and free; hidden if unavailable |

## How the code is organised

- `lib/http.ts`: timeouts, saved results, shared requests
- `lib/sources.ts`: one function per platform
- `lib/trust.ts`: scores posts by followers, views or likes, and age
- `lib/known.ts`: official and news accounts we trust on Instagram, X and Facebook
- `lib/sports.ts`: which sport a topic is, and where its scores come from (`lib/boxes.ts` and `lib/cricket.ts` read Wikipedia)
- `lib/clean.ts`: hides posts with swear words
- `lib/allowance.ts`: how many new YouTube searches one visitor may start in a day
- `app/Matches.tsx`: the row of score cards
- `lib/bluesky.ts`: Bluesky search
- `lib/lemmy.ts`: Lemmy search; asks two servers and uses the first answer
- `lib/shared.ts`: finds shared Instagram, X and Facebook posts
- `lib/similar.ts`: removes near-copies
- `lib/layout.ts`: chooses the top stories, the first post, which short posts are coloured, and the two columns
- `lib/popular.ts`: finds words used often in the feed
- `lib/highlight.ts`: marks matching words in each topic's colour
- `lib/summary.ts`: asks the AI for three points and checks its sources
- `lib/embed.ts`: checks Facebook, Instagram and X links
- `app/api/*`: the server routes
- `app/page.tsx` and the files beside it: the screen (styled with Tailwind)
- `app/Globe.tsx`: the globe with topics pinned around it: spinning, dragging, taps and keyboard
- `app/earth.ts`: draws the Earth with day and night using WebGL, built into browsers (no 3D library)
- `app/Deck.tsx`: the 3D deck of top stories
- `app/tilt.ts`: cards lean towards the mouse; off for touch and for people who turn motion off
- `lib/brand.ts`: the app's name, in one place

Run the logic tests with `npm test`.

## Photos

The five subject photos in `public/subjects` are free to use (CC0 or public domain), made smaller for the web:

- [Technology](https://www.rawpixel.com/image/5966842/computer-circuit-board-macro), [sport](https://www.rawpixel.com/image/11189703/jane-day-charity-cricket-game) and [business](https://www.rawpixel.com/image/3290484/free-photo-image-banister-boardwalk-bridge) from rawpixel
- [Science](https://stocksnap.io/photo/space-galaxy-EGT98NP9TX) by NASA, from StockSnap
- [Culture](https://commons.wikimedia.org/wiki/File:Interior,_Wellington_Opera_House_03.jpg) from Wikimedia Commons

The top of the feed shows the topic itself. Popular topics have a photo in `public/topics`, all free to use: [music](https://stocksnap.io/photo/concert-singer-WJO2RVRV0A), [AI](https://stocksnap.io/photo/futuristic-circuits-OZPRB0FQZK), [robotics](https://stocksnap.io/photo/robot-technology-WUBMLJRYEK), [cybersecurity](https://stocksnap.io/photo/computer-code-AWXC4NOFZN), [football](https://stocksnap.io/photo/soccer-stadium-UBTHHULIFA), [tennis](https://stocksnap.io/photo/people-man-K8IVMXM8A5), [climate](https://stocksnap.io/photo/iceberg-ocean-SADCRYGJ8O), [health](https://stocksnap.io/photo/man-tying-HBIG7JZ1TX), [startups](https://stocksnap.io/photo/macbook-laptop-POB2Y8A2NU), [investing](https://stocksnap.io/photo/bull-cattle-ZI7IGOEOD7), [marketing](https://stocksnap.io/photo/timessquare-newyork-VVFXBWXLK2), [film](https://stocksnap.io/photo/architecture-building-LZDG3B8SXI), [gaming](https://stocksnap.io/photo/sony-playstation-RCTXTLCXH6), [books](https://stocksnap.io/photo/stacked-books-DGF2LFZ6JJ) (StockSnap, CC0), [cricket](https://commons.wikimedia.org/wiki/File:27_Headingley_Test_2012.jpg) and [space](https://commons.wikimedia.org/wiki/File:Hubble_Captures_Spectacular_%22Landscape%22_in_the_Carina_Nebula_(2010-13-2718).tiff) (public domain, Wikimedia Commons). Any other topic uses the main photo of its Wikipedia page, with a link to the photo and its licence. If there is none, the top story's picture is used, softened. With several topics, the newest one decides (`lib/backdrop.ts`).

Team flags in `public/flags` are from [Flagpedia](https://flagpedia.net) (public domain).

The Earth is made from two NASA photos: [by day](https://commons.wikimedia.org/wiki/File:Land_ocean_ice_2048.jpg) and [by night](https://commons.wikimedia.org/wiki/File:Earthlights_dmsp_1994%E2%80%931995.jpg).

The first screen lies on real newspaper pages from the early 1900s. They are decoration, not live news, and Wikimedia Commons lists them as public domain: [running race](https://commons.wikimedia.org/wiki/File:Bay_to_Breakers_1912_newspaper.png), [climate](https://commons.wikimedia.org/wiki/File:19120614_Coal_consumption_affecting_climate_-_Plainfield_Courier_News_-_global_warming.jpg), [dinosaurs](https://commons.wikimedia.org/wiki/File:Brontosaurus_by_Charles_R._Knight_New-York_tribune.jpg), [seaside](https://commons.wikimedia.org/wiki/File:At_the_Seashore._F._Earl_Christy,_New_York_Tribune,_June_15,_1919.jpg), [Yosemite](https://commons.wikimedia.org/wiki/File:El_Capitan,_Yosemite,_New_York_Tribune,_September_28,_1919.jpg), [cartoons](https://commons.wikimedia.org/wiki/File:Among_Us_Mortals,_New_York_Tribune,_August_24,_1919.jpg), [bowling](https://commons.wikimedia.org/wiki/File:Thumheadline.jpg), [art](https://commons.wikimedia.org/wiki/File:The_Washington_Times_(1919)_%C2%AB_L%27affaire_des_faux_Rodin_%C2%BB_(B).jpg), [train](https://commons.wikimedia.org/wiki/File:Chicaco_Limited_NY_to_CHI.jpg), and two pages of [text](https://commons.wikimedia.org/wiki/File:Becker_Answers_Hylan%27s_Attack_On_Rent_Unions.jpg) and [headlines](https://commons.wikimedia.org/wiki/File:Morning_oregonian.jpg).

## Known limits

- A big account is not always a good one. Followers and views are a simple measure of trust, not proof.
- There are no live scores. Tennis, Formula 1, rugby, golf, UFC, boxing, athletics and others have no score cards, because I found no documented free source. An earlier version read ESPN's scoreboards; I removed them because ESPN does not document that service or give permission to use it. Football, basketball and others show only the newest result of each big league.
- Volunteers update Wikipedia, so a result can appear some hours after the match. It has no live scores.
- Topics match words, not meaning, so an off-topic post that contains the word can appear.
- "Updated" shows when the app last checked. To save free limits, YouTube searches can be up to 6 hours old, and official channels up to 1 hour.
- YouTube allows 100 searches a day, and each new topic uses one. Every topic on the globe still shows videos when they run out, because reading a channel or chart isn't a search. Topics people type themselves show the other platforms until the next day.
- One visitor can start 15 new YouTube searches a day; topics already searched in the last 6 hours don't count. The count is kept under a scrambled code for the visitor's address in Vercel's Runtime Cache, for one day. It is a simple limit: that cache can be cleared, it is separate for each region, and several people on one network share the 15. Many visitors together could still use up the 100.
- The list of rude words can miss new spellings, and it can't read words inside pictures or inside Facebook posts, which arrive without their text.
- Scores come from Wikipedia, whose editors usually add them after an innings or a match, so they are not live ball by ball.
- Bluesky's keyless search is not guaranteed; if it refuses, the feed says so and carries on.
- Instagram, X and Facebook show only posts that someone shared on Bluesky, not everything on those platforms. If Bluesky is down, these three stop too.
- Facebook doesn't give the creator or time, so the feed shows who shared the post and when.
- When a topic has few trusted posts, smaller accounts that write about it are let in. Some narrow topics, such as "quantum computing", still show very few posts once the YouTube searches run out.
- Mastodon searches by hashtag on one server (mastodon.social).
- Saved results live in memory: they are lost on restart and not shared between servers.
- Links people add are kept only in their own browser.
