import type { FeedItem } from "./types.ts";

// Posts with swear words are hidden, whichever platform they come from.
// Whole words only, so "Scunthorpe", "shiitake" and a cricket "mishit" are fine. Stars and signs inside a word are caught too: "f*ck".

const LATIN = [
  "(mother)?f(u[*@#]|[*@#]+c?)k\\w*", "f\\*{2,}\\w*", "\\w*fuck\\w*", "fck(ing|ed)?", "wtf", "stfu", "lmfao",
  "(bull|horse|dog|ape|dip)?sh[i*!1]+t+(s|e|ty|tier|tiest|ting|show|post\\w*|head\\w*|hole\\w*|storm|load)?", "b[i*!]+tch(es|y|ing|ass)?",
  "a[s$*]{2}(hole|hat|wipe)s?", "arseholes?", "bastards?", "c[u*]nts?", "dick(head|wad)s?", "wank(er|ers|ing)?", "whores?", "sluts?", "slutty", "piss(ed|ing)?",
  "porn\\w*", "nsfw", "hentai", "n[i*!]gg(er|a)s?", "fagg?(ot|ots)?", "retard(s|ed)?",
  "chut[iy]+a\\w*", "madar ?chod\\w*", "b(e)?he?n ?chod\\w*", "bhosd\\w*", "bsdk", "gaandu?",
].join("|");
const RUDE = new RegExp(`(?<![\\p{L}\\p{N}])(${LATIN})(?![\\p{L}\\p{N}])|मादरचोद|बहनचोद|भेनचोद|चूतिय|भोसड़|गांडू`, "iu");

export const isRude = (text: string) => RUDE.test(text);

/** Everything a reader would see, including who wrote it and what the person who shared it said. */
export const isClean = (i: FeedItem) => !isRude([i.title, i.text, i.linkTitle, i.creator, i.image?.alt, i.sharedBy?.name, i.sharedBy?.text].filter(Boolean).join("\n"));
