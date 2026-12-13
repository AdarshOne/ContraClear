// GLiNER (urchade/gliner_small-v2.1, Apache-2.0): a small encoder model that finds labelled spans in text,
// e.g. every "money amount" or "time period" in a clause. This file holds the model-free parts, so they can be
// tested without the model: the DeBERTa-v3 Unigram tokenizer, the model's input layout and the span decoding.

export const MAX_WIDTH = 12; // longest span, in words (gliner_config.json)
const ENT = 128002, SEP_P = 128003, CLS = 1, SEP = 2, UNK = 3;

export interface Vocab { ids: Map<string, number>; scores: Float32Array; maxLen: number; min: number }
/** Build the tokenizer from tokenizer.json's Unigram vocabulary ([piece, score][]). */
export function vocab(pieces: [string, number][]): Vocab {
  const ids = new Map<string, number>(), scores = new Float32Array(pieces.length); let maxLen = 0, min = 0;
  pieces.forEach(([p, s], i) => { if (!ids.has(p)) ids.set(p, i); scores[i] = s; maxLen = Math.max(maxLen, p.length); if (s < min) min = s; });
  return { ids, scores, maxLen, min };
}
/** Best-scoring split of one word into vocabulary pieces (Viterbi), with the "▁" word-start marker. */
export function tokenizeWord(v: Vocab, word: string): number[] {
  const s = '▁' + word.normalize('NFKC'), n = s.length, best = new Float64Array(n + 1).fill(-Infinity), from = new Int32Array(n + 1), tok = new Int32Array(n + 1);
  best[0] = 0;
  for (let i = 0; i < n; i++) {
    if (best[i] === -Infinity) continue;
    for (let l = 1; l <= v.maxLen && i + l <= n; l++) { const id = v.ids.get(s.slice(i, i + l)); if (id === undefined) continue; const sc = best[i] + v.scores[id]; if (sc > best[i + l]) { best[i + l] = sc; from[i + l] = i; tok[i + l] = id; } }
    // A character the vocabulary doesn't have becomes [UNK], heavily penalised.
    if (!v.ids.has(s[i])) { const sc = best[i] + v.min - 10; if (sc > best[i + 1]) { best[i + 1] = sc; from[i + 1] = i; tok[i + 1] = UNK; } }
  }
  const out: number[] = []; for (let k = n; k > 0; k = from[k]) out.push(tok[k]);
  out.reverse(); return out.filter((t, i) => !(t === UNK && out[i - 1] === UNK)); // consecutive unknowns merge
}

export interface Word { t: string; start: number; end: number }
/** GLiNER's own word splitter. */
export function splitWords(text: string): Word[] { return [...text.matchAll(/\w+(?:[-_]\w+)*|\S/g)].map(m => ({ t: m[0], start: m.index!, end: m.index! + m[0].length })); }

export interface Feeds { inputIds: BigInt64Array; attention: BigInt64Array; wordsMask: BigInt64Array; textLen: BigInt64Array; spanIdx: BigInt64Array; spanMask: Uint8Array; seq: number; spans: number }
/** The prompt "<<ENT>> label <<ENT>> label … <<SEP>>" then the words; words_mask numbers each word's first piece. */
export function encode(v: Vocab, labels: string[], words: Word[]): Feeds {
  const ids = [CLS], wm = [0];
  for (const l of labels) { ids.push(ENT); wm.push(0); for (const w of l.split(/\s+/)) for (const t of tokenizeWord(v, w)) { ids.push(t); wm.push(0); } }
  ids.push(SEP_P); wm.push(0);
  words.forEach((w, i) => tokenizeWord(v, w.t).forEach((t, k) => { ids.push(t); wm.push(k === 0 ? i + 1 : 0); }));
  ids.push(SEP); wm.push(0);
  const W = words.length, spans = W * MAX_WIDTH, si = new BigInt64Array(spans * 2), sm = new Uint8Array(spans);
  for (let i = 0; i < W; i++) for (let j = 0; j < MAX_WIDTH; j++) { const k = i * MAX_WIDTH + j; si[2 * k] = BigInt(i); si[2 * k + 1] = BigInt(i + j); sm[k] = i + j < W ? 1 : 0; }
  return { inputIds: BigInt64Array.from(ids, BigInt), attention: new BigInt64Array(ids.length).fill(1n), wordsMask: BigInt64Array.from(wm, BigInt), textLen: BigInt64Array.from([BigInt(W)]), spanIdx: si, spanMask: sm, seq: ids.length, spans };
}

export interface Span { label: string; text: string; start: number; end: number; score: number }
/** Logits [1, words, MAX_WIDTH, labels] → the best non-overlapping spans above the threshold. */
export function decode(logits: Float32Array, labels: string[], words: Word[], text: string, threshold = 0.5): Span[] {
  const W = words.length, E = labels.length, c: Span[] = [];
  for (let i = 0; i < W; i++) for (let j = 0; j < MAX_WIDTH && i + j < W; j++) for (let e = 0; e < E; e++) {
    const p = 1 / (1 + Math.exp(-logits[(i * MAX_WIDTH + j) * E + e]));
    if (p >= threshold) { const start = words[i].start, end = words[i + j].end; c.push({ label: labels[e], text: text.slice(start, end), start, end, score: p }); }
  }
  c.sort((a, b) => b.score - a.score); const out: Span[] = [];
  for (const s of c) if (!out.some(o => s.start < o.end && o.start < s.end)) out.push(s);
  return out.sort((a, b) => a.start - b.start);
}
