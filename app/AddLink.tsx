"use client";

import { useState } from "react";
import type { FeedItem } from "../lib/types.ts";
import type { Topic } from "./pens.ts";

/** For a public Facebook, Instagram or X post that the feed didn't find by itself. */
export default function AddLink({ topics, onAdd }: { topics: Topic[]; onAdd: (item: FeedItem) => void }) {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/embed?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onAdd(data.item);
      setUrl("");
      setMessage("Added to the top of your feed.");
    } catch (e) {
      setMessage((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <details>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center underline decoration-soft underline-offset-4 hover:decoration-white hover:decoration-2">Add a post by link</summary>
      <form onSubmit={add} className="pb-4">
        <label htmlFor="link" className="mb-2 block">Paste a public Facebook, Instagram or X post. It's saved only in this browser, under {topics.map((t) => t.label).join(", ")}.</label>
        <div className="flex gap-2">
          <input id="link" value={url} onChange={(e) => setUrl(e.target.value)} required inputMode="url" autoComplete="off" placeholder="https://www.instagram.com/p/…"
            className="min-h-11 min-w-0 flex-1 rounded-full border border-soft bg-card px-4 placeholder:text-soft" />
          <button disabled={busy} className="min-h-11 rounded-full bg-white px-5 font-semibold whitespace-nowrap text-ink disabled:opacity-70">{busy ? "Checking…" : "Add post"}</button>
        </div>
        <p role="status" className="mt-2">{message}</p>
      </form>
    </details>
  );
}
