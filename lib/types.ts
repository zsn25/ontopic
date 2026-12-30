export type SourceId = "youtube" | "bluesky" | "mastodon" | "facebook" | "instagram" | "x";
export type Kind = "video" | "image" | "text";

export type FeedItem = {
  id: string;
  source: SourceId;
  kind: Kind; // decides the shape of the post on screen
  topic?: string; // the keyword that found this post
  title: string;
  text: string;
  linkTitle?: string; // title of a page the post links to
  creator: string;
  creatorUrl: string | null;
  avatar?: string;
  url: string; // the original post
  publishedAt: string | null;
  followers?: number; // of the creator, or of the person who shared the post
  official?: boolean; // the topic's own channels, such as a music label; shown before everything else
  score?: number; // higher is better; see lib/trust.ts
  image: { url: string; alt: string; width: number; height: number; count: number } | null;
  embedUrl: string | null; // a player or official embed
  sharedBy?: { name: string; url: string; text: string; at: string }; // who shared the link on Bluesky
};

export type SourceStatus = { source: SourceId; ok: boolean; count: number; message: string | null };
export type FeedResponse = { keywords: string[]; items: FeedItem[]; sources: SourceStatus[]; summary: boolean };
export type SummaryPoint = { text: string; sources: string[] }; // sources are post ids
export type Trend = { title: string; about: string; url: string };
export type Side = {
  name: string;
  score?: string; // "179/6 (20 overs)", or "228 & 346" in a Test
  bat?: string; // best batter, "Marizanne Kapp 71 (39)"
  bowl?: string; // best bowler, "Chloe Tryon 5/16"
};
export type Match = {
  id: string;
  international: boolean;
  competition: string; // "3rd T20I" or "Big Bash League"
  sides: [Side, Side];
  ground: string;
  from: string; // first and last day at the ground, as 2026-12-30
  to: string;
  result: string | null; // null until someone has written it down
  url: string; // the scorecard
};
