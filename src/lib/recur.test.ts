import { describe, expect, test, vi } from 'vitest';
import { dutyIn, everyByWords } from './recur';
import { runRules } from './rules';
import { secondCheck } from './second';
import { everyOf, inView, toClauses } from './clauses';
import { D, nextOccurrence } from './dates';
import { perYear } from './timeline';
import { calEvents, toIcs } from './exporters';
import { blankState } from './pipeline';
import type { Contract } from './types';
vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 27, 12));
const YES: [string, string, string][] = [
  ['The Client shall renew its insurance and send proof to the Supplier every year.', 'Every year', 'Client must renew its insurance and send proof to the Supplier every year.'],
  ['The Supplier shall deliver a written progress report to the Client each quarter.', 'Every quarter', 'Supplier must deliver a written progress report to the Client each quarter.'],
  ['Provider will conduct an annual security audit and share the results.', 'Every year', 'Provider must conduct an annual security audit and share the results.'],
  ['The Tenant must service the HVAC system every six (6) months at its own cost.', 'Every 6 months', 'Tenant must service the HVAC system every 6 months at its own cost.'],
  ['Each party shall review the security policy at least once per calendar year.', 'Every year', 'Each party must review the security policy at least once per calendar year.'],
  ['Every month, the Contractor shall submit a timesheet.', 'Every month', 'Contractor must submit a timesheet, every month.'],
  ['On or before March 1 of each year, the Licensee shall provide audited financial statements.', 'Every year', ''],
  ['The Supplier, at its own expense, shall back up the Client Data daily.', 'Every day', 'Supplier must back up the Client Data daily.'],
  ['Filters must be replaced every three (3) months.', 'Every quarter', 'Filters will be replaced every 3 months.'],
  ['The Landlord is responsible for inspecting the sprinklers twice a year.', 'Twice a year', 'Landlord is responsible for inspecting the sprinklers twice a year.'],
  ['The parties shall meet on a quarterly basis to review performance.', 'Every quarter', ''],
  ['Tenant shall pay rent on the first day of each month.', 'Every month', 'Tenant must pay rent on the first day of each month.'],
  ['The Franchisee agrees to submit a semi-annual inventory count.', 'Twice a year', ''],
  ['The Rent shall increase by 3% each year.', 'Every year', 'Rent will increase by 3% each year.'],
  ['The Company shall provide proof of coverage on each anniversary of the Effective Date.', 'Every year', ''],
  ['Lessee shall, no later than April 30 in each calendar year, furnish Lessor with a certificate of insurance.', 'Every year', 'Lessee must furnish Lessor with a certificate of insurance, no later than April 30 in each calendar year.'],
  ['Vendor shall perform preventive maintenance on the Equipment not less than four times per year.', '4 times a year', ''],
  ['Within thirty days of the end of each fiscal year, the Borrower shall deliver its financial statements.', 'Every year', ''],
  ['The Supplier shall test the generator every other week.', 'Every 2 weeks', ''],
];
const NO = [
  'Overtime worked in each week shall be compensated.', 'Each year of employment shall count toward vesting.', 'Provider shall keep the site available at least 99.5% of each month.', 'The Manager may adjust the schedule monthly.', 'The Contractor shall be available forty hours per week.',
  'The Client may audit the Supplier once per year.', 'The Client shall use up to ten hours of support each month.', 'The Supplier shall pay a penalty for each day of delay.',
  'This Agreement shall automatically renew each year.', 'The monthly fee shall cover all services.', 'The Employee shall receive fifteen vacation days each year.', 'The Client shall not disclose the annual report.',
  'Total usage shall not exceed 500 units per month.', 'The Supplier shall maintain 99.9% monthly uptime.', 'The Supplier shall deliver the services described in Schedule A.', 'Interest will be compounded monthly.', 'The Annual Fee is described in Schedule B.',
];
const read = (paras: string[]): Contract => { const r = runRules([{ n: 1, file: 'a.pdf', h: '', paras }], 'Ontario'); return secondCheck({ id: 'c', name: 'A', cp: r.cp, type: r.type, year: r.year, src: '', files: ['a.pdf'], pages: r.pages, items: r.items, nf: [], added: '', ...blankState() }).contract; };
describe('repeating duties', () => {
  test.each(YES)('finds: %s', (s, l, title) => { const d = dutyIn(s); expect(d?.label).toBe(l); if (title) expect(d!.title).toBe(title); expect(everyByWords(s)).toEqual([l]); });
  test.each(NO)('ignores: %s', s => expect(dutyIn(s)).toBeNull());
  test('end to end: type, timeline, review and calendar', () => {
    const c = read(['2.1 The Term begins on March 1, 2026 and ends on February 28, 2027.', '4.1 The Client shall renew its insurance and send proof to the Supplier every year.', '4.2 On or before March 1 of each year, the Licensee shall provide audited financial statements.', '4.3 The Company shall provide proof of coverage on each anniversary of the Effective Date.', '4.4 Tenant shall pay rent on the first day of each month.']);
    const l = toClauses([c]), by = (re: RegExp) => l.find(x => re.test(x.title))!;
    expect([by(/insurance/).type, by(/insurance/).review, by(/insurance/).date, everyOf(by(/insurance/))]).toEqual(['Ongoing duty', false, undefined, 'Every year']);
    expect(by(/audited/).date).toBe('2027-03-01'); expect(by(/proof of coverage/).date).toBe('2027-03-01'); expect(by(/rent/).date).toBe('2027-01-01'); expect(by(/rent/).type).toBe('Payment');
    expect([by(/insurance/).title, by(/insurance/).who]).toEqual(['Client must renew its insurance and send proof to the Supplier every year.', 'Client']);
    expect([by(/audited/).review, by(/audited/).bulk]).toEqual([true, true]); // a date is stated once, so a person looks at it first
    expect(inView(l, 'timeline').length).toBe(5); expect(inView(l, 'triggers').length).toBe(0); expect(calEvents([c]).length).toBe(0);
  });
  test('an amount and a repeating duty in one sentence become two clauses', () => {
    const c = read(['6.1 The Contractor shall maintain liability insurance of $2,000,000 and provide a certificate of insurance every year.']);
    expect(c.items.map(i => i.sentence).sort()).toEqual(['Contractor must carry $2,000,000 of insurance.', 'Contractor must provide a certificate of insurance every year.']);
    expect(c.items.every(i => c.pages[0].paras[0].segs.some(s => s.q === i.id))).toBe(true);
  });
  test('a numbered list line keeps its owner', () => { expect(dutyIn('4.6 The Supplier shall deliver quarterly progress reports.')!.title).toBe('Supplier must deliver quarterly progress reports.'); });
  test('lists belong to the line that opened them', () => {
    const c = read(['7. The Tenant shall:', '(a) clean the common areas weekly;', '(b) keep the premises tidy; and', '(c) provide an annual inspection report.', 'The Landlord may enter each month.']);
    expect(c.items.map(i => [i.sentence, i.value])).toEqual([['Tenant must clean the common areas weekly.', 'Every week'], ['Tenant must provide an annual inspection report.', 'Every year']]);
  });
  test('a clock that restarts each month is on the timeline too', () => {
    const c = read(['8.1 The Supplier shall deliver a written report within ten (10) business days after each month end.']), [x] = toClauses([c]);
    expect(everyOf(x)).toBe('Every month'); expect(x.trigs[0].kind).toBe('event');
  });
});

describe('what an amount covers', () => {
  const one = (x: string) => { const c = read([x]), l = toClauses([c]); return c.items.map((i, k) => [i.sentence, i.due, i.ai !== undefined && i.k === 'y' ? 'disagree' : l[k].review ? 'review' : 'agreed']); };
  test.each([
    ['The Client shall pay the Supplier $3,000 per quarter.', 'Client pays $3,000 every quarter.', 'Quarterly, day not stated'],
    ['The Client shall pay a quarterly fee of three thousand dollars ($3,000) on the first day of each calendar quarter.', 'Client pays $3,000 every quarter.', 'Jan 1, 2027, then quarterly'],
    ['The Client shall pay the fee in quarterly instalments of $3,000.', 'Client pays $3,000 every quarter.', 'Quarterly, day not stated'],
    ['The Client shall pay an annual fee of twelve thousand dollars ($12,000) payable in monthly instalments.', 'Client pays $12,000 every year, split into monthly payments.', 'Monthly, day not stated'],
    ['Tenant shall pay base rent in the amount of $48,000 per year in equal monthly installments of $4,000.', 'Tenant pays $48,000 every year, split into monthly payments (rent).', 'Monthly, day not stated'],
    ['The Client shall pay $3,000 on January 1, April 1, July 1 and October 1 of each year.', 'Client pays $3,000 every quarter.', 'Jan 1, 2027, then quarterly'],
    ['The Client shall pay a monthly fee of $500 on the 15th day of each month.', 'Client pays $500 every month.', 'Jan 15, 2027, then monthly'],
    ['The Client shall pay $4,000 on the last day of each month.', 'Client pays $4,000 every month.', 'Dec 31, 2026, then monthly'],
    ['The Client shall pay $5,000 semi-annually.', 'Client pays $5,000 twice a year.', 'Twice a year, day not stated'],
    ['The Client shall pay $75 an hour, invoiced monthly.', 'Client pays $75 per hour.', 'As it’s used'],
    ['The Supplier shall pay $500 for each month of delay.', 'Supplier pays $500 per month of delay.', 'As it’s used'],
    ['The Client shall pay a one-time setup fee of $2,500.', 'Client pays $2,500.', 'Date not stated'],
  ])('%s', (s, title, due) => { const [[t, d, st]] = one(s); expect([t, d]).toEqual([title, due]); expect(st).not.toBe('disagree'); });
  test('two amounts in one sentence are two payments', () => { expect(one('The Client shall pay $500 per month and $3,000 per quarter for support.').map(x => x[0])).toEqual(['Client pays $500 every month.', 'Client pays $3,000 every quarter.']); });
  test('calendar repeats', () => {
    const c = read(['The Client shall pay $4,000 on the last day of each month.', 'The Client shall pay $900 on the first day of each calendar quarter.']); for (const i of c.items) c.conf[i.id] = { v: i.value, how: 'confirmed' };
    const ics = toIcs(calEvents([c]), '1 day before'); expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'); expect(ics).toContain('RRULE:FREQ=MONTHLY;INTERVAL=3'); expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(nextOccurrence('2000-01-31', 'monthly', D(2027, 1, 5)).getDate()).toBe(28); expect(nextOccurrence('2000-01-31', 'monthly', D(2027, 2, 5)).getDate()).toBe(31);
  });
  test('a split payment never shows its full amount as each payment', () => { const c = read(['The Client shall pay an annual fee of $12,000, billed monthly on the first day of each month.']); c.conf[1] = { v: '$12,000', how: 'confirmed' }; expect(calEvents([c])[0].title).toContain('instalment of the $12,000 total'); });
  test('an annual fee in instalments counts once in the yearly total', () => { expect(perYear(read(['The Client shall pay an annual fee of $12,000, billed monthly.', 'The Client shall pay $3,000 per quarter.']))).toBe(24000); });
});
