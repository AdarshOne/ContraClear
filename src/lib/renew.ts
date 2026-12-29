// Renewal clauses. The one thing that must never be wrong is the direction:
//   auto     it renews by itself, and notice STOPS it;
//   option   it ends by itself, and notice RENEWS it (most commercial leases);
//   unclear  the wording doesn't settle it. The person is asked, never given a guess.
// Dates lean early: with two ways to count, the earlier day wins, because early is safe and late is not.
import type { Contract, Item, RenewDir } from './types';
import { DATE_RE, D, addDays, businessOnOrBefore, daysBetween, fmt, fmtShort, fromIso, iso, monthIndex, offDay, parseDate, plusMonths, today } from './dates';

const DOC = String.raw`(?:term|lease|agreement|contract|tenancy)`;
const OTHER = /\brenew\w*\s+(?:(?:its|the|all|any|such|their)\s+)?(?:[a-z]+\s+)?(?:insurance|polic(?:y|ies)|permits?|certificates?|registrations?)\b/i;
const EXTENDS = new RegExp(String.raw`\bexten(?:d|ds|ded|ding)\s+(?:(?:the|this|its|such)\s+)?(?:(?:initial|current|original|then-current)\s+)?${DOC}\b|\b${DOC}\s+(?:\w+\s+){0,4}extended?\b|\b(?:option|right)s?\s+(?:to\s+extend|of\s+extension)\b|\bextension\s+(?:of\s+(?:the\s+|this\s+)?${DOC}|terms?|periods?|options?)\b`, 'i');
/** Is this about the contract itself carrying on (not renewing insurance, or extending a delivery date)? */
export const aboutRenewal = (s: string) => (/\brenew/i.test(s) && !OTHER.test(s)) || EXTENDS.test(s) || (/\banniversary\b/i.test(s) && /\b(?:cancel|terminat)/i.test(s) && /\bnotice\b/i.test(s));

const R = String.raw`(?:renew\w*|exten(?:d|sion)\w*)`;
const STOPS = new RegExp([
  String.raw`\bautomatic(?:ally)?\b[^.;]{0,50}\b${R}`, String.raw`\b${R}\b[^.;]{0,50}\bautomatic`, String.raw`\bnon-?renew`,
  String.raw`\b(?:not|against|prevent|stop|decline)\s+(?:to\s+)?(?:\w+\s+){0,2}${R}`, String.raw`\bnot\s+(?:wish|want|intend|desire|elect)\w*\s+(?:for\s+\w+\s+\w+\s+)?to\s+(?:be\s+)?${R}`,
  String.raw`\b${R}\b[^.;]{0,120}\bunless\b[^.;]{0,120}\b(?:notice|cancel\w*|terminat\w*|notif\w*)`, String.raw`\bunless\b[^.;]{0,120}\b(?:notice|cancel\w*|terminat\w*|notif\w*)\b[^;]{0,160}\b(?:shall|will|is|be|renews|extends)\b[^.;]{0,40}\b${R}`,
].join('|'), 'i');
const STARTS = new RegExp([
  String.raw`\b(?:option|right|entitle\w*|privilege|opportunity)\s+(?:to|of|for)\s+(?:(?:further|one|two|additional)\s+){0,2}${R}`, String.raw`\b(?:renewal|extension)\s+(?:option|right)s?\b`, String.raw`\boptions?\s+(?:to|of|for)\b[^.;]{0,40}${R}`,
  String.raw`\bmay(?:,[^,]{0,80},)?\s+(?:elect\s+to\s+)?${R}`, String.raw`\b(?:elects?|wish(?:es)?|desires?|wants?|intends?|request\w*)\s+(?:to\s+|a\s+|an\s+)?${R}`, String.raw`\bexercis\w*\b[^.;]{0,60}\b(?:option|right|renew\w*|exten\w*)`, String.raw`\boption\b[^.;]{0,60}\bexercis`,
  String.raw`\brequest\b[^.;]{0,260}\b(?:grant|give)\b[^.;]{0,60}\b${R}`,
  String.raw`\b(?:in order\s+)?to\s+renew\b[^.;]{0,60}\b(?:must|shall)\b`, String.raw`\bfailing which\b[^.;]{0,60}\b(?:option|right)\b`,
].join('|'), 'i');
const NO_RIGHT = new RegExp(String.raw`\b(?:no|not have (?:any|an?|the))\s+(?:option|right|entitlement)\s+(?:to|of)\s+(?:\w+\s+)?${R}`, 'i');
/** Which way notice works in this wording; undefined when it says nothing either way. */
export function direction(s: string): RenewDir | undefined {
  const stop = STOPS.test(s), start = STARTS.test(s.replace(/\bnot\s+to\s+(?:renew|extend)\w*/gi, ' '));
  if (stop && start) return 'unclear'; if (stop) return 'auto'; if (start) return 'option';
  return /\b(?:cancel|terminat)\w*\b[^.;]{0,80}\bnotice\b|\bnotice\b[^.;]{0,40}\b(?:cancel|terminat)/i.test(s) ? 'auto' : undefined;
}
/** The second reading of the direction: word by word, no patterns shared with the first. */
export function directionByWords(q: string): RenewDir {
  const t = q.toLowerCase().replace(/non-?renew/g, 'not renew').split(/[^a-z]+/).filter(Boolean), at = (re: RegExp) => t.flatMap((w, i) => re.test(w) ? [i] : []);
  const core = at(/^(renew|exten)/), refuses = core.some(i => t.slice(Math.max(0, i - 3), i).includes('not')), stop = refuses || at(/^automatic/).length > 0 || (at(/^unless$/).length > 0 && core.length > 0);
  const go = !refuses && (at(/^(options?|exercis\w*|entitled|right|request)$/).length > 0 || at(/^(elects?|wish(es)?|desires?)$/).some(i => core.some(k => k > i && k - i <= 4))); const may = core.some(i => t.slice(Math.max(0, i - 2), i).includes('may'));
  return stop === (go || may) ? 'unclear' : stop ? 'auto' : 'option';
}

const NUMS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NW = `(?:${[...Object.keys(NUMS), 'hundred'].sort((a, b) => b.length - a.length).join('|')})`;
const wordNum = (s: string) => s.toLowerCase().split(/[^a-z]+/).reduce((n, w) => w === 'hundred' ? (n || 1) * 100 : n + (NUMS[w] ?? 0), 0);
export type Unit = 'day' | 'week' | 'month' | 'year';
export interface Span { n: number; unit: Unit; biz: boolean; at: number; end: number; /** The number written in words, when it is. */ words?: number }
/** Every length of time in the text: "six (6) months", "180 days", "one hundred and eighty days". */
export function spans(s: string): Span[] {
  const re = new RegExp(String.raw`(?:\b(${NW}(?:(?:\s+and\s+|[\s-]+)${NW})*)\s*)?(?:\(?\b(\d{1,3})\)?)?\s*(business|working|calendar|clear|full|consecutive)?\s*\b(day|week|month|year)s?\b`, 'gi');
  return [...s.matchAll(re)].flatMap(m => { const words = m[1] ? wordNum(m[1]) : undefined, n = m[2] ? +m[2] : words; return n ? [{ n, unit: m[4].toLowerCase() as Unit, biz: /business|working/i.test(m[3] || ''), at: m.index!, end: m.index! + m[0].length, words }] : []; });
}
const rough = (p: Span) => p.n * { day: 1, week: 7, month: 30, year: 365 }[p.unit] * (p.biz ? 1.4 : 1);
export const spanLabel = (p: Pick<Span, 'n' | 'unit' | 'biz'>) => `${p.n} ${p.biz ? 'business ' : ''}${p.unit}${p.n === 1 ? '' : 's'}`;
/** Dates written "the 1st day of March, 2023" or "1 March 2023", turned the usual way round. */
export const monthFirst = (s: string) => s.replace(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:day\s+of\s+)?(January|February|March|April|May|June|July|August|September|October|November|December),?\s+(\d{4})\b/gi, '$2 $1, $3');
const allDates = (s: string) => [...monthFirst(s).matchAll(DATE_RE)].map(m => D(+m[3], monthIndex(m[1]), +m[2]));

export interface Notice { dir: RenewDir; /** Last day to give notice, counted back from the end of the term or the renewal date. */ last?: Span; /** Notice given earlier than this doesn't count. */ first?: Span; from: 'end' | 'renewal'; /** A date written in the clause itself. */ on?: Date; /** The clause doesn't say what the period counts back from. */ vague?: boolean }
/** Read one sentence, with the rest of its clause for context. Null when it isn't about giving notice to renew or not. */
export function readNotice(s: string, ctx: string): Notice | null {
  const here = aboutRenewal(s); if ((!here && !aboutRenewal(ctx)) || OTHER.test(s) || NO_RIGHT.test(s)) return null;
  if (!/\b(?:notices?|notif\w+|writing|written|exercis\w+|cancel\w*|terminat\w*|elects?|requests?)\b/i.test(s)) return direction(s) === 'option' ? { dir: 'option', from: 'end' } : null;
  const own = direction(s), dir = own ?? direction(ctx) ?? 'unclear', ps = spans(s);
  for (const m of s.matchAll(/\b(?:before|prior\s+to|in\s+advance\s+of|preceding)\b/gi)) {
    const last = ps.filter(p => p.end <= m.index! && m.index! - p.end <= 60).pop(); if (!last) continue;
    // "not more than twelve and not less than six months before": the shorter one is the last day.
    const mate = ps.filter(p => p.end <= last.at && /^[\s,]*(?:and|nor|or|but)\b/i.test(s.slice(p.end, last.at)) && last.at - p.end <= 50).pop();
    const two = mate ? [last, mate].sort((a, b) => rough(a) - rough(b)) : [last], after = s.slice(m.index!, m.index! + 110);
    const alone = !mate && /\b(?:not|no)\s+(?:more|earlier)\s+than\s*$/i.test(s.slice(0, last.at).trimEnd()); // only says when notice may start
    if (alone) return { dir: 'unclear', from: 'end', vague: true };
    const from = /^\S+(?:\s+(?:to|of))?\s+(?:the\s+|any\s+|each\s+|such\s+|its\s+)?(?:\w+\s+)?(?:renewal|anniversary|(?:commencement|start|beginning)\s+of)/i.test(after) && !/^[^,.;]{0,60}\b(?:expir\w*|end)\b/i.test(after) ? 'renewal' : 'end';
    return { dir, last: two[0], first: two[1], from };
  }
  const on = monthFirst(s).match(new RegExp(String.raw`\b(?:on\s+or\s+before|no(?:t)?\s+later\s+than|by|before|prior\s+to)\s+(?:${DATE_RE.source})`, 'i'));
  if (on) return { dir, on: parseDate(on[0])!, from: 'end' };
  const loose = ps.filter(p => /^[’']?\s*(?:prior\s+|advance\s+|written\s+)*notice\b/i.test(s.slice(p.end))).pop();
  if (loose && dir !== 'auto' && !/\b(?:terminat|cancel)/i.test(s.slice(0, loose.at))) return { dir, last: loose, from: 'end', vague: true };
  return dir === 'option' && own === 'option' ? { dir, from: 'end' } : null;
}

/** The term's end, from two dates ("commencing … and ending …") or a start and a length ("five years from …"). */
export function readTerm(s: string): { start: Date; end: Date; months?: number; cut: number } | null {
  const ds = allDates(s); if (!ds.length) return null;
  const loose = /\b(?:begins?|commences?|starts?|effective)\b[^.]{0,60}?\b(?:ends?|expires?|until|through|terminates?)\s+(?:on\s+)?/i.test(s);
  const strict = /\b(?:commencing|beginning|starting|commences?|begins?|starts?|from)\b[^.]{0,90}?\b(?:ending|expiring|terminating|ends?|expires?|terminates?|until|through|to)\b/i.test(monthFirst(s)) && new RegExp(String.raw`\b${DOC}\b`, 'i').test(s) && !/\$/.test(s);
  const more = s.search(/\b(?:renew|exten(?:d|sion)|option)/i), first = monthFirst(s).search(new RegExp(DATE_RE.source, 'i'));
  if (more >= 0 && more < first) return null; // dates of the renewal term, not this one
  if (ds.length >= 2 && (loose || strict) && ds[1] > ds[0]) { const m = [...s.matchAll(/\b\d{4}\b/g)][1]; return { start: ds[0], end: ds[1], cut: m ? m.index! + 4 : s.length }; }
  if (/\bterm\b/i.test(s) && !/\$/.test(s) && /\b(?:commenc|begin|start|from|effective)/i.test(s)) {
    const p = spans(s).find(x => x.unit === 'year' || x.unit === 'month'); if (!p) return null;
    const months = p.unit === 'year' ? p.n * 12 : p.n, m = s.match(/\b\d{4}\b/); return { start: ds[0], end: addDays(plusMonths(ds[0], months), -1), months, cut: Math.max(p.end, m ? m.index! + 4 : 0) };
  }
  return null;
}

const back = (from: Date, p: Span, prov: string): Date => {
  if (p.unit === 'month' || p.unit === 'year') return plusMonths(from, -p.n * (p.unit === 'year' ? 12 : 1));
  if (!p.biz) return addDays(from, -p.n * (p.unit === 'week' ? 7 : 1));
  let x = from; for (let n = p.n; n > 0;) { x = addDays(x, -1); if (!offDay(x, prov)) n--; } return x;
};
/** Turn a reading into what the person sees: the line, the last day, and how it was worked out. */
export function settle(r: Notice, end: Date | null, endRef: string, ref: string, prov: string): Partial<Item> {
  const { dir } = r, say = (d: string) => dir === 'option' ? `To renew, send written notice by ${d}.` : dir === 'auto' ? `To stop it renewing, send written notice by ${d}.` : `Notice about renewal is due by ${d}. The clause doesn’t clearly say if notice renews it or stops it.`;
  const fact: Item['fact'] = { cls: 'renewal', dir, ...(r.last ? { span: { n: r.last.n, unit: r.last.unit, biz: r.last.biz }, ...(r.last.unit === 'day' ? { days: r.last.n } : {}) } : {}), ...(end ? { end: iso(end) } : {}) };
  const none = (sentence: string, due: string): Partial<Item> => ({ k: 'r', sentence, value: 'Not clear', due, rules: 'not found', cal: 0, iso: undefined, formula: undefined, fact });
  if (!r.last && !r.on) return none('There’s an option to renew, but the last day to ask for it isn’t clear here.', 'Date not stated');
  if (!r.on && !end) return none(`${dir === 'option' ? 'To renew, notice is' : 'Notice is'} needed ${spanLabel(r.last!)} before ${dir === 'option' ? 'the term ends, but the end date' : 'renewal, but the renewal date'} wasn’t found.`, dir === 'option' ? 'End date not found' : 'Renewal date not found');
  const base = r.on ? null : r.from === 'renewal' ? addDays(end!, 1) : end!, raw = r.on ?? back(base!, r.last!, prov), b = businessOnOrBefore(raw, prov), day = fmt(b.date);
  const formula = r.on ? [`The clause says ${fmt(raw)} (${ref})`, b.note] : [dir === 'auto' ? `Term ends ${fmt(end!)} (${endRef}), so it renews ${fmt(addDays(end!, 1))}` : `Term ends ${fmt(end!)} (${endRef})`, `Notice needed: ${spanLabel(r.last!)} before (${ref})`, `${fmt(base!)} minus ${spanLabel(r.last!)} = ${fmt(raw)}`, b.note];
  if (r.first && base) formula.push(`Notice sent before ${fmt(back(base, r.first, prov))} is too early`);
  if (r.vague) formula.push('The clause doesn’t say what the notice period counts back from, so this uses the end of the term');
  return { k: dir === 'unclear' || r.vague ? 'r' : 'o', sentence: say(day), value: day, due: day, rules: day, iso: iso(b.date), cal: 1, formula, fact: { ...fact, ...(r.on ? { iso: iso(raw) } : {}) } };
}
/** Days between the last day for notice and the end of the term, for the trigger. */
export const leadDays = (it: Item) => it.iso && it.fact?.end ? daysBetween(fromIso(it.iso), fromIso(it.fact.end)) : it.fact?.days;

/**
 * Contracts saved before December 30, 2026 could have a renewal the wrong way round, or a day late. Read those again from
 * their own wording; if anything changes, the clause goes back to Needs review with a note.
 */
export function repairRenewals(c: Contract, prov: string): Contract {
  if (c.sample || !c.items.some(i => i.fact?.cls === 'renewal' && !i.fact.dir)) return c;
  const term = c.items.find(i => i.fact?.cls === 'term' && i.iso), conf = { ...c.conf }, hist = { ...c.hist };
  const items = c.items.map(it => {
    if (it.fact?.cls !== 'renewal' || it.fact.dir) return it;
    const ctx = c.pages.flatMap(p => p.paras).map(p => p.segs.map(s => s.x).join('')).find(t => t.includes(it.quote)) || it.quote, r = readNotice(it.quote, ctx);
    if (!r) return it;
    const n = settle(r, term?.iso ? fromIso(term.iso) : null, term?.ref ?? '', it.ref, prov);
    if (r.dir === 'auto' && n.value === it.value) return { ...it, fact: { ...it.fact, ...n.fact } };
    delete conf[it.id]; hist[it.id] = [...(hist[it.id] ?? []), `${fmtShort(today())} · Read again: this used to say “${it.sentence}”`];
    return { ...it, ...n, ai: undefined, aiNote: undefined, conf: undefined };
  });
  return { ...c, items, conf, hist };
}
