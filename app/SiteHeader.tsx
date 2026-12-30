import { NAME } from "../lib/brand.ts";

/** The bright top of the page: the name, one action, then the big sentence. */
export default function SiteHeader({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <header className="bg-violet text-white in-[.newsroom]:bg-transparent in-[.stage]:bg-transparent">
      <div className="mx-auto max-w-[78rem] px-4 pt-1 pb-3 sm:px-6 sm:pt-3 sm:pb-6">
        <div className="mb-1 flex min-h-11 items-center justify-between sm:mb-5 in-[.newsroom]:mb-3 in-[.newsroom]:rounded-2xl in-[.newsroom]:bg-night in-[.newsroom]:px-4 in-[.newsroom]:py-1">
          <p className="flex items-center gap-2 font-head text-xl font-extrabold">
            <svg viewBox="0 0 32 32" aria-hidden="true" className="size-8"><path d="M2 10h28v12H2z" className="fill-pen-0" /><path d="M7 5h18M7 27h11" className="stroke-white stroke-3" /><path d="M7 16h18" className="stroke-ink stroke-3" /></svg>
            {NAME}
          </p>
          {action}
        </div>
        {children}
      </div>
    </header>
  );
}
