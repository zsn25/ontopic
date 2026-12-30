import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource-variable/figtree/index.css";
import "@fontsource/old-standard-tt/latin-700.css";
import { NAME, TAGLINE } from "../lib/brand.ts";
import "./globals.css";

export const metadata: Metadata = {
  title: `${NAME}. ${TAGLINE}`,
  description: "Follow any topic across YouTube, Instagram, X, Facebook, Bluesky, Mastodon and Lemmy.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#5b23e0" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-night font-sans text-base leading-normal text-white">{children}</body>
    </html>
  );
}
