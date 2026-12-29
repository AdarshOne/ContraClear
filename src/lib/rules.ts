// The rules check: deterministic patterns for money, dates, durations and notices.
// It never guesses. If it can't work something out, the item is "Couldn't verify".
import type { Item, NotFound, Page } from './types';
import { dow, fmt, iso, parseDate, today } from './dates';
import { aboutRenewal, readNotice, readTerm, settle, type Notice } from './renew';
import { amountEvery, rateOf, dutyDate, dutyIn, everyIn, freqKey } from './recur';

export interface RawPage { n: number; file: string; h: string; paras: string[]; /** OCR confidence 0–1, scanned pages only */ quality?: number }
export interface RulesResult { pages: Page[]; items: Item[]; nf: NotFound[]; cp: string; type: string; year: string }

const WORDNUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fifteen: 15, thirty: 30, sixty: 60, ninety: 90 };
const money = (n: number) => '$' + n.toLocaleString('en-CA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const sentences = (t: string) => t.split(/(?<=[.;])\s+(?=[A-Z(“"])/).map(s => s.trim()).filter(s => s.length > 12);
const subject = (s: string) => { const m = s.match(/\b((?:The\s+)?[A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+)?)\s+(?:shall|must|will|agrees?\s+to|may|is\s+responsible)\b/); return m ? m[1].replace(/^The\s+/, '') : ''; };
const daysIn = (s: string): { n: number; biz: boolean } | null => {
  const m = s.match(/(?:\b([a-z-]+)\s+)?\(?(\d{1,3})\)?\s+(business\s+|calendar\s+|working\s+)?days?\b/i) || s.match(/\b(one|two|three|four|five|six|seven|ten|fifteen|thirty|sixty|ninety)\s+()(business\s+|calendar\s+|working\s+)?days?\b/i);
  if (!m) return null; const n = m[2] ? +m[2] : WORDNUM[m[1].toLowerCase()]; return n ? { n, biz: /business|working/i.test(m[3] || '') } : null;
};
export const splitLead = (t: string): [string, string] => { const m = t.match(/^((?:Section\s+)?\d+(?:\.\d+)*\.?\s+[A-Z][^.:]{0,48}[.:])\s+(.+)$/s); return m ? [m[1], m[2]] : ['', t]; };

export function runRules(raw: RawPage[], prov: string, lines = false): RulesResult {
  const now = today(), items: Item[] = []; let id = 0;
  const all = raw.map(p => p.paras.join('\n')).join('\n');
  const loc = (n: number, sec: string) => (lines ? `line ${n}` : `p. ${n}`) + (sec ? ` · §${sec}` : '');
  // Pass 1: the term, which the renewal maths depends on.
  let termEnd: Date | null = null, termStart: Date | null = null, termRef = '', list = '', ctx = '';
  const renewals: { it: Item; r: Notice }[] = [];
  const add = (p: RawPage, sec: string, quote: string, f: Partial<Item> & Pick<Item, 'kind' | 'sentence' | 'value' | 'who' | 'due' | 'rules'>) => {
    id++; items.push({ id, k: 'o', cal: 0, quote, ref: loc(p.n, sec), qid: 'q' + id, page: p.n, ...f });
  };
  const repeat = (p: RawPage, sec: string, s: string, d: NonNullable<ReturnType<typeof dutyIn>>) => {
    const on = dutyDate(s, d.label, now, termStart), next = on ? fmt(on.next) : '';
    add(p, sec, s.replace(/[.;]\s*(?:and|or)?$/, ''), { kind: 'duty', sentence: d.title, value: d.label, who: d.stated ? d.who : 'Not stated in this clause', every: d.label, recur: on?.recur, iso: on?.iso, cal: on ? 1 : 0,
      due: on ? `${next}, then ${d.label.toLowerCase()}` : `${d.label}, start date not stated`, rules: d.label, formula: on ? [`${on.how} (${loc(p.n, sec)})`, `Today is ${fmt(now)}`, `Next one = ${next}`] : undefined, fact: { cls: d.pay ? 'payment' : 'duty', every: d.label, dated: !!on } });
  };
  const FREQ: Record<string, string> = { 'Every week': 'weekly', 'Every month': 'monthly', 'Every quarter': 'quarterly', 'Every year': 'yearly' };
  /** One amount: what it covers, how it's split up, and when it's next due if the clause says. */
  const pay = (p: RawPage, sec: string, s: string, who: string, from = '') => {
    const am = s.match(/\$\s?(\d[\d,]*(?:\.\d{2})?)/)!, amt = +am[1].replace(/,/g, '');
    const pm = s.match(/\b((?:The\s+)?[A-Z][A-Za-z]+)\s+(?:shall|must|will|agrees?\s+to)\s+(?:re)?(?:pay|remit)\s+(?:to\s+)?((?:the\s+)?[A-Z][A-Za-z]+)?/), payer = pm ? pm[1].replace(/^The\s+/, '') : from, payee = pm?.[2];
    // "$500 per month and $3,000 per quarter" is two payments.
    const two = [...s.matchAll(/\$\s?\d[\d,]*(?:\.\d{2})?/g)].find(m => m.index! > am.index! && m[0] !== am[0]), cut = two ? s.lastIndexOf(' and ', two.index!) : -1;
    if (cut > am.index!) { const head = s.slice(0, cut), tail = s.slice(cut + 5), t = tail.match(/\$\s?\d[\d,]*(?:\.\d{2})?/)!;
      if (amountEvery(head, am.index!, am[0].length).base && amountEvery(tail, t.index!, t[0].length).base) { pay(p, sec, head, who, payer); pay(p, sec, tail, who, payer); return; } }
    const what = /late fee/i.test(s) ? 'late fee' : /insurance/i.test(s) ? 'insurance cover' : /\brent\b/i.test(s) ? 'rent' : /hosting|\bhost\b/i.test(s) ? 'hosting' : /\blicen[cs]e\b/i.test(s) ? 'licence fee' : /lease/i.test(s) ? 'lease charge' : /retainer/i.test(s) ? 'retainer' : /deposit/i.test(s) ? 'deposit' : 'amount';
    const isFee = what === 'late fee' || what === 'insurance cover', rate = rateOf(s.slice(am.index! + am[0].length)), { base, paid } = isFee || rate ? { base: undefined, paid: undefined } : amountEvery(s, am.index!, am[0].length), step = paid ?? base;
    const on = step ? dutyDate(s, step, now, termStart) : null, once = !step && !rate ? parseDate(s) : null, anchor = on ? on.next : once;
    const each = (base ? ' ' + (base.startsWith('Every') ? base.toLowerCase() : base.toLowerCase()) : '') + (rate ? ` per ${rate}` : ''), split = paid ? `, split into ${FREQ[paid] ? FREQ[paid] + ' payments' : 'payments ' + paid.toLowerCase()}` : '', then = step ? FREQ[step] ?? step.toLowerCase() : '';
    add(p, sec, s.replace(/[.;]$/, ''), {
      fact: { cls: what === 'insurance cover' ? 'insurance' : what === 'late fee' ? 'late' : 'payment', amt, freq: freqKey(base), ...(paid ? { paid } : {}) },
      kind: 'money', amt: isFee ? undefined : amt, every: isFee ? undefined : step, recur: isFee ? undefined : on?.recur, iso: !isFee && anchor ? on?.iso ?? iso(anchor) : undefined, cal: !isFee && anchor ? 1 : 0,
      sentence: what === 'insurance cover' ? `${who || 'A party'} must carry ${money(amt)} of insurance.` : payer ? `${payer} pays ${money(amt)}${each}${split}${what !== 'amount' ? ` (${what})` : ''}.` : `${money(amt)}${each}${split}${what !== 'amount' ? ` for the ${what}` : ''}. The clause doesn’t say who pays.`,
      value: money(amt) + (rate ? ` per ${rate}` : ''), who: payer ? `${payer} pays${payee ? ' ' + payee.replace(/^the\s+/i, '') : ''}` : 'Not stated in this clause', rules: money(amt),
      due: isFee ? 'When it applies' : anchor ? fmt(anchor) + (then ? `, then ${then}` : '') : step ? `${then[0].toUpperCase() + then.slice(1)}, day not stated` : rate ? 'As it’s used' : 'Date not stated',
      formula: on ? [`${on.how} (${loc(p.n, sec)})`, `Today is ${fmt(now)}`, `Next one = ${fmt(anchor!)}, a ${dow(anchor!)}`] : undefined,
    });
  };
  // The start date is needed for anniversaries, and may be written after the clauses that use it.
  for (const p of raw) for (const para of p.paras) if (!termStart) termStart = readTerm(splitLead(para)[1])?.start ?? null;
  for (const p of raw) for (const para of p.paras) {
    const [lead, body] = splitLead(para); const sec = (lead.match(/\d+(?:\.\d+)*/) || [''])[0];
    if (!/^\s*\(?(?:[a-z]{1,3}|\d{1,2})\)\s/i.test(para)) { list = ''; ctx = body; } // a list belongs to the line that opened it
    for (const s0 of sentences(body)) { let s = s0;
      const opens = s.match(/\b((?:The\s+)?[A-Z]\w+(?:\s[A-Z]\w+)?|[Ee]ach party)\s+(?:shall|must|will|agrees\s+to)\s*:/); if (opens) list = opens[1];
      const who = subject(s);
      // Term: "begins on X and ends on Y", or a start and a length
      const tm: ReturnType<typeof readTerm> = termEnd ? null : readTerm(s);
      if (tm) {
        const end: Date = tm.end; termEnd = end; termRef = loc(p.n, sec);
        // The same sentence may go on to say how it renews; that part is its own clause.
        const tail = aboutRenewal(s.slice(tm.cut)) && readNotice(s.slice(tm.cut), s) ? s.slice(tm.cut).replace(/^[\s,;]+(?:and\s+)?/, '') : '';
        add(p, sec, (tail ? s.slice(0, tm.cut) : s.replace(/,?\s*unless.*$/i, '')).replace(/[.;]$/, ''), { kind: 'date', sentence: `The contract runs until ${fmt(end)}.`, value: fmt(end), who: 'Both parties', due: fmt(end), rules: fmt(end), iso: iso(end), cal: 1, fact: { cls: 'term', iso: iso(end), ...(tm.months ? { months: tm.months } : {}) },
          formula: tm.months ? [`Starts ${fmt(tm.start)} (${termRef})`, `Runs ${tm.months % 12 ? `${tm.months} months` : `${tm.months / 12} ${tm.months === 12 ? 'year' : 'years'}`}, so the last day is ${fmt(end)}`] : undefined });
        if (!tail) continue; s = tail;
      }
      const dn = daysIn(s);
      // Renewal: notice either stops it or is how you renew. Worked out once the end of the term is known.
      const rn = readNotice(s, `${ctx} ${body}`);
      if (rn) {
        const near = `${s} ${body} ${ctx}`, holder = near.match(/\bgrants?\s+(?:to\s+)?(?:the\s+)?([A-Z][a-z]+)/)?.[1] || near.match(/\brequest\s+of\s+the\s+([A-Z][a-z]+)/)?.[1] || near.match(/\b([A-Z][a-z]+)(?:,[^,]{0,80},)?\s+(?:shall\s+have|has|have|is\s+granted|may|wishes|elects|desires|exercises)\b/)?.[1], g = rn.dir === 'option' ? holder : /\breceives?\b/i.test(s) ? '' : /agreement|lease|contract|term\b/i.test(who) ? '' : who;
        const it: Partial<Item> & Pick<Item, 'kind' | 'sentence' | 'value' | 'who' | 'due' | 'rules'> = { kind: 'date', sentence: '', value: '', who: g ? `${g} gives notice` : rn.dir === 'auto' ? 'Either party gives notice' : 'Whoever wants to renew gives notice', due: '', rules: '' };
        add(p, sec, s.replace(/[.;]$/, ''), it); renewals.push({ it: items[items.length - 1], r: rn });
        if (rn.last || rn.on) continue; // with no period, the sentence may still hold an amount
      }
      // Late interest
      const pct = s.match(/(\d+(?:\.\d+)?)\s*%\)?\s*(?:per|a|each)\s+(month|annum|year)/i);
      if (pct && /late|not paid|overdue|unpaid|interest/i.test(s)) {
        const per = /month/i.test(pct[2]) ? 'month' : 'year';
        add(p, sec, s, { kind: 'money', sentence: `Pay late and you owe ${pct[1]}% more each ${per}.`, value: `${pct[1]}% a ${per}`, who: 'Whoever pays late', due: 'When a payment is late', rules: `${pct[1]}%`, fact: { cls: 'late', pct: +pct[1] } }); continue;
      }
      // Amounts
      let am = s.match(/\$\s?(\d[\d,]*(?:\.\d{2})?)/);
      // "maintain insurance of $2,000,000 and provide proof every year": the amount and the repeating duty are two things.
      const ev = am && /insurance/i.test(s) ? everyIn(s) : null, cut = ev ? s.lastIndexOf(' and ', ev.at) : -1;
      if (am && ev && cut > am.index!) { const tail = s.slice(cut + 5), d = dutyIn(`(a) ${tail}`, who || 'A party'); if (d) { repeat(p, sec, tail, d); s = s.slice(0, cut); am = s.match(/\$\s?(\d[\d,]*(?:\.\d{2})?)/); } }
      if (am) { pay(p, sec, s, who); continue; }
      if (/exclusive of[^.]*\b(GST|HST|PST|QST|tax)/i.test(s)) { add(p, sec, s, { kind: 'money', sentence: 'Sales tax is added to every fee.', value: '+ tax', who: 'Whoever pays the fees', due: 'With every invoice', rules: 'exclusive of tax', fact: { cls: 'tax', tax: true } }); continue; }
      // Cancel with notice
      if (dn && /\b(?:cancel|terminat)/i.test(s) && /notice/i.test(s)) { add(p, sec, s, { kind: 'duty', sentence: `${who || 'A party'} can cancel with ${dn.n} ${dn.biz ? 'business ' : ''}days’ notice.`, value: `${dn.n} days’ notice`, who: `${who || 'A party'} gives notice`, due: `Any time, ${dn.n} days ahead`, rules: `${dn.n} days`, fact: { cls: 'cancel', days: dn.n, biz: dn.biz } }); continue; }
      // A duty with a clock on it
      if (dn && /\bwithin\b/i.test(s)) { add(p, sec, s, { kind: 'duty', sentence: `${who || 'A party'} must act within ${dn.n} ${dn.biz ? 'business ' : ''}days here.`, value: `${dn.n} ${dn.biz ? 'business ' : ''}days`, who: who || 'A party', every: everyIn(s, false)?.label, due: `${dn.n} ${dn.biz ? 'business ' : ''}days after the trigger`, rules: `${dn.n} ${dn.biz ? 'business ' : ''}days`, fact: { cls: 'deadline', days: dn.n, biz: dn.biz } }); continue; }
      // Something to do again and again, with no amount on it
      const rd = dutyIn(s, list); if (rd) { repeat(p, sec, s, rd); continue; }
      // How notices must be sent
      if (/\bnotices?\b/i.test(s) && /\b(?:must|shall)\b/i.test(s) && /email|courier|registered mail|in writing|mail\b/i.test(s)) {
        const how = ['email', 'courier', 'registered mail'].filter(w => new RegExp(w, 'i').test(s)).join(' and ') || 'in writing';
        add(p, sec, s.replace(/[.;]$/, ''), { kind: 'duty', sentence: `Any notice must go by ${how}.`, value: how[0].toUpperCase() + how.slice(1), who: 'Both parties', due: 'Whenever you send notice', rules: how, fact: { cls: 'notice', methods: how.split(' and ') } }); continue;
      }
    }
  }
  // Pass 2: work out the last day for notice now that the term is known.
  const dated = renewals.some(x => x.r.last || x.r.on); let told = false;
  for (const { it, r } of renewals) {
    // "There's an option to renew" is said once, and only when no clause gives the deadline.
    const open = !r.last && !r.on; if (open && (dated || told)) { items.splice(items.indexOf(it), 1); continue; }
    told ||= open; Object.assign(it, settle(r, termEnd, termRef, it.ref, prov));
  }
  // "Not found" is a real result: say so, with what was searched.
  const pagesWord = `${raw.length} ${lines ? 'lines' : raw.length === 1 ? 'page' : 'pages'}`;
  const NF: [RegExp, string, string, string][] = [
    [/renew/i, 'Automatic renewal', 'No renewal wording on any page.', 'renew'],
    [/increase|escalat|adjust(?:ed|ment)? .{0,30}(?:price|fee|rate)/i, 'Renewal price increase', 'No clause lets them raise the price.', 'price increase'],
    [/insurance/i, 'Insurance you must carry', 'No insurance wording on any page.', 'insurance'],
    [/late fee|interest|overdue/i, 'A charge for paying late', 'No late fee or interest wording.', 'late'],
    [/terminat\w*\s+fee|early\s+terminat/i, 'A fee for leaving early', 'No early termination fee found.', 'termination fee'],
  ];
  const nf = NF.filter(x => !x[0].test(all)).map(x => ({ t: x[1], d: `${x[2]} Searched all ${pagesWord}.`, s: x[3] }));
  // Mark the quotes inside the page text so the preview can trace them.
  const pages: Page[] = raw.map(p => ({ n: p.n, file: p.file, h: p.h, paras: p.paras.map(para => {
    const [lead, body] = splitLead(para); const hits = items.filter(i => i.page === p.n).map(i => ({ i, at: body.indexOf(i.quote) })).filter(h => h.at >= 0).sort((a, b) => a.at - b.at);
    const segs = []; let pos = 0;
    for (const h of hits) { if (h.at < pos) continue; if (h.at > pos) segs.push({ x: body.slice(pos, h.at), q: 0, qid: '' }); segs.push({ x: h.i.quote, q: h.i.id, qid: h.i.qid }); pos = h.at + h.i.quote.length; }
    if (pos < body.length) segs.push({ x: body.slice(pos), q: 0, qid: '' });
    return { lead, segs };
  }) }));
  const cpm = all.match(/\bbetween\s+(.{2,60}?)\s*(?:\(|,|\band\b)/i);
  const type = /\blease\b|\btenant\b|\blandlord\b/i.test(all) && !/statement of work|services/i.test(all.slice(0, 600)) ? 'Lease' : /non-?disclosure|confidentiality agreement/i.test(all.slice(0, 600)) ? 'NDA' : /licen[cs]e agreement/i.test(all.slice(0, 600)) ? 'Licence' : 'Services';
  const first = parseDate(all);
  return { pages, items, nf, cp: cpm ? cpm[1].replace(/\s+(Inc|Ltd|LLC|Corp)\.?$/i, '').trim() : 'Unknown counterparty', type, year: String((first || now).getFullYear()) };
}
