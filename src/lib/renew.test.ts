import { describe, expect, test, vi } from 'vitest';
import { runRules } from './rules';
import { secondCheck } from './second';
import { direction, repairRenewals } from './renew';
import { toClauses } from './clauses';
import { calEvents } from './exporters';
import { agreed, type Contract } from './types';
vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 30, 12));
const T = '1.1 This Lease is made between Maple Holdings Inc. (the "Landlord") and Rosa Cafe Ltd. (the "Tenant").', E = '2.1 The Term begins on March 1, 2023 and ends on February 29, 2028.';
const read = (paras: string[]): Contract => { const r = runRules([{ n: 1, file: 'a.pdf', h: '', paras }], 'Ontario'); return secondCheck({ id: 'c', name: 'Lease', cp: r.cp, type: r.type, year: r.year, src: '', files: ['a.pdf'], pages: r.pages, items: r.items, nf: r.nf, added: '', conf: {}, dis: {}, hist: {}, pick: {}, accepted: false, tracked: [] }).contract; };
const ren = (c: Contract) => c.items.filter(i => i.fact?.cls === 'renewal');
const one = (...p: string[]) => { const l = ren(read([T, E, ...p])); expect(l.map(i => i.sentence)).toHaveLength(1); return l[0]; };
const RENEW = (d: string) => `To renew, send written notice by ${d}.`, STOP = (d: string) => `To stop it renewing, send written notice by ${d}.`;

describe('an option to renew: notice is how you KEEP it', () => {
  test.each([
    ['3.1 Provided the Tenant is not in default, the Tenant shall have the option to renew this Lease for one further term of five (5) years by giving the Landlord written notice not less than six (6) months prior to the expiry of the Term.', 'Aug 27, 2027'], // Aug 29 is a Sunday
    ['3.1 The Tenant may exercise its right to extend the Term for a further five years by delivering written notice to the Landlord no later than one hundred and eighty (180) days before the end of the Term, failing which this option shall be null and void.', 'Sep 2, 2027'],
    ['3.1 The Tenant may renew this Lease for two further terms of three years each upon written notice given not more than twelve (12) months and not less than nine (9) months before the end of the Term.', 'May 28, 2027'],
    ['3.1 The Landlord grants to the Tenant an option to extend the Term for five years. To exercise the option, the Tenant must give written notice at least six (6) months before the Term expires.', 'Aug 27, 2027'],
    ['3.1 If the Tenant wishes to renew this Lease, it must notify the Landlord in writing on or before June 30, 2027.', 'Jun 30, 2027'],
    ['3.1 Tenant shall be entitled to renew the Lease provided written notice is received by the Landlord at least twenty-six (26) weeks prior to the expiration of the Term.', 'Aug 31, 2027'],
    ['14.1 If the Tenant duly pays the Rent, the Landlord will, at the expiration of the Term, upon the written request of the Tenant delivered to the Landlord not later than six (6) months nor earlier than twelve (12) months before the expiration of the Term, grant to the Tenant a renewal of this Lease for a further term of five (5) years.', 'Aug 27, 2027'],
    ['14.1 The Tenant, if not in default, shall have the right to renew the Lease for one additional period of 5 years. The Tenant shall exercise such right by notice in writing to the Landlord not less than 180 days and not more than 270 days prior to the expiry of the initial Term, failing which such right shall be null and void.', 'Sep 2, 2027'],
  ])('%s', (s, d) => { const i = one(s); expect(i.sentence).toBe(RENEW(d)); expect(i.who).toMatch(/^(Tenant|Whoever)/); expect(i.fact!.dir).toBe('option'); });
  test('spread over a list', () => { const i = one('3.1 The Tenant shall have the option to renew this Lease for a further term of five (5) years, provided that:', '(a) the Tenant is not in default; and', '(b) the Tenant gives the Landlord written notice at least six (6) months before the end of the Term.'); expect(i.sentence).toBe(RENEW('Aug 27, 2027')); expect(i.who).toBe('Tenant gives notice'); });
  test('verified when both readings agree; trigger and calendar say renew', () => { const c = read([T, E, '3.1 The Tenant shall have the option to renew this Lease for five years by giving written notice not less than six (6) months prior to the expiry of the Term.']), i = ren(c)[0]; expect(agreed(i)).toBe(true); expect(toClauses([c]).find(x => x.id === i.id)!.trigs[0]).toMatchObject({ if: 'The term ends Feb 29, 2028', then: 'Send notice to renew', win: '6 months before', miss: 'The option to renew is lost and the contract ends' }); expect(calEvents([c]).find(e => e.date === '2027-08-27')!.title).toMatch(/^Renew by:/); });
  test('no deadline stated: says so, and needs review', () => { const i = one('3.1 The Tenant shall have the option to renew this Lease for a further term of five years on terms to be agreed.'); expect(i.sentence).toMatch(/^There’s an option to renew, but the last day/); expect(agreed(i)).toBe(false); expect(i.iso).toBeUndefined(); });
});
describe('an automatic renewal: notice STOPS it', () => {
  test.each([
    ['3.1 This Lease renews automatically for successive one-year terms unless either party gives written notice at least sixty (60) days before the end of the Term.', 'Dec 31, 2027'],
    ['3.1 This Lease renews automatically unless either party gives written notice at least sixty (60) days before the renewal date.', 'Dec 31, 2027'],
    ['3.1 Unless either party gives notice of non-renewal three (3) months prior to the end of the Term, this Lease shall be renewed for a further year.', 'Nov 29, 2027'],
    ['3.1 This Lease shall automatically extend for one year unless a party elects not to renew by written notice given ninety (90) days before the end of the Term.', 'Dec 1, 2027'],
  ])('%s', (s, d) => { const i = one(s); expect(i.sentence).toBe(STOP(d)); expect(i.fact!.dir).toBe('auto'); expect(agreed(i)).toBe(true); });
  test('“before the end of the term” counts from the last day, not the day after', () => { const c = read(['2.1 The Term begins on March 1, 2026 and ends on February 28, 2027.', '3.1 This Agreement renews automatically unless either party gives written notice at least sixty (60) days before the end of the Term.']); expect(ren(c)[0].sentence).toBe(STOP('Dec 30, 2026')); });
});
test('when the wording doesn’t settle it, the person is asked', () => {
  const i = one('3.1 This Lease shall renew automatically if the Tenant exercises its option to renew by written notice at least ninety (90) days before the end of the Term.'); expect(i.fact!.dir).toBe('unclear'); expect(i.sentence).toMatch(/doesn’t clearly say/); expect(agreed(i)).toBe(false);
  const v = one('3.1 The Tenant has the option to renew this Lease on six (6) months’ prior written notice.'); expect(v.fact!.dir).toBe('option'); expect(agreed(v)).toBe(false);
});
test('ending a lease on notice isn’t a renewal deadline', () => { const i = one('3.1 The Landlord may terminate this Lease on six months written notice if the Tenant does not exercise its option to renew.'); expect(i.iso).toBeUndefined(); expect(agreed(i)).toBe(false); });
test('leaves other things alone', () => {
  for (const s of ['3.1 The Tenant may remain month to month after the Term ends, and that may be terminated on thirty (30) days notice.', '3.1 Rent during the renewal term shall be agreed by the parties at least sixty (60) days before the renewal term starts.', '3.1 The Tenant shall have no option to renew this Lease.', '3.1 The Client shall renew its insurance policy and send written proof thirty (30) days before it expires.', '3.1 The Supplier may extend the delivery date by written notice ten (10) days before the due date.', '3.1 The Tenant may terminate this Lease by giving ninety (90) days written notice.']) expect(ren(read([T, E, s])).map(i => i.sentence), s).toEqual([]);
  expect(direction('Rent is payable monthly.')).toBeUndefined();
});
describe('finding the end of the term', () => {
  const O = '3.1 The Tenant shall have the option to renew this Lease for five years by written notice at least six (6) months before the end of the Term.';
  test.each([
    ['2.1 The Term of this Lease shall be five (5) years commencing on the 1st day of March, 2023 and ending on the 29th day of February, 2028.', true],
    ['2.1 The Term shall be for a period of five (5) years commencing on March 1, 2023.', true],
    ['2.1 The Lease is for a term of sixty (60) months, starting March 1, 2023 and expiring February 29, 2028.', true],
  ])('%s', s => { const c = read([T, s, O]); expect(c.items.find(i => i.fact?.cls === 'term')!.value).toBe('Feb 29, 2028'); expect(ren(c)[0].sentence).toBe(RENEW('Aug 27, 2027')); });
  test('rent for a period is not the term, and a renewal term’s dates are not either', () => { const c = read([T, '2.1 Rent for the period commencing March 1, 2023 and ending February 29, 2024 is $3,000 per month.', E]); expect(c.items.find(i => i.fact?.cls === 'term')!.value).toBe('Feb 29, 2028'); expect(c.items.some(i => i.fact?.amt === 3000)).toBe(true); });
  test('term and option in one sentence become two clauses', () => { const c = read([T, '2.1 The Term begins on March 1, 2023 and ends on February 29, 2028, and the Tenant may renew this Lease by written notice at least six (6) months before the end of the Term.']); expect(c.items.map(i => i.sentence)).toEqual(['The contract runs until Feb 29, 2028.', RENEW('Aug 27, 2027')]); expect(c.items.every(i => c.pages[0].paras.some(p => p.segs.some(s => s.q === i.id)))).toBe(true); });
  test('no end date anywhere: says what’s missing', () => { expect(ren(read([T, O]))[0].sentence).toBe('To renew, notice is needed 6 months before the term ends, but the end date wasn’t found.'); });
});
test('contracts saved with the old reading are corrected and sent back for review', () => {
  const c = read([T, E, '3.1 The Tenant may exercise its right to extend the Term by written notice no later than one hundred and eighty (180) days before the end of the Term.']), i = ren(c)[0];
  const old: Contract = { ...c, conf: { [i.id]: { v: 'Sep 3, 2027', how: 'confirmed' } }, items: c.items.map(x => x.id === i.id ? { ...x, sentence: STOP('Sep 3, 2027'), value: 'Sep 3, 2027', iso: '2027-09-03', k: 'g', fact: { cls: 'renewal', days: 180 } } : x) };
  const n = repairRenewals(old, 'Ontario'), r = ren(n)[0]; expect(r.sentence).toBe(RENEW('Sep 2, 2027')); expect(n.conf[i.id]).toBeUndefined(); expect(agreed(r)).toBe(false); expect(n.hist[i.id][0]).toContain('To stop it renewing'); expect(repairRenewals(n, 'Ontario')).toBe(n);
});
