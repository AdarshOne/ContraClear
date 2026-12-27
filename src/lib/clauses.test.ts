import { describe, expect, it } from 'vitest';
import { sampleContract } from './sample';
import { base, bySegment, toClauses, counts, dueOf, groupList, inView, nextReview, sorted, timeline, trigDueText, triggerGroups, triggersOf, typeFor, asType, type Clause, type Trigger, type View } from './clauses';
import type { Item } from './types';

// A slice of the prototype's sample data (its "today" is Dec 12, 2026).
const TODAY = '2026-12-12';
let n = 0;
const C = (cid: string, title: string, type: Clause['type'], review: boolean, extra: Partial<Clause> = {}): Clause => ({ key: cid + ':' + ++n, cid, id: n, file: cid + '.pdf', ext: 'pdf', title, type, term: '', who: '', art: '', sec: '§1', page: 1, pre: '', hl: title, post: '', review, bulk: false, dismissed: false, trigs: [], happened: {}, order: n, ...extra });
const ev: Trigger = { kind: 'event', if: 'Customer finds a defect', then: 'Customer reports it', who: 'Customer', days: 10, win: '10 days', phrase: 'within 10 days' };
const before: Trigger = { kind: 'before', if: 'Subscription renews Mar 1, 2027', then: 'Send notice not to renew', who: 'Either side', days: 60, anchor: '2027-03-01', win: '60 days before', phrase: '60 days before' };
const surv: Trigger = { kind: 'survives', if: 'The agreement ends', then: 'Keep shared information secret', who: 'Both sides', days: 1095, win: '3 years', phrase: 'for 3 years', until: true };
const all = [
  C('f1', 'Invoices are due 30 days after the invoice date.', 'Payment', false),
  C('f1', 'Customer must report problems within 10 days.', 'Deadline', true, { trigs: [ev] }),
  C('f1', 'Initial term ends on June 30, 2027.', 'End date', false, { date: '2027-06-30' }),
  C('f2', 'Notice is needed 60 days before renewal.', 'Renewal', true, { trigs: [before] }),
  C('f2', 'Subscription renews on March 1, 2027.', 'Renewal', false, { date: '2027-03-01' }),
  C('f3', 'Keep shared information secret for 3 years.', 'Confidentiality', false, { trigs: [surv] }),
  C('f4', 'Proof of insurance is due Dec 5, 2026.', 'Deadline', true, { date: '2026-12-05', bulk: true }),
  C('f4', 'Gone', 'Deadline', false, { dismissed: true }),
];
const V: View = { view: 'list', file: 'all', q: '', types: [], status: 'all', sort: { key: '', dir: 'asc' }, groupBy: 'file', bin: false };

describe('dueOf', () => {
  it('uses the fixed date, else before-a-date is anchor minus window, else happened plus window', () => {
    expect(dueOf(all[2])).toBe('2027-06-30');
    expect(dueOf(all[3])).toBe('2026-12-31');
    expect(dueOf(all[1])).toBe('');
    expect(dueOf({ ...all[1], happened: { 0: '2027-01-14' } })).toBe('2027-01-24');
  });
  it('writes trigger due text', () => {
    expect(trigDueText(ev, undefined, TODAY)).toBe('Not started');
    expect(trigDueText(ev, '2026-12-10', TODAY)).toBe('Due Dec 20 · in 8 days');
    expect(trigDueText(surv, '2026-12-12', TODAY)).toMatch(/^Until Dec 11 · in 1095 days$/);
    expect(trigDueText(before, undefined, TODAY)).toBe('Act by Dec 31 · in 19 days');
  });
});

describe('filters, segments, sort, groups', () => {
  it('hides dismissed clauses unless in the recycle bin, and searches wording, type and file', () => {
    expect(base(all, V).length).toBe(7);
    expect(base(all, { ...V, bin: true }).map(c => c.title)).toEqual(['Gone']);
    expect(base(all, { ...V, q: 'renewal' }).length).toBe(2);
    expect(base(all, { ...V, q: 'f3.pdf' }).length).toBe(1);
    expect(base(all, { ...V, types: ['Deadline'] }).length).toBe(2);
    expect(base(all, { ...V, file: 'f2' }).length).toBe(2);
  });
  it('counts and segments; Renewals only applies in the Timeline', () => {
    const b = base(all, V);
    expect(counts(b)).toEqual({ all: 7, review: 3, renew: 2 });
    expect(bySegment(b, 'review', 'list').length).toBe(3);
    expect(bySegment(b, 'renew', 'list').length).toBe(7);
    expect(bySegment(inView(b, 'timeline'), 'renew', 'timeline').length).toBe(2);
    expect(inView(b, 'triggers').length).toBe(3);
  });
  it('sorts by status, then document order', () => {
    expect(sorted(base(all, V), { key: 'status', dir: 'asc' }).slice(0, 3).every(c => c.review)).toBe(true);
    expect(sorted(base(all, V), { key: 'title', dir: 'asc' })[0].title).toMatch(/^Customer/);
  });
  it('groups by file (not when one file is chosen) and by type in the fixed type order', () => {
    const files = ['f1', 'f2', 'f3', 'f4'].map(id => ({ id, name: id }));
    expect(groupList(base(all, V), 'file', files, false).map(g => [g.name, g.items.length, g.pending])).toEqual([['f1', 3, 1], ['f2', 2, 1], ['f3', 1, 0], ['f4', 1, 1]]);
    expect(groupList(base(all, V), 'file', files, true).length).toBe(1);
    expect(groupList(base(all, V), 'type', files, false).map(g => g.name)).toEqual(['Payment', 'Deadline', 'Renewal', 'End date', 'Confidentiality']);
  });
});

describe('timeline and triggers', () => {
  it('puts overdue first, then months in date order', () => {
    expect(timeline(base(all, V), TODAY).map(g => [g.name, g.items.length])).toEqual([['Overdue', 1], ['December 2026', 1], ['March 2027', 1], ['June 2027', 1]]);
  });
  it('a happened trigger joins the timeline; undo removes it', () => {
    const fired = all.map(c => c.trigs[0] === ev ? { ...c, happened: { 0: '2027-01-14' } } : c);
    expect(timeline(base(fired, V), TODAY).some(g => g.name === 'January 2027')).toBe(true);
    expect(timeline(base(all, V), TODAY).some(g => g.name === 'January 2027')).toBe(false);
  });
  it('groups trigger rows by kind in the fixed order', () => {
    expect(triggerGroups(base(all, V)).map(g => g.kind)).toEqual(['event', 'before', 'survives']);
  });
  it('next review wraps around and skips verified clauses', () => {
    const l = base(all, V);
    expect(nextReview(l, l[1].key)).toBe(l[3].key);
    expect(nextReview(l, l[6].key)).toBe(l[1].key);
  });
});

describe('reading types and triggers from wording', () => {
  const item = (quote: string, p: Partial<Item> = {}): Item => ({ id: 1, k: 'o', kind: 'duty', sentence: '', value: '', who: '', due: '', rules: '', quote, ref: '', qid: 'q1', page: 1, cal: 0, ...p });
  it('maps old labels and keeps money as Payment', () => {
    expect(asType('Late fee')).toBe('Payment'); expect(asType('Vesting')).toBe('Ownership'); expect(asType('Term')).toBe('End date');
    expect(typeFor(item('Client shall pay within forty-five (45) days of receipt', { kind: 'money' }), '')).toBe('Payment');
    expect(typeFor(item('Provider’s aggregate liability shall not exceed the fees paid'), '')).toBe('Liability');
    expect(typeFor(item('The Contractor shall keep Client information confidential'), '')).toBe('Confidentiality');
    expect(typeFor(item('Ownership of the Work Product transfers to Client upon payment in full'), '')).toBe('Ownership');
  });
  it('after an event: "within ten (10) days of discovery"', () => {
    const t = triggersOf(item('Customer must report any defect promptly and in any event within ten (10) days of discovery'), '6.5 Customer must report any defect promptly and in any event within ten (10) days of discovery.', 'Deadline', 'Customer');
    expect(t[0]).toMatchObject({ kind: 'event', if: 'Discovery', then: 'Report any defect', days: 10, win: '10 days' });
  });
  it('when a limit is crossed, from a leading "If …,"', () => {
    const q = 'Provider shall issue a service credit within thirty (30) days';
    expect(triggersOf(item(q), '5.2 If monthly uptime falls below 99.9%, ' + q + ' of the month end.', 'Payment', 'Provider')[0]).toMatchObject({ kind: 'limit', if: 'Monthly uptime falls below 99.9%', then: 'Issue a service credit', days: 30 });
  });
  it('when nobody responds, and after the contract ends', () => {
    const q = 'Deliverables are deemed accepted unless Customer objects in writing within ten (10) days of delivery';
    expect(triggersOf(item(q), q, 'Deadline', 'Customer')[0]).toMatchObject({ kind: 'silence', if: 'Delivery', days: 10, miss: 'Counts as accepted' });
    const s = 'Each party shall protect Confidential Information for three (3) years after disclosure';
    expect(triggersOf(item(s), s, 'Confidentiality', 'Both')[0]).toMatchObject({ kind: 'survives', days: 1095, win: '3 years', until: true });
  });
  it('silence counts as approval', () => {
    const q = 'Client shall approve each month’s work within five (5) business days. Silence counts as approval.';
    expect(triggersOf(item(q), q, 'Deadline', 'Client')[0]).toMatchObject({ kind: 'silence', then: 'Approve each month’s work', win: '5 business days', miss: 'Counts as approval' });
  });
  it('nothing invented when there is no clock', () => {
    expect(triggersOf(item('All notices must be given by email'), '', 'Notice', '')).toEqual([]);
  });
});

it('only uncertain clauses need review', () => {
  const c = sampleContract(), by = (id: number) => toClauses([c]).find(x => x.id === id)!;
  for (const x of c.items) if (x.k !== 'g') expect(by(x.id).review).toBe(true);
  expect(c.items.filter(x => x.k === 'g' && !by(x.id).review).length).toBeGreaterThan(0);
});

it('schedules live on the timeline, not in triggers', () => {
  const c = sampleContract(), l = toClauses([c]), rep = (d?: string): Clause => ({ ...l[0], key: 'x', date: d, every: undefined, trigs: [{ kind: 'repeats', if: 'Every year', then: 'Renew insurance', who: '', win: 'Every year', phrase: '', next: d }] });
  expect(inView([rep()], 'triggers')).toEqual([]); expect(triggerGroups([rep()])).toEqual([]);
  expect(timeline([rep()], TODAY).map(g => g.name)).toEqual(['On a schedule']);
  expect(timeline([rep('2027-01-10')], TODAY).map(g => g.name)).toEqual(['January 2027']);
});
