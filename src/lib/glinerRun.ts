// GLiNER as the second reader: for each item it looks for the kind of value the rules found (an amount, a date,
// a period, a rate) and reads that span's value on its own. Model and worker: gliner.worker.ts.
import type { Contract, Item } from './types';
import type { Span } from './gliner';
import { wordsToNumber, datesIn } from './second';
export const GLINER_MB = 192;
let w: Worker | null = null, ready = false, seq = 0; const waiting = new Map<number, (m: any) => void>(); let onProg: ((mb: number, of: number) => void) | null = null;
function worker() { if (w) return w; w = new Worker(new URL('./gliner.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = e => { const m = e.data; if (m.type === 'progress') return onProg?.(m.mb, m.of); waiting.get(m.id)?.(m); waiting.delete(m.id); }; return w; }
const ask = (msg: object) => new Promise<any>((res, rej) => { const id = ++seq; waiting.set(id, m => m.type === 'error' ? rej(new Error(m.message)) : res(m)); worker().postMessage({ ...msg, id }); });
export const glinerReady = () => ready;
export async function loadGliner(progress?: (mb: number, of: number) => void) { if (ready) return; onProg = progress || null; await ask({ type: 'load' }); ready = true; onProg = null; }

const LABEL = (it: Item) => { const f = it.fact!; return f.amt !== undefined ? 'amount of money' : f.iso !== undefined ? 'date' : f.days !== undefined ? 'number of days' : f.pct !== undefined ? 'percentage' : ''; };
// The model reads "sixty days" better than "sixty (60) days", so each clause is also read with the figures in brackets taken out.
const bare = (q: string) => q.replace(/\s*\(\s*[\d.,%$]+\s*\)/g, '');
/** Run the reader over every unreviewed item that has a value. Returns the spans it found, per item id. */
export async function glinerSpans(c: Contract): Promise<Map<number, Span[]>> {
  const items = c.items.filter(it => it.fact && LABEL(it) && c.conf[it.id] === undefined && !c.dis[it.id]);
  const jobs = items.flatMap(it => { const q = it.quote, b = bare(q); return (b === q ? [q] : [q, b]).map(text => ({ id: it.id, text, labels: [LABEL(it)] })); });
  const out = new Map<number, Span[]>(); if (!jobs.length) return out;
  const r = await ask({ type: 'run', jobs: jobs.map(({ text, labels }) => ({ text, labels })) });
  jobs.forEach((j, i) => out.set(j.id, [...(out.get(j.id) || []), ...r.out[i]]));
  return out;
}
/** The value a span holds, as the item stores it: a number, or an ISO date. */
export function spanValue(it: Item, s: Span): number | string | undefined {
  const f = it.fact!;
  if (f.iso !== undefined) return datesIn(s.text)[0];
  const d = s.text.match(/\d[\d,]*(?:\.\d+)?/), n = d ? +d[0].replace(/,/g, '') : wordsToNumber(s.text);
  return isNaN(n) ? undefined : n;
}
/** True when the reader independently found the same value the rules did. */
export const confirms = (it: Item, spans?: Span[]) => { const f = it.fact!, want = f.amt ?? f.iso ?? f.days ?? f.pct; return !!spans?.some(s => spanValue(it, s) === want); };
