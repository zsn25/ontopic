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
  image: { url: string; alt: string; width: number; height: number; count: number } | null;
  embedUrl: string | null; // a player or official embed
  sharedBy?: { name: string; url: string; text: string; at: string }; // who shared the link on Bluesky
};

export type SourceStatus = { source: SourceId; ok: boolean; count: number; message: string | null };
export type FeedResponse = { keywords: string[]; items: FeedItem[]; sources: SourceStatus[]; summary: boolean };
export type SummaryPoint = { text: string; sources: string[] }; // sources are post ids
export type Trend = { title: string; about: string; url: string };
