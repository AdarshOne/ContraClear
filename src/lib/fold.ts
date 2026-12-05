// Text comparison that ignores what differs between a PDF's text layer and extracted text without changing
// the words: whitespace and line breaks, soft hyphens, zero-width characters, every kind of hyphen or dash
// (a word broken across lines comes out as "insur- ance"), ligatures and full-width forms (NFKC), quote styles, case.
export const SKIP = /[\s­​-‍⁠﻿\-‐-―−]/;
export const fold = (ch: string) => ch.normalize('NFKC').toLowerCase().replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′`]/g, "'");
export const foldAll = (q: string) => [...q].filter(ch => !SKIP.test(ch)).map(fold).join('');
/** Where `quote` sits in `text`, compared folded: [start, end) in `text`, or null. */
export function locate(text: string, quote: string): [number, number] | null {
  const want = foldAll(quote); if (!want) return null;
  let hay = ''; const map: number[] = [];
  for (let i = 0; i < text.length; i++) { if (SKIP.test(text[i])) continue; for (const ch of fold(text[i])) { hay += ch; map.push(i); } }
  const at = hay.indexOf(want); if (at < 0) return null;
  return [map[at], map[at + want.length - 1] + 1];
}
