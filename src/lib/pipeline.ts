// The Flow 3 pipeline. The progress view listens to these stage events; it shows nothing that didn't happen.
import type { Contract, Settings } from './types';
import { readFile, linesFromText, ReadError } from './read';
import { runRules, type RawPage } from './rules';
import { today, iso } from './dates';
import { secondCheck } from './second';
export const STAGES = ['Reading the pages', 'Finding the clauses', 'Checking dates and amounts (rules)', 'Asking the AI about the important clauses only', 'Comparing both checks', 'Working out the real deadlines'];
export interface Progress { stage: number; pages?: number; money?: number; dates?: number; duties?: number; formula?: string; aiOff?: boolean; note?: string; agreed?: number }
export interface Input { name: string; file?: File; text?: string; src: string; password?: string; raw?: RawPage[]; ocr?: boolean }
const uid = () => crypto.randomUUID();
export const blankState = () => ({ conf: {}, dis: {}, hist: {}, pick: {}, accepted: false, tracked: [] });
/** `onPartial`, for scans: a rules-only contract from the pages read so far, with the same id as the finished one. */
export async function processInput(inp: Input, s: Settings, on: (p: Progress) => void, pace: () => Promise<void>, signal?: AbortSignal, onPartial?: (c: Contract) => void): Promise<Contract> {
  const id = uid(), title = () => inp.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').slice(0, 60);
  const step = async (p: Progress) => { if (signal?.aborted) throw new DOMException('cancelled', 'AbortError'); on(p); await pace(); };
  await step({ stage: 0 });
  const lines = inp.text !== undefined;
  const raw = inp.raw ?? (lines ? linesFromText(inp.text!) : await readFile(inp.file!, inp.password, inp.ocr ? note => on({ stage: 0, note }) : undefined, inp.ocr && onPartial ? { signal, onPages: (got, of) => {
    const r = runRules(got, s.prov, false); onPartial({ id, name: title(), cp: r.cp, type: r.type, year: r.year, src: inp.src, files: [inp.name], pages: r.pages, items: r.items, nf: [], added: iso(today()), ocr: true, ocrQuality: got.map(p => p.quality ?? 0), scanning: { done: got.length, of }, ...blankState() });
  } } : undefined));
  if (!raw.length) throw new ReadError('damaged');
  await step({ stage: 1, pages: raw.length });
  const r = runRules(raw, s.prov, lines);
  const count = { money: r.items.filter(i => i.kind === 'money').length, dates: r.items.filter(i => i.kind === 'date').length, duties: r.items.filter(i => i.kind === 'duty').length };
  await step({ stage: 2, pages: raw.length, ...count });
  // The AI check runs only with the on-device engine. In Rules only these two stages report themselves as off.
  const aiOff = s.eng !== 'device' && s.eng !== 'llm' && s.eng !== 'gliner';
  let c: Contract = { id, name: '', cp: r.cp, type: r.type, year: r.year, src: inp.src, files: [inp.name], pages: r.pages, items: r.items, nf: r.nf, added: iso(today()), lines, ocr: inp.ocr || undefined, ocrQuality: inp.ocr ? raw.map(p => p.quality ?? 0) : undefined, ...blankState() };
  await step({ stage: 3, pages: raw.length, ...count, aiOff });
  let agreed: number | undefined;
  if (s.eng === 'llm') {
    // The on-device model was chosen (and its download approved) in the workspace. If it can't run here, fall back to the quick check.
    try { const { loadLlm, llmCheck } = await import('./llm'); await loadLlm((f, t) => on({ stage: 3, pages: raw.length, ...count, note: `Getting the AI ready: ${Math.round(f * 100)}%${t ? ' · ' + t.slice(0, 60) : ''}` }));
      const out = await llmCheck(c, s.prov, note => on({ stage: 3, pages: raw.length, ...count, note })); c = out.contract; agreed = out.agreed; }
    catch { const out = secondCheck(c); c = out.contract; agreed = out.agreed; }
  } else if (s.eng === 'gliner') {
    try { const g = await import('./glinerRun'); await g.loadGliner((mb, of) => on({ stage: 3, pages: raw.length, ...count, note: `Getting the reader ready: ${Math.round(mb)} of ${Math.round(of)} MB` }));
      const spans = await g.glinerSpans(c), out = secondCheck(c, it => g.confirms(it, spans.get(it.id))); c = out.contract; agreed = out.agreed; }
    catch (e) { console.error(e); const out = secondCheck(c); c = out.contract; agreed = out.agreed; }
  } else if (!aiOff) { const out = secondCheck(c); c = out.contract; agreed = out.agreed; }
  await step({ stage: 4, pages: raw.length, ...count, aiOff, agreed });
  const f = r.items.find(i => i.formula && i.kind === 'date');
  await step({ stage: 5, pages: raw.length, ...count, aiOff, agreed, formula: f?.formula?.[2] });
  return { ...c, name: (raw[0].h && raw[0].h.length > 3 && !lines ? raw[0].h : title()).slice(0, 60) };
}
