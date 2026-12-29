// The clause model behind the main screen (see CONTRACLEAR-HANDOFF.md, sections 4 to 7 and 11).
// `toClauses` turns what the reader found in each contract into one plain-language clause per item;
// everything after it is a pure function of clauses + view state, unit-tested in clauses.test.ts.
import type { Contract, Item } from './types';
import { leadDays, spanLabel } from './renew';
import { agreed } from './types';
import { parseDate, nextOccurrence, today } from './dates';
import { clauseOf, quoteOf, sectionOf, articleOf } from './itemview';

export const TYPES = ['Payment', 'Deadline', 'Renewal', 'Cancellation', 'End date', 'Liability', 'Confidentiality', 'Ownership', 'Notice', 'Ongoing duty'] as const;
export type CType = typeof TYPES[number];
export const TYPEDEF: Record<CType, string> = {
  Payment: 'Money one side must pay the other, including late fees.',
  Deadline: 'An action that must happen within a set time or by a set date.',
  Renewal: 'What happens when the term ends: it renews on its own unless someone gives notice, or it renews only if someone asks in time.',
  Cancellation: 'A side can end the contract early by giving notice.',
  'End date': 'The date the contract or project ends or expires.',
  Liability: 'A limit on who pays, and how much, if something goes wrong.',
  Confidentiality: 'Information that must be kept private, including personal data.',
  Ownership: 'Who owns the work, ideas or shares, and when ownership passes.',
  Notice: 'How official messages between the sides must be sent.',
  'Ongoing duty': 'Something a side must keep doing, with no single due date.',
};
/** Older labels, merged into the ten types. */
const MAP: Record<string, CType> = { 'Late fee': 'Payment', 'Response time': 'Deadline', Term: 'End date', Data: 'Confidentiality', Vesting: 'Ownership', Obligation: 'Ongoing duty', Tax: 'Payment', Termination: 'Cancellation', Insurance: 'Ongoing duty', Condition: 'Deadline', Date: 'Deadline', Other: 'Ongoing duty' };
export const asType = (t?: string): CType | undefined => !t ? undefined : (TYPES as readonly string[]).includes(t) ? t as CType : MAP[t];

export type TKind = 'event' | 'breach' | 'limit' | 'silence' | 'before' | 'repeats' | 'survives';
export const KIND: Record<TKind, { n: string; d: string; auto?: boolean }> = {
  event: { n: 'After an event', d: 'Something happens, then a clock starts.' },
  breach: { n: 'After a breach', d: 'A missed duty starts a time to fix it.' },
  limit: { n: 'When a limit is crossed', d: 'A number passes a set threshold, like uptime or spend.' },
  silence: { n: 'When nobody responds', d: 'No reply in time, so a default applies.' },
  before: { n: 'Before a date', d: 'Act ahead of a known date, like a renewal.', auto: true },
  repeats: { n: 'On a schedule', d: 'Happens again and again, like every year.', auto: true },
  survives: { n: 'After the contract ends', d: 'A duty carries on for a set time after the end.' },
};
export interface Trigger { kind: TKind; if: string; then: string; who: string; days?: number; win: string; phrase: string; miss?: string; anchor?: string; next?: string; until?: boolean }
export interface Clause {
  key: string; cid: string; id: number; file: string; ext: 'pdf' | 'docx' | 'txt';
  title: string; type: CType; term: string; who: string; art: string; sec: string; page: number; lines?: boolean;
  pre: string; hl: string; post: string;
  /** A fixed date (ISO), when the clause has one. */
  date?: string;
  review: boolean; /** Both readings found the same value but one had nothing separate to compare: "Confirm N that look right" may take it. */ bulk: boolean; dismissed: boolean; /** How often it repeats, when it does. */ every?: string;
  trigs: Trigger[]; /** When each hand-marked trigger happened, by trigger index. */ happened: Record<number, string>;
  /** Two readings of the key term, when they differ and the user hasn't chosen. */ sides?: string[];
  order: number;
}

// ---- dates (plain ISO strings, no timezones) ----
const pad = (n: number) => (n < 10 ? '0' : '') + n;
export const addIso = (a: string, n: number) => { const [y, m, d] = a.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
export const dayDiff = (a: string, today: string) => { const p = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(a) - p(today)) / 864e5); };
const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const short = (a: string) => { const [, m, d] = a.split('-').map(Number); return MN[m - 1].slice(0, 3) + ' ' + d; };
export const full = (a: string) => short(a) + ', ' + a.slice(0, 4);
export const monthName = (a: string) => MN[+a.slice(5, 7) - 1] + ' ' + a.slice(0, 4);
export const rel = (dd: number, cap = false) => { const s = dd < 0 ? `${-dd} ${dd === -1 ? 'day' : 'days'} ago` : dd === 0 ? 'today' : dd === 1 ? 'tomorrow' : `in ${dd} days`; return cap ? s[0].toUpperCase() + s.slice(1) : s; };
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** A trigger's due date: computed for "before a date" and schedules, or happened + window once marked. */
export function trigDue(t: Trigger, happened?: string): string {
  if (t.kind === 'before') return t.anchor && t.days !== undefined ? (t.next || addIso(t.anchor, -t.days)) : '';
  if (t.kind === 'repeats') return t.next || '';
  return happened && t.days !== undefined ? addIso(happened, t.days) : '';
}
/** The clause's date (section 6, `dueOf`): its fixed date, else its first trigger's due date. */
export function dueOf(c: Clause): string {
  if (c.date) return c.date;
  for (let i = 0; i < c.trigs.length; i++) { const d = trigDue(c.trigs[i], c.happened[i]); if (d) return d; }
  return '';
}
/** "Due Jan 24 · in 15 days", "Act by Feb 1 · …", "Until …", or "Not started". */
export function trigDueText(t: Trigger, happened: string | undefined, today: string): string {
  const d = trigDue(t, happened); if (!d) return KIND[t.kind].auto ? 'No date found' : 'Not started';
  const head = t.kind === 'repeats' ? 'Next ' : t.kind === 'before' ? 'Act by ' : t.until ? 'Until ' : 'Due ';
  return head + short(d) + ' · ' + rel(dayDiff(d, today));
}

// ---- reading triggers out of the clause wording (exact phrases only; nothing invented) ----
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, ninety: 90, hundred: 100 };
const NUM = String.raw`(?:\d+|[a-z]+(?:-[a-z]+)?)(?:\s*\(\d+\))?`;
const num = (s: string) => { const p = s.match(/\((\d+)\)/); if (p) return +p[1]; const d = s.match(/\d+/); return d ? +d[0] : WORDS[s.trim().toLowerCase()]; };
const toDays = (n: number, unit: string) => /year/i.test(unit) ? n * 365 : /month/i.test(unit) ? n * 30 : /week/i.test(unit) ? n * 7 : n;
const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,;:]+|[\s,;:.]+$/g, '').replace(/^(?:and|then|that|the)\s+/i, (m) => /^the/i.test(m) ? m : '');
const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;
/** The window in a phrase: "within thirty (30) days", "for three (3) years", "sixty (60) days before". */
function windowIn(s: string): { days: number; label: string; phrase: string; at: number; len: number } | null {
  const re = new RegExp(String.raw`\b(within|for|no later than|at least)?\s*(${NUM})\s+(business\s+)?(days?|weeks?|months?|years?)\b(?![’']s)`, 'gi');
  let m: RegExpExecArray | null, n = 0; while ((m = re.exec(s)) && !(n = num(m[2]) || 0)) { /* "each month" isn't a window; keep looking */ }
  if (!m || !n) return null;
  const unit = m[4].replace(/s?$/, n === 1 ? '' : 's'), label = `${n} ${m[3] ? 'business ' : ''}${unit}`;
  return { days: toDays(n, m[4]), label, phrase: `${(m[1] || 'within').toLowerCase() === 'for' ? 'for' : 'within'} ${label}`, at: m.index, len: m[0].length };
}
/** One or more triggers for an item, from its fields and its clause wording. */
export function triggersOf(it: Item, clause: string, type: CType, who: string): Trigger[] {
  const q = it.quote, s = clause || q, out: Trigger[] = [];
  // Before a date: the renewal notice deadline the rules check already worked out.
  if (it.fact?.cls === 'renewal' && it.iso && (it.fact.dir === 'option' || it.fact.dir === 'unclear')) {
    const opt = it.fact.dir === 'option', sp = it.fact.span ? `${spanLabel(it.fact.span)} before` : `By ${full(it.iso)}`;
    out.push({ kind: 'before', if: it.fact.end ? `The term ends ${full(it.fact.end)}` : 'The term ends', then: opt ? 'Send notice to renew' : 'Read the clause, then send notice', who, days: leadDays(it) ?? 0, win: sp, phrase: sp, anchor: it.fact.end || it.iso, next: it.iso, miss: opt ? 'The option to renew is lost and the contract ends' : undefined }); return out;
  }
  if (it.fact?.cls === 'renewal' && (it.fact.days || it.fact.span) && it.iso) {
    const rs = it.formula?.[0]?.split(/renews\s+/)[1] || '', rm = rs.match(/^([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})/), renew = rm ? new Date(+rm[3], MN.findIndex(x => x.startsWith(rm[1])), +rm[2], 12) : parseDate(rs);
    out.push({ kind: 'before', if: renew ? `It renews ${it.formula![0].split(/renews\s+/)[1]}` : 'It renews', then: 'Send notice not to renew', who, days: leadDays(it) ?? it.fact.days, win: it.fact.span ? `${spanLabel(it.fact.span)} before` : `${it.fact.days} days before`, phrase: it.fact.span ? `${spanLabel(it.fact.span)} before` : `${it.fact.days} days before`, anchor: renew ? isoOf(renew) : it.iso, next: it.iso, miss: 'It renews for another term' });
    return out;
  }
  // A repeating duty the reader already worked out.
  if (it.fact?.every) {
    const then = it.sentence.replace(/^.*?\b(?:must|will|is responsible for)\s+/, '').replace(/[.…]$/, '');
    out.push({ kind: 'repeats', if: it.fact.every, then: cap(then), who, win: it.fact.every, phrase: '', next: it.iso && it.recur ? isoOf(nextOccurrence(it.iso, it.recur, today())) : undefined }); return out;
  }
  const w = windowIn(q) || windowIn(s);
  // On a schedule: recurring payments or duties with no clock of their own.
  if (!w) {
  const every = s.match(/\b(annually|every year|each year|yearly|monthly|every month|each month|quarterly|every quarter)\b(?![’']s)/i);
    if (it.every) { out.push({ kind: 'repeats', if: it.every, then: cap(tidy(q.match(/\b(?:shall|must|will|agrees? to)\s+([^.;]+)/i)?.[1] || it.sentence)), who, win: it.every, phrase: '', next: it.iso && it.recur ? isoOf(nextOccurrence(it.iso, it.recur, today())) : undefined }); return out; }
    if (every || it.recur) {
      const y = /year|annual/i.test(every?.[0] || it.recur || ''), qtr = /quarter/i.test(every?.[0] || '');
      const act = (q.match(/\b(?:shall|must|will|agrees? to)\s+([^.;]+)/i)?.[1] || it.sentence).replace(/\b(annually|every year|each year|yearly|monthly|every month|each month)\b/i, '');
      out.push({ kind: 'repeats', if: qtr ? 'Every quarter' : y ? 'Every year' : 'Every month', then: cap(tidy(act)), who, win: qtr ? 'Every quarter' : y ? 'Every year' : 'Every month', phrase: '', next: it.iso ? isoOf(nextOccurrence(it.iso, it.recur ?? (y ? 'yearly' : 'monthly'), today())) : undefined });
      return out;
    }
    return out;
  }
  const action = (text: string) => { const m = text.match(/\b(?:shall|must|will|agrees? to|may)\s+(.+)/i); return cap(tidy((m ? m[1] : text).replace(new RegExp(String.raw`\s*(?:promptly and in any event\s+)?(?:within|for|no later than)\s+${NUM}\s+(?:business\s+)?(?:days?|weeks?|months?|years?).*$`, 'i'), '').replace(/\b(?:promptly and in any event)\b/i, ''))); };
  // After the contract ends: survival periods.
  if (/\bsurviv|\bafter (?:the )?(?:termination|expiry|expiration|end)\b|\bafter disclosure\b/i.test(s) && /\byears?\b/i.test(w.label)) {
    out.push({ kind: 'survives', if: 'The agreement ends', then: action(q), who, days: w.days, win: w.label, phrase: `for ${w.label}`, until: true }); return out;
  }
  // When nobody responds: "deemed accepted unless … objects within 10 days of delivery".
  const deemed = s.match(/\b(?:is|are|shall be|will be)\s+deemed\s+([a-z]+)/i) || s.match(/\bsilence\s+(?:counts|is treated|will count)\s+as\s+(?:an?\s+)?([a-z]+)/i);
  if (deemed && /\bunless|\bif no\b|\bfails? to\b|\bsilence\b/i.test(s)) {
    const of = s.slice(w.at + w.len).match(/^\s*(?:of|after|from|following)\s+([^,.;]+)/i)?.[1];
    out.push({ kind: 'silence', if: of ? cap(tidy(of)) : 'No reply', then: action(s.search(/\bunless\b/i) >= 0 ? s.slice(s.search(/\bunless\b/i) + 7) : q) || 'Reply in writing', who, days: w.days, win: w.label, phrase: w.phrase, miss: cap(`counts as ${deemed[1].toLowerCase()}`) }); return out;
  }
  // If X happens, then Y within N: lead clause before the comma, or "within N days of X".
  const lead = s.match(/^(?:\d+(?:\.\d+)*\.?\s+)?(?:[A-Z][\w ]{0,30}\.\s+)?(?:if|in the event (?:that|of)|where|upon|when|should)\s+([^,]+),\s*(.+)$/i);
  const of = q.slice((windowIn(q)?.at ?? 0) + (windowIn(q)?.len ?? 0)).match(/^\s*(?:of|after|from|following|upon)\s+([^,.;]+)/i)?.[1];
  const ifText = lead ? lead[1] : of || '';
  if (!ifText) return out;
  const kind: TKind = /\b(?:falls?|drops?) below|\bexceeds?\b|\bmore than\b|\bless than\b|\bbelow\s+\d|\babove\s+\d/i.test(ifText) ? 'limit' : /\bbreach|\bfails? to|\bdefault|\bnon-?conform/i.test(s) ? 'breach' : 'event';
  const miss = s.match(/\b(?:failing which|otherwise|or else)\s*,?\s*([^.;]+)/i)?.[1];
  out.push({ kind, if: cap(tidy(ifText)), then: action(lead ? lead[2] : q), who, days: w.days, win: w.label, phrase: w.phrase, ...(miss ? { miss: cap(tidy(miss)) } : {}) });
  // A second clock in the same clause ("…; a late fee applies after 60 days").
  const rest = s.slice(s.indexOf(q) + q.length), w2 = windowIn(rest);
  if (w2 && /\b(?:after|of|from)\b/i.test(rest.slice(w2.at + w2.len, w2.at + w2.len + 12)) && type === 'Payment') out.push({ kind: 'event', if: cap(tidy(ifText)), then: cap(tidy(rest.slice(0, w2.at).replace(/^[\s;,.]+/, ''))) || 'Late fee applies', who, days: w2.days, win: w2.label, phrase: w2.phrase });
  return out;
}

/** The ten types, from what the reader found, the wording, and what the user chose. Money moving wins: Payment. */
export function typeFor(it: Item, clause: string, edited?: string): CType {
  const e = asType(edited); if (e) return e;
  const s = (clause || it.quote) + ' ' + it.sentence, cls = it.fact?.cls;
  if (cls === 'renewal' || /\bstop it renewing|\bnon-renewal|\bauto(?:matically)?[- ]renew|\brenews?\b.*\bunless\b/i.test(s)) return 'Renewal';
  if (cls === 'payment' || cls === 'late' || cls === 'tax' || it.kind === 'money') return 'Payment';
  if (cls === 'term' || /\b(?:runs|continues) until\b|\b(?:ends|expires|terminates) on\b|\binitial term\b/i.test(it.sentence + ' ' + it.quote)) return 'End date';
  if (cls === 'duty') return 'Ongoing duty';
  if (cls === 'cancel') return 'Cancellation';
  if (cls === 'notice' || /\bnotices?\b[^.]{0,60}\b(?:by|via) (?:e-?mail|courier|registered mail|mail|hand)\b|\bnotice must go\b/i.test(s)) return 'Notice';
  if (/\b(?:limitation of|aggregate|total|maximum) liabilit|\bliabilit\w* (?:shall|will|is) (?:not exceed|limited|capped)|\bnot (?:be )?liable\b|\bindemnif|\bloss or damage\b/i.test(s) && !/\binsurance\b/i.test(s)) return 'Liability';
  if (/\bconfidential|\bpersonal (?:data|information)|\bprivacy\b|\bnon-disclosure\b/i.test(s)) return 'Confidentiality';
  if (/\bown(?:s|ership)\b|\bintellectual property\b|\bvest|\btitle (?:to|in)\b|\bassigns?\b.*\brights?\b/i.test(s)) return 'Ownership';
  if (/\b(?:terminate|cancel|resign)\b/i.test(s) && /\bnotice\b/i.test(s)) return 'Cancellation';
  if (cls === 'insurance') return /\brenew/i.test(s) ? 'Renewal' : 'Ongoing duty';
  if (cls === 'deadline' || it.kind === 'date' || /\bwithin\b/i.test(s)) return 'Deadline';
  return 'Ongoing duty';
}

export const extOf = (name: string): Clause['ext'] => { const e = name.split('.').pop()!.toLowerCase(); return e === 'pdf' ? 'pdf' : e === 'docx' || e === 'doc' ? 'docx' : 'txt'; };
/** One clause per item. A clause needs review when the two readings didn't agree, or a trigger part isn't stated. */
const cache = new WeakMap<Contract, Clause[]>();
export function toClauses(cs: Contract[]): Clause[] {
  const out: Clause[] = []; let order = 0;
  for (const c of cs) { let l = cache.get(c); if (!l) cache.set(c, l = contractClauses(c)); for (const x of l) out.push(x.order === order ? x : { ...x, order }), order++; }
  return out;
}
function contractClauses(c: Contract): Clause[] {
  const out: Clause[] = []; const order = 0;
  for (const it of c.items) {
    const e = c.edits?.[it.id] ?? {}, quote = quoteOf(c, it), cl = clauseOf(c, it), text = cl.text, at = text.indexOf(quote);
    const sec = sectionOf(it, c), type = typeFor(it, text, e.type), who = e.who || it.who;
    const sides = it.conf && it.ai !== undefined && c.pick[it.id] === undefined && c.conf[it.id] === undefined ? it.conf.map(x => x.v) : undefined;
    const term = c.conf[it.id]?.v ?? e.value ?? (it.conf && c.pick[it.id] !== undefined ? it.conf[c.pick[it.id]].v : it.value);
    const fired = c.fired?.[it.id] ?? {}, trigs = triggersOf(it, text, type, who);
    out.push({
      key: c.id + ':' + it.id, cid: c.id, id: it.id, file: c.files[0] || c.name, ext: extOf(c.files[0] || ''),
      title: e.title || it.sentence || quote.slice(0, 90), type, term: term || '', who, art: articleOf(c, sec), sec: sec ? '§' + sec : '', page: it.page, lines: c.lines,
      pre: at >= 0 ? text.slice(0, at) : '', hl: at >= 0 ? quote : quote, post: at >= 0 ? text.slice(at + quote.length) : '',
      date: e.iso || (it.iso && it.recur ? isoOf(nextOccurrence(it.iso, it.recur, today())) : it.iso), review: c.conf[it.id] === undefined && !c.dis[it.id] && (!agreed(it) || !!sides || trigs.some(t => !t.if || !t.then || !t.win)), bulk: !!it.aiNote && !sides, dismissed: !!c.dis[it.id],
      every: it.every ?? (it.recur === 'monthly' ? 'Every month' : it.recur === 'yearly' ? 'Every year' : undefined), trigs, happened: fired, sides, order,
    });
  }
  return out;
}

// ---- view derivations ----
export interface View { view: 'list' | 'timeline' | 'triggers'; file: string; q: string; types: CType[]; status: 'all' | 'review' | 'renew'; sort: { key: '' | 'title' | 'type' | 'term' | 'loc' | 'status'; dir: 'asc' | 'desc' }; groupBy: 'file' | 'type' | 'none'; bin: boolean }
export const hay = (c: Clause) => (c.title + ' ' + c.type + ' ' + c.term + ' ' + c.pre + c.hl + c.post + ' ' + c.file).toLowerCase();
/** Filter by file, recycle bin, type and search. `hays` caches the search text per clause. */
export function base(all: Clause[], v: View, hays?: Map<string, string>): Clause[] {
  const q = v.q.trim().toLowerCase();
  return all.filter(c => c.dismissed === v.bin && (v.file === 'all' || c.cid === v.file) && (!v.types.length || v.types.includes(c.type)) && (!q || (hays?.get(c.key) ?? hay(c)).includes(q)));
}
/** "Every month", "Every year": a clause on a schedule belongs to the Timeline, not to Triggers. */
export const everyOf = (c: Clause): string => c.trigs.find(t => t.kind === 'repeats')?.win ?? c.every ?? '';
/** Clauses shown in the current view, before the status segment. */
export const inView = (b: Clause[], view: View['view']) => view === 'timeline' ? b.filter(c => dueOf(c) || everyOf(c)) : view === 'triggers' ? b.filter(c => c.trigs.some(t => t.kind !== 'repeats')) : b;
export function counts(v: Clause[]) { return { all: v.length, review: v.filter(c => c.review).length, renew: v.filter(c => c.type === 'Renewal').length }; }
export function bySegment(v: Clause[], status: View['status'], view: View['view']): Clause[] {
  const st = status === 'renew' && view !== 'timeline' ? 'all' : status;
  return st === 'all' ? v : st === 'renew' ? v.filter(c => c.type === 'Renewal') : v.filter(c => c.review);
}
export function sorted(l: Clause[], s: View['sort']): Clause[] {
  if (!s.key) return l; const d = s.dir === 'asc' ? 1 : -1;
  const val = (c: Clause) => s.key === 'loc' ? c.order : s.key === 'status' ? (c.review ? 0 : 1) : String(c[s.key as 'title' | 'type' | 'term']).toLowerCase();
  return l.slice().sort((a, b) => { const x = val(a), y = val(b); return x < y ? -d : x > y ? d : a.order - b.order; });
}
export interface Group { id: string; name: string; items: Clause[]; pending: number }
export function groupList(l: Clause[], by: View['groupBy'], fileOrder: { id: string; name: string }[], oneFile: boolean): Group[] {
  const mk = (id: string, name: string, items: Clause[]) => ({ id, name, items, pending: items.filter(c => c.review).length });
  if (by === 'file' && !oneFile) return fileOrder.map(f => mk(f.id, f.name, l.filter(c => c.cid === f.id))).filter(g => g.items.length);
  if (by === 'type') return TYPES.map(t => mk('t:' + t, t, l.filter(c => c.type === t))).filter(g => g.items.length);
  return l.length ? [mk('all', '', l)] : [];
}
/** Timeline: dated clauses by month, with an Overdue group first. */
export function timeline(l: Clause[], today: string): Group[] {
  const items = l.filter(c => dueOf(c)).sort((a, b) => dueOf(a) < dueOf(b) ? -1 : dueOf(a) > dueOf(b) ? 1 : a.order - b.order), out: Group[] = [];
  for (const c of items) { const d = dueOf(c), over = dayDiff(d, today) < 0, id = over ? 'overdue' : d.slice(0, 7); let g = out.find(x => x.id === id); if (!g) out.push(g = { id, name: over ? 'Overdue' : monthName(d), items: [], pending: 0 }); g.items.push(c); if (c.review) g.pending++; }
  // Repeating clauses with no start date stated still belong here, after the dated ones.
  const loose = l.filter(c => !dueOf(c) && everyOf(c)); if (loose.length) out.push({ id: 'schedule', name: 'On a schedule', items: loose, pending: loose.filter(c => c.review).length });
  return out;
}
export interface TRow { c: Clause; i: number; t: Trigger }
/** Triggers: one row per trigger, grouped by kind in the order of KIND. */
export function triggerGroups(l: Clause[]): { kind: TKind; rows: TRow[] }[] {
  return (Object.keys(KIND) as TKind[]).filter(k => k !== 'repeats').map(kind => ({ kind, rows: l.flatMap(c => c.trigs.map((t, i) => ({ c, i, t })).filter(r => r.t.kind === kind)) })).filter(g => g.rows.length);
}
/** The next clause that needs review after `key`, wrapping around. */
export function nextReview(flat: Clause[], key: string): string {
  const i = flat.findIndex(c => c.key === key);
  for (let j = 1; j <= flat.length; j++) { const c = flat[(i + j) % flat.length]; if (c.review && c.key !== key) return c.key; }
  return key;
}
