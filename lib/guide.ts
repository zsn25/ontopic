import { isCricket } from "./cricket.ts";

// For some topics people expect the real thing first: "music" means songs, not people talking about music.
// The guide says where YouTube keeps it. Every other topic is a normal search, ranked by relevance.

// YouTube allows only 100 searches a day, but reading a chart or a channel's own uploads doesn't use one.

export type Guide = {
  chart?: string; // a YouTube category with an official chart of popular videos
  channels?: string[]; // official channels, whose newest uploads we read
  category?: string; // search only this YouTube category, and any age, because a good song can be old
  days: number; // how far back to look
  isOfficial?: RegExp; // what the title of an official video says
  everything?: true; // these channels are only about this topic, so all their videos fit and no search is needed
};

const SONG = /\b(official|officiel|oficial|lyrical?|lyrics?|music video|audio|full song|video song|visuali[sz]er|m\/?v)\b/i;
const TRAILER = /\b(trailer|teaser|first look)\b/i;

const CRICKET = [
  "UCt2JXOLNxqry7B_4rRZME3Q", // ICC
  "UCkBY0aHJP9BwjZLDYxAQrKg", // cricket.com.au
  "UCmqfX0S3x0I3uwLkPdpX03w", // Star Sports
  "UC0PTktRYpZXb6On0_zFKWIg", // JioHotstar
  "UC_WKb6N9iTGc77hxwXLDrbA", // Sony Sports Network
  "UCF10AG_t1AYW3mlmX7g1VJA", // FanCode
  "UCkd4takjjF1EGD1TKIK2QiA", // Sky Sports Cricket
  "UCZH6G3Z5XINU6r92QN1l5Lw", // SuperSport
  "UCv5-1Ypl3Adf4uGaR_H0mlg", // The Big Bash
];
const FILM = [
  "UCWOA1ZGywLbqmigxE4Qlvuw", // Netflix
  "UCjmJDM5pRKbUlVIzDYYWb6g", // Warner Bros.
  "UCvC4D8onUfXzvjTOM-dBfEA", // Marvel Entertainment
  "UCz97F7dMxBNOfGYu3rx8aCw", // Sony Pictures
  "UCq0OueAsdxH6b8nyAspwViw", // Universal Pictures
  "UCuPivVjnfNo4mb3Oog_frZg", // A24
  "UCF9imwPMSGz4Vq1NiTWCC7g", // Paramount Pictures
  "UC2-BeLxzUBSs0uSrmzWhJuQ", // 20th Century Studios
  "UCbTLwN10NoCU4WDzLf1JMOA", // YRF
  "UCKQKIY2YlI4L5QVg7hhfjrQ", // Dharma Productions
];
const GAMES = [
  "UC-2Y8dQb0S6DtpxNgAKoJKA", // PlayStation
  "UCjBp_7RuDBUYbd1LegWEJ8g", // Xbox
  "UCGIY_O-8vW4rfX98KlMkvRg", // Nintendo of America
  "UC6VcWc1rAoWdBCM0JxrRQ3A", // Rockstar Games
  "UC0KU8F9jJqSLS11LRXvFWmg", // Ubisoft
  "UCKy1dAqELo0zrOtPkf0eTMw", // IGN
  "UCbu2SsF-Or3Rsn3NxqODImw", // GameSpot
];

// The topics on the globe. Each channel was picked by hand because it is well known and stays on its subject.
const EXPERTS: [RegExp, string[]][] = [
  [/^(ai|artificial intelligence)$/i, [
    "UCXZCJLdBC09xxGZ6gcdrc6A", // OpenAI
    "UCP7jMXSY2xbc3KCAE0MHQ-A", // Google DeepMind
    "UCrDwWp7EBBv4NwvScIpBDOA", // Anthropic
    "UCbfYPyITQ-7l4upoX8nvctg", // Two Minute Papers
    "UCNJ1Ymd5yFuUPtn21xtRbbw", // AI Explained
    "UCawZsQWqfGSbCI5yjkdVkTA", // Matthew Berman
    "UCLKPca3kwwd-B59HNr-_lvA", // AI Engineer
  ]],
  [/^(robotics|robots?)$/i, [
    "UC7vVhkEfw4nOGp8TyDk7RcQ", // Boston Dynamics
    "UCsMbp4V8oxzHCMdOUP-3oWw", // Unitree Robotics
    "UCYlq-KmwPjc1DtsGmthFqSQ", // Figure
    "UCN-StetwWuVYf-MU2_NVj4A", // Agility
    "UCM_CsBtYQd5zVuYdwmNpT6g", // ABB Robotics
    "UC6HrPPoLdjNynZCvUrJbmBw", // KUKA
    "UCHA7zyPRS3VPDvl4ehss-zw", // FIRST Robotics Competition
  ]],
  [/^(cyber ?security|hacking)$/i, [
    "UC9x0AN7BWHpCDHSm9NiJFJQ", // NetworkChuck
    "UCVeW9qkBjo3zosnqUbG7CFw", // John Hammond
    "UCP7WmQ_U4GB3K51Od9QvM0w", // David Bombal
    "UC3s0BtrBJpwNDaflRSoiieQ", // Hak5
    "UC0ArlFuFYMpEewyRBzdLHiw", // The Cyber Mentors
    "UC6biysICWOJ-C3P4Tyeggzg", // Low Level
    "UCJ6q9Ie29ajGqKApbLqfBOg", // Black Hat
    "UC6Om9kAkl32dWlDSNlDS9Iw", // DEF CON
  ]],
  [/^(electric (cars?|vehicles?)|evs?)$/i, [
    "UCzz4CoEgSgWNs9ZAvRMhW2A", // Everything Electric Cars
    "UCn2YKsCiDpL3UjxIm4-RCoQ", // Everything Electric Tech
    "UCVRZKu68-4tQIk7_3CJ_wKA", // Out of Spec Reviews
    "UCG1QcV31eoSaX4rE8avQL4A", // Bjørn Nyland
    "UC5WjFrtBdufl6CZojX3D8dQ", // Tesla
    "UCigsK5EITQdgrY6f5qwRxkw", // Electric Vehicle Man
  ]],
  [/^(football|soccer)$/i, [
    "UCpcTrCXblq78GZrTUTLWeBw", // FIFA
    "UCG5qGWdu8nIRZqJ_GgDwQ-w", // Premier League
    "UCyGa1YEx9ST66rYrJTGIKOw", // UEFA
    "UCNAf1k0yIjyGu3k9BwAg3lg", // Sky Sports Premier League
    "UCBJeMCIeLQos7wacox4hmLQ", // Serie A
    "UC6UL29enLNe4mqwTfAyeNuw", // Bundesliga
    "UC4i_9WvfPRTuRWEaWyfKuFw", // TNT Sports Football
    "UCJk-aQ7NZtqYtpcqKDt_vZg", // Indian Super League
  ]],
  [/^tennis$/i, [
    "UCbcxFkd6B9xUU54InHv4Tig", // Tennis TV
    "UCaBIVVpHjq6j3tSyxwTE-8Q", // WTA
    "UCeTKJSW1NTAkf27nNmjWt5A", // Australian Open
    "UCF3K1Jf8hjFW8qliei8fQ3A", // Roland-Garros
    "UCXbboag48Qlr78zzz6SkzkQ", // US Open
    "UCNa8NxMgSm7m4Ii9d4QGk1Q", // Wimbledon
    "UCY_5h5zaSwN7Or4kIJDYNXA", // ATP Tour
  ]],
  [/^(f1|formula ?(1|one))$/i, [
    "UCB_qr75-ydFVKSF9Dmo6izg", // Formula 1
    "UC3kxJQ9RfaS5CKeYbbFMi4Q", // Sky Sports F1
    "UC7_VGkwCoKfqh1eZEkzey3A", // Mercedes
    "UCQIyqMWCdx1GBvbw_Yi6lEA", // Red Bull Racing
    "UCaTxfj0BzL-MaCy-YUqPRoQ", // The Race
    "UC8dxVgZl9u5HeCOXnosCtuQ", // McLaren
    "UCU56G7ZKkB7xkua6EhMz5dg", // Racing Bulls
    "UC8pLH6_Dz4QwKYE-dtcaxeg", // Aston Martin
  ]],
  [/^space$/i, [
    "UCLA_DiR1FfKNvjuUpBHmylQ", // NASA
    "UCtI0Hodo5o5dUb67FeUjDeA", // SpaceX
    "UCIBaDdAbGlFDeS33shmlD0A", // European Space Agency
    "UCxzC4EngIsMrPmbm6Nxvb-A", // Scott Manley
    "UCSUu1lih2RifWkKtDOJdsBA", // NASASpaceflight
    "UC-9b7aDP6ZN0coj9-xFnrtw", // Astrum
    "UC7_gcs09iThXybpVgjHZ_7g", // PBS Space Time
    "UC6uKrU_WqJ1R2HMTY3LIx5Q", // Everyday Astronaut
  ]],
  [/^climate( change)?$/i, [
    "UCuVLG9pThvBABcYCm7pkNkA", // Climate Town
    "UCRBwLPbXGsI2cJe9W1zfSjQ", // Just Have a Think
    "UCpxYSWgxVt3Pyn1ovXsGQ0g", // PBS Terra
    "UCb72Gn5LXaLEcsOuPKGfQOg", // DW Planet A
    "UC9V3x9HelwEk3Z6EknB_1Cg", // UN Environment Programme
    "UCCu5wtZ5uOWZp_roz7wHPfg", // ClimateAdam
    "UCRRr_xrOm66qaigIbwFLvbQ", // Simon Clark
  ]],
  [/^health$/i, [
    "UC07-dOwgza1IguKA86jqxNA", // World Health Organization
    "UC8fQzKHIhSoZeSq3bwQx4mw", // Mayo Clinic
    "UC0QHWhjbe5fGJEPz3sVb6nw", // Doctor Mike
    "UCxyiSz4m161Z6frOsFxJpgw", // Cleveland Clinic
    "UCATNzbTbfeoMhNonZGZmrhA", // Johns Hopkins Medicine
    "UCbVg41jzM8UroywvEr73Pdw", // NHS
    "UCzaH06jOrwGOgzbXwS_ga_w", // WebMD
  ]],
  [/^start-?ups?$/i, [
    "UCcefcZRL2oaA_uBNeo5UOWg", // Y Combinator
    "UCCjyq_K1Xwfg8Lndy7lKMpA", // TechCrunch
    "UC9cn0TuPq4dnbTY-CBsm8XA", // a16z
    "UCf0PBRjhf0rF8fWBIxTuoWA", // 20VC
    "UC9pxOEHrjsl7YKBSc7sl_KQ", // YourStory
    "UCWrF0oN6unbXrWsTN7RctTw", // Sequoia Capital
  ]],
  [/^invest(ing|ments?)$/i, [
    "UCFCEuCsyWP0YkP3CZ3Mr01Q", // The Plain Bagel
    "UC59YUBhNLMkS2Q8NBWBGHAA", // Zerodha
    "UCToe3dspZyw2L_JY-JmP3Mw", // Charles Schwab
    "UCxv9T8da7658T9R8LQT_3PQ", // ET Money
    "UCwAdQUuPT6laN-AQR17fe1g", // Pranjal Kamra
    "UCDXTQ8nWmx_EhZ2v-kp7QxA", // Ben Felix
  ]],
  [/^(digital )?marketing$/i, [
    "UCVeuau7DLrg7zlAjxxDbdww", // HubSpot Marketing
    "UCl-Zrl0QhF66lu1aGXaTbfw", // Neil Patel
    "UCWquNQV8Y0_defMKnGKrFOQ", // Ahrefs
    "UCj7v9UM1aGx6GR-nsY-9u8w", // Semrush
    "UCgl9rHdm9KojNRWs56QI_hg", // Google Ads
    "UCS3lFRhXKfCZ8FvRqPjy9NA", // Social Media Examiner
    "UCjzMc58B0E8ikYtW20_dUfg", // Exposure Ninja
  ]],
  [/^books?$/i, [
    "UChTmMMt5nuRBEdmCItFHmAw", // Penguin Books UK
    "UCBj244LMgn9I1JfPNeLMyew", // Jack Edwards
    "UC7meg6KOPt_CRTLcEiy2lGg", // Ariel Bissett
    "UCx0g6-WY4RMUBM9j2PmFusA", // The Booker Prizes
    "UC4OnzY1OgwUE0XPAHpqlcvQ", // Penguin Random House
    "UCrY6MKSkOlKDBISvM2zEgoQ", // Better Than Food
    "UCw--xPGVVxYzRsWyV1nFqgg", // Daniel Greene
  ]],
];

export function guideFor(keyword: string): Guide | null {
  if (isCricket(keyword)) return { channels: CRICKET, days: 3, isOfficial: /\bhighlights?\b/i };
  // Only the plain topic uses the chart: "jazz music" is better answered by a search.
  if (/^(new |top |popular |official |latest )?(music|songs?)$/i.test(keyword)) return { chart: "10", days: 30, isOfficial: SONG };
  if (/\b(music|songs?|gaan[ae]|ghazals?|qawwali|albums?|singers?|k-?pop|hip-?hop|rap)\b/i.test(keyword)) return { category: "10", days: 30, isOfficial: SONG };
  if (/^(new |latest )?(films?|movies?|cinema|(film |movie )?trailers?)$/i.test(keyword)) return { channels: FILM, days: 30, isOfficial: TRAILER };
  if (/^(new |latest )?(gaming|(video ?)?games?)$/i.test(keyword)) return { channels: GAMES, days: 30, isOfficial: TRAILER };
  const experts = EXPERTS.find(([topic]) => topic.test(keyword.trim()));
  return experts ? { channels: experts[1], days: 60, everything: true } : null;
}
