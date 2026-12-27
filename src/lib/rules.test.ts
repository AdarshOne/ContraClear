import { expect, test, vi } from 'vitest';
import pages from '../data/brightwell-pages.json';
import { runRules } from './rules';
import { businessOnOrBefore, D, fmt, addBusinessDays } from './dates';
import { toIcs, toCsv, calEvents } from './exporters';
import { sampleContract } from './sample';
vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 16, 12));
const raw = (pages as any[]).map(p => ({ n: p.n, file: p.file, h: p.h, paras: p.paras.map((x: any) => (x.lead + ' ' + x.segs.map((s: any) => s.x).join('')).trim()) }));
test('rules check reads the Brightwell contract', () => {
  const r = runRules(raw, 'Ontario'); const by = (re: RegExp) => r.items.find(i => re.test(i.sentence));
  const ret = by(/\$4,500/)!; expect(ret.recur).toBe('monthly'); expect(ret.due).toBe('Dec 1, 2026, then monthly'); expect(ret.ref).toBe('p. 4 · §7.3');
  const cancel = by(/stop it renewing/)!; expect(cancel.value).toBe('Dec 31, 2026'); expect(cancel.formula![2]).toBe('Mar 1, 2027 minus 60 days = Dec 31, 2026');
  expect(by(/runs until/)!.value).toBe('Feb 28, 2027'); expect(by(/1\.5%/)).toBeTruthy(); expect(by(/\$1,800/)!.due).toContain('Jun 1, 2027');
  expect(r.items.every(i => i.k === 'o' || i.k === 'r')).toBe(true);
  expect(r.items.every(i => r.pages[i.page - 1].paras.some(p => p.segs.some(s => s.q === i.id)))).toBe(true);
  expect(r.nf.map(n => n.s)).toContain('insurance'); expect(r.cp).toBe('Brightwell Marketing');
});
test('business days', () => {
  expect(fmt(businessOnOrBefore(D(2026, 11, 26), 'Ontario').date)).toBe('Dec 24, 2026');
  expect(fmt(addBusinessDays(D(2026, 11, 31), 5, 'Ontario'))).toBe('Jan 8, 2027');
});
test('exports', () => {
  const c = sampleContract(); expect(calEvents([c]).length).toBe(5); c.conf[13] = { v: '$620', how: 'confirmed' }; c.conf[14] = { v: '5 business days', how: 'confirmed' }; c.conf[15] = { v: '$0', how: 'edited' };
  const ev = calEvents([c]); expect(ev.length).toBe(6); const ics = toIcs(ev, '2 weeks and 2 days before');
  expect(ics).toContain('RRULE:FREQ=MONTHLY'); expect(ics.match(/BEGIN:VALARM/g)!.length).toBe(12); expect(toCsv([c]).split('\r\n').length).toBe(16);
});
import { classify, reread, secondCheck, wordsToNumber, datesIn } from './second';
import { processInput } from './pipeline';
test('number words', () => {
  expect(wordsToNumber('four thousand five hundred')).toBe(4500); expect(wordsToNumber('six hundred twenty')).toBe(620); expect(wordsToNumber('one and one-half')).toBe(1.5); expect(wordsToNumber('one and a half')).toBe(1.5); expect(wordsToNumber('seventy-five')).toBe(75);
  expect(datesIn('from 1 March 2026 until 2027-02-28')).toEqual(['2026-03-01', '2027-02-28']);
});
test('re-reading catches what patterns miss', () => {
  expect(reread({ cls: 'late', pct: 1.5 }, 'interest at one and a half percent (1.5%) per month').agree).toBe(true);
  expect(reread({ cls: 'payment', amt: 650, freq: 'monthly' }, 'Client shall pay a monthly lease charge of six hundred fifteen dollars ($650.00)').note).toContain('words say $615');
  expect(reread({ cls: 'deadline', days: 5, biz: false }, 'within five (5) business days').agree).toBe(false);
  expect(reread({ cls: 'payment', amt: 1200, freq: 'monthly' }, 'an annual fee of $1,200 payable in the first month').agree).toBe(false);
  expect(reread({ cls: 'late', pct: 1.5 }, 'interest at one and one-half percent (1.5%) per month').agree).toBe(true);
});
test('classifier on held-out clauses, and the full on-device check', async () => {
  const c = await processInput({ name: 'x.pdf', src: 't', raw }, { prov: 'Ontario', rem: '', lock: '', copies: false, eng: 'rules' }, () => {}, async () => {});
  const hit = c.items.filter(i => classify(i.quote)[0].cls === i.fact!.cls).length; console.log(`classifier top-1 on Brightwell: ${hit}/${c.items.length}`, c.items.filter(i => classify(i.quote)[0].cls !== i.fact!.cls).map(i => `${i.fact!.cls}->${classify(i.quote)[0].cls}: ${i.quote.slice(0, 50)}`));
  expect(hit / c.items.length).toBeGreaterThan(0.8);
  expect(classify('This Agreement is governed by the laws of Ontario.')[0].cls).toBe('other');
  const out = secondCheck(c); const lease = out.contract.items.find(i => /\$650/.test(i.sentence))!;
  console.log(`on-device check: ${out.agreed} agree, ${out.differ} differ`, out.contract.items.filter(i => i.k !== 'g').map(i => `${i.sentence.slice(0, 40)} | ai: ${i.ai}`));
  expect(lease.k).toBe('y'); expect(lease.conf![1].v).toBe('$620'); expect(lease.conf![1].ref).toContain('p. 18');
  expect(out.contract.items.find(i => /stop it renewing/.test(i.sentence))!.k).toBe('g'); expect(out.agreed).toBeGreaterThan(10);
});
import { assemble } from './ocr';
test('OCR lines and layout blocks become paragraphs in reading order', () => {
  const L = (text: string, x1: number, y1: number, x2 = x1 + 300, y2 = y1 + 20) => ({ text, score: 0.98, x1, y1, x2, y2 });
  const lines = [L('Page 2 of 10', 700, 10, 800), L('3. FEES AND PAYMENT', 100, 100), L('3.1 Customer shall pay the fees within', 100, 140), L('thirty (30) days.', 100, 165), L('3.2 Late amounts accrue interest at 1% per', 100, 200), L('month.', 100, 225), L('Hosting', 100, 300, 200), L('$380', 400, 302, 480)];
  const R = (label: string, x1: number, y1: number, x2: number, y2: number) => ({ label, score: 0.9, x1, y1, x2, y2 });
  expect(assemble(lines, [R('header', 690, 0, 810, 40), R('paragraph_title', 90, 95, 420, 125), R('text', 90, 135, 420, 250), R('table', 90, 290, 500, 330)]))
    .toEqual(['3. FEES AND PAYMENT', '3.1 Customer shall pay the fees within thirty (30) days.', '3.2 Late amounts accrue interest at 1% per month.', 'Hosting | $380']);
});

import { applyLlm, clausesToAsk, locate, type LlmItem } from './llm';
test('AI answers are compared with the rules check, and only exact quotes count', async () => {
  const c = await processInput({ name: 'x.pdf', src: 't', raw }, { prov: 'Ontario', rem: '', lock: '', copies: false, eng: 'rules' }, () => {}, async () => {});
  const cls = clausesToAsk(c); const find = (re: RegExp) => cls.find(x => re.test(x.text))!;
  const base: Omit<LlmItem, 'kind' | 'quote' | 'summary'> = { who: 'Client', to_whom: 'Provider', amount: null, percent: null, frequency: 'none', date: { type: 'none', fixed: null, anchor: null, offset: null, unit: 'none', direction: 'none', day_of_period: null }, renewal: null, trigger: null, consequence: null, methods: [] };
  const fees = find(/7\.3/), renew = find(/12\.1/), early = find(/12\.2/);
  expect(locate('a fixed monthly retainer of four thousand', fees.text)).toBeGreaterThan(-1); expect(locate('pay ten million dollars', fees.text)).toBe(-1);
  const out = applyLlm(c, [
    { cl: fees, items: [{ ...base, kind: 'payment', quote: 'Client shall pay Provider a fixed monthly retainer of four thousand five hundred dollars ($4,500.00) CAD', amount: 4500, frequency: 'monthly', summary: 'The client pays $4,500 every month.' }, { ...base, kind: 'payment', quote: 'Client shall pay ten million dollars', amount: 1e7, summary: 'made up' }] },
    { cl: renew, items: [{ ...base, kind: 'renewal', quote: renew.text.slice(renew.text.indexOf('unless'), renew.text.indexOf('unless') + 60), renewal: { automatic: true, term_months: 12, notice_days: 60 }, date: { ...base.date, type: 'relative', anchor: 'renewal date', offset: 60, unit: 'days', direction: 'before' }, summary: 'It renews unless notice is given 60 days before.' }] },
    { cl: early, items: [{ ...base, kind: 'condition', quote: 'Client shall pay the early termination fee in Schedule B', trigger: 'the client ends the agreement early', consequence: 'the client pays the fee in Schedule B', summary: 'If the client ends early, it pays the Schedule B fee.' }] },
  ], 'Ontario');
  const it = (re: RegExp) => out.contract.items.find(i => re.test(i.sentence))!;
  expect(it(/\$4,500 every month/).k).toBe('g'); expect(it(/stop it renewing/).k).toBe('g');
  expect(out.dropped).toBe(1); expect(out.added).toBe(1);
  const cond = out.contract.items.find(i => i.k === 'a')!; expect(cond.sentence).toBe('If the client ends the agreement early, the client pays the fee in Schedule B.');
  expect(out.contract.pages.find(p => p.n === cond.page)!.paras.some(pa => pa.segs.some(sg => sg.q === cond.id))).toBe(true);
});
import { splitCondition } from './itemview';
test('condition breakdown only uses words from the clause', () => {
  const q = 'If Client fails to pay any undisputed invoice within thirty (30) days after written notice of non-payment, Agency may suspend the Services until payment is received.';
  const s = splitCondition(q);
  expect(s).toEqual({ condition: 'If Client fails to pay any undisputed invoice within thirty (30) days after written notice of non-payment', trigger: 'after written notice of non-payment', action: 'may suspend the Services until payment is received' });
  for (const v of Object.values(s)) expect(q.includes(v)).toBe(true);
  expect(splitCondition('Client shall keep records.').condition).toBe('');
});
import { addPicked, clauseOf } from './itemview';
import type { Contract } from './types';
test('an item added from a selection points at its clause', () => {
  const c = { id: 'x', name: 'x', pages: [{ n: 2, h: '', file: 'a.pdf', paras: [{ lead: '13.1', segs: [{ x: 'Supplier shall maintain commercial general liability insurance of $2,000,000 per occurrence.', q: 0, qid: '' }] }] }], items: [], tracked: [], conf: {}, dis: {}, hist: {}, pick: {}, nf: [] } as unknown as Contract;
  const { contract, id } = addPicked(c, 'money', 'liability insurance of  $2,000,000', 2);
  const it = contract.items.find(i => i.id === id)!;
  expect(it.value).toBe('$2,000,000'); expect(it.ref).toBe('§13.1 · p. 2'); expect(it.k).toBe('u');
  expect(clauseOf(contract, it).text).toContain('Supplier shall maintain');
});
import { locate as locateQ } from './fold';
test('locate finds a quote despite line-break hyphens, spacing and quote styles', () => {
  const t = 'Agency shall maintain insurance of not less than USD 2,000,000 per occurrence; Client’s policy applies.';
  const r = locateQ(t, 'insur- ance of not less  than USD 2,000,000'); expect(r && t.slice(...r)).toBe('insurance of not less than USD 2,000,000');
  const s = locateQ(t, "Client's policy"); expect(s && t.slice(...s)).toBe('Client’s policy');
  expect(locateQ(t, 'not in here')).toBeNull();
});
