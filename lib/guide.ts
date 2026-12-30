import { isCricket } from "./cricket.ts";

// For some topics people expect the real thing first: "music" means songs, not people talking about music.
// The guide says where YouTube keeps it. Every other topic is a normal search, ranked by relevance.

// YouTube allows only 100 searches a day, but reading a chart or a channel's own uploads doesn't use one.

export type Guide = {
  chart?: string; // a YouTube category with an official chart of popular videos
  channels?: string[]; // official channels, whose newest uploads we read
  category?: string; // search only this YouTube category, and any age, because a good song can be old
  days: number; // how far back to look
  isOfficial: RegExp; // what the title of an official video says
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

export function guideFor(keyword: string): Guide | null {
  if (isCricket(keyword)) return { channels: CRICKET, days: 3, isOfficial: /\bhighlights?\b/i };
  // Only the plain topic uses the chart: "jazz music" is better answered by a search.
  if (/^(new |top |popular |official |latest )?(music|songs?)$/i.test(keyword)) return { chart: "10", days: 30, isOfficial: SONG };
  if (/\b(music|songs?|gaan[ae]|ghazals?|qawwali|albums?|singers?|k-?pop|hip-?hop|rap)\b/i.test(keyword)) return { category: "10", days: 30, isOfficial: SONG };
  if (/^(new |latest )?(films?|movies?|cinema|(film |movie )?trailers?)$/i.test(keyword)) return { channels: FILM, days: 30, isOfficial: TRAILER };
  if (/^(new |latest )?(gaming|(video ?)?games?)$/i.test(keyword)) return { channels: GAMES, days: 30, isOfficial: TRAILER };
  return null;
}
