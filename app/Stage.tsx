"use client";

import { useEffect, useState } from "react";
import { ownBackdrop, type Backdrop } from "../lib/backdrop.ts";

/** The top of the feed, lying on a photo of the topic: a stadium for cricket, a concert for music. */
export default function Stage({ keyword, newsroom, spare, children }: { keyword: string; newsroom: boolean; spare?: string; children: React.ReactNode }) {
  const [found, setFound] = useState<{ keyword: string; backdrop: Backdrop | null } | null>(null);
  const own = keyword ? ownBackdrop(keyword) : null;
  const needsSearch = keyword !== "" && !own;

  useEffect(() => {
    if (!needsSearch) return;
    const stop = new AbortController();
    fetch(`/api/backdrop?q=${encodeURIComponent(keyword)}`, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : { backdrop: null }))
      .then(({ backdrop }) => setFound({ keyword, backdrop }))
      .catch(() => { if (!stop.signal.aborted) setFound({ keyword, backdrop: null }); });
    return () => stop.abort();
  }, [keyword, needsSearch]);

  const known = own !== null || found?.keyword === keyword;
  // No photo of the topic? Use the picture of its top story, so soft that only the colours are left.
  const photo = own ?? (known ? found!.backdrop : null) ?? (known && spare ? { url: spare, tall: false } : null);
  const soft = photo?.tall || (photo !== null && photo.url === spare);
  return (
    <div className={`relative isolate overflow-hidden ${newsroom ? "newsroom" : `stage flex min-h-80 flex-col text-white sm:min-h-104 ${known && !photo ? "bg-violet" : "bg-night"}`}`}>
      {photo && (
        <div key={photo.url} aria-hidden="true" className="backdrop absolute inset-0 -z-10">
          {/* A tall photo is usually a person. Fill the back softly, and show the whole person at the side. */}
          <img src={photo.url} alt="" className={`absolute inset-0 size-full object-cover ${soft ? "scale-110 object-[50%_20%] blur-2xl" : "object-center"}`} />
          {photo.tall && <img src={photo.url} alt="" className="backdrop-person absolute top-0 right-0 h-112 max-w-[70%] object-contain object-top-right sm:h-144" />}
          <div className="backdrop-shade absolute inset-x-0 top-0 -bottom-px" />
        </div>
      )}
      {children}
      {photo?.credit && (
        <p className="mx-auto mt-auto w-full max-w-[78rem] px-4 pb-3 text-right text-xs text-white/80 sm:px-6">
          Background: <a href={photo.credit.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{photo.credit.title}, Wikimedia Commons</a>
        </p>
      )}
    </div>
  );
}
