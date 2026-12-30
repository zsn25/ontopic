// "latest AI updates, #robotics" -> ["AI", "robotics"]

const FILLER = new Set(["latest", "recent", "new", "newest", "updates", "update", "news", "about", "on", "the", "posts", "videos", "trending"]);
export const MAX_KEYWORDS = 5;

export function parseKeywords(raw: string): string[] {
  const seen = new Map<string, string>();
  for (const part of raw.slice(0, 200).split(/[,\n#]+/)) {
    const words = part.replace(/[^\p{L}\p{M}\p{N}+.\- ]/gu, " ").split(/\s+/).filter(Boolean);
    const useful = words.filter((w) => !FILLER.has(w.toLowerCase()));
    // If every word was filler ("news"), keep what the person typed.
    const keyword = (useful.length ? useful : words).join(" ");
    if (keyword && !seen.has(keyword.toLowerCase())) seen.set(keyword.toLowerCase(), keyword);
  }
  return [...seen.values()].slice(0, MAX_KEYWORDS);
}

/**
 * Finds a keyword as a whole word, so "AI" doesn't match "airport".
 * "machine learning" also matches "machine-learning" and "#MachineLearning".
 */
export function wordPattern(keywords: string[], flags = "iu"): RegExp {
  const words = [...keywords]
    .sort((a, b) => b.length - a.length) // longest first, so "AI safety" wins over "AI"
    .map((k) => k.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s-]*"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, flags);
}

export const mentions = (text: string, keyword: string) => wordPattern([keyword]).test(text);

/** English keywords get English posts; for "रोबोट" we keep every language. */
export const isEnglish = (keyword: string) => /^[\x20-\x7e]+$/.test(keyword);

/** Turn small pieces of HTML from the platforms into safe plain text. */
export function htmlToText(html: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return html
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
