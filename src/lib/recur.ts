// Repeating duties: "renew its insurance every year", "deliver quarterly reports", "service the unit every six (6) months".
// Reads how often from the wording, and a date only when the clause states one. Nothing is guessed: when the start
// isn't stated the duty has a frequency and no date.
import type { Recur } from './types';
import { MD_RE, D, fmt, iso, monthIndex, nextOccurrence, parseDate } from './dates';

const N: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, nine: 9, ten: 10, twelve: 12, eighteen: 18, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };
const NUM = String.raw`(?:(?:${Object.keys(N).join('|')})(?:[\s-]+(?:\(\d+\)))?|\(?\d{1,3}\)?)`;
const toNum = (s?: string) => { if (!s) return 1; const d = s.match(/\d+/); return d ? +d[0] : N[s.trim().toLowerCase()] ?? NaN; };
const KINDS = String.raw`(?:(?:calendar|contract|fiscal|financial|lease|business|working|successive)\s+)?`;
// "Monthly fee", "annual rent": the word describes an amount, not something to do again and again.
export const AMOUNTISH = /^\s*(?:[a-z-]+\s+)?(?:fees?|rent|rental|charges?|payments?|retainer|subscription|instal?ments?|costs?|spend|prices?|rates?|revenue|salary|amounts?|premiums?|budget|aggregate|limits?|cap|minimum|uptime|availability|hours|allowance|turnover|interest|basis points)\b/i;
const label = (n: number, unit: string) => { const u = unit.toLowerCase().replace(/s$/, ''); if (u === 'month' && n === 12) return 'Every year'; if (u === 'month' && n === 3) return 'Every quarter'; return n === 1 ? `Every ${u}` : `Every ${n} ${u}s`; };
const ADV: [RegExp, string][] = [[/semi-?\s?annual(?:ly)?|bi-?annual(?:ly)?|half-?yearly/, 'Twice a year'], [/bi-?weekly|fortnightly/, 'Every 2 weeks'], [/bi-?monthly/, 'Every 2 months'], [/annual(?:ly)?|yearly/, 'Every year'], [/quarterly/, 'Every quarter'], [/monthly/, 'Every month'], [/weekly/, 'Every week'], [/daily/, 'Every day']];
export interface Every { label: string; at: number; len: number; /** "an annual report": the word sits in front of what's done. */ adj: boolean }
/** How often, from the wording. Null when nothing repeats, or when the words describe an amount, a limit or a delay. */
export function everyIn(s: string, adjectives = true): Every | null {
  const hit = (re: string) => new RegExp(re, 'i').exec(s), out: Every[] = [];
  const tw = hit(String.raw`\b(once|twice)\s+(?:(?:in|during)\s+)?(?:a|per|each|every)\s+(?:and\s+every\s+)?(${NUM}\s+)?${KINDS}(days?|weeks?|months?|quarters?|years?)\b`);
  if (tw) { const n = toNum(tw[2]), l = label(n, tw[3]); out.push({ label: /twice/i.test(tw[1]) ? 'Twice a ' + tw[3].toLowerCase().replace(/s$/, '') : l, at: tw.index, len: tw[0].length, adj: false }); }
  const times = hit(String.raw`\b(${NUM})\s*times\s+(?:a|per|each|every)\s+${KINDS}(day|week|month|quarter|year)\b`);
  if (times && toNum(times[1])) out.push({ label: `${toNum(times[1])} times a ${times[2].toLowerCase()}`, at: times.index, len: times[0].length, adj: false });
  const ea = hit(String.raw`\b(?:each|every)\s+(?:and\s+every\s+)?(other\s+)?(${NUM}\s+)?${KINDS}(days?|weeks?|months?|quarters?|years?|anniversary)\b`);
  // "for each day of delay" is a penalty, not a schedule.
  const before = ea ? s.slice(0, ea.index) : '', after = ea ? s.slice(ea.index + ea[0].length) : '';
  // "Each year of employment" counts something, "99.5% of each month" measures something; neither is a schedule.
  const counted = !/anniv/i.test(ea?.[3] ?? '') && /^\s+of\s+(?!(?:the|this)\s+(?:term|agreement|lease|contract)\b)/i.test(after) || /(?:%|per\s?cent)\)?\s+of\s+$/i.test(before);
  if (ea && !times && !counted && !(/\bfor\s+$/i.test(before) && /^\s*(?:of|that|in which|or part)\b/i.test(after)) && !/^\s*or part\b/i.test(after)) {
    const u = /anniv/i.test(ea[3]) ? 'year' : ea[3]; const n = ea[1] ? 2 : toNum(ea[2]); if (n) out.push({ label: label(n, u), at: ea.index, len: ea[0].length, adj: false }); }
  for (const [re, l] of ADV) { const m = hit(String.raw`\b(?:on\s+an?\s+)?(?:${re.source})\b(?:\s+basis\b)?`); if (!m) continue;
    const rest = s.slice(m.index + m[0].length), basis = /basis$/i.test(m[0]), adj = !basis && /^\s+[a-z]/i.test(rest) && !/^\s+(?:and|or|by|to|on|at|in|with|during|throughout|for|from|the|a|an|its|their|any|all|each|starting|beginning|commencing|unless|until|as|that|within|after|before)\b/i.test(rest);
    if (!basis && AMOUNTISH.test(rest) && !/\bpay\b/i.test(s)) continue; if (adj && !adjectives) continue;
    out.push({ label: l, at: m.index, len: m[0].length, adj }); }
  return out.sort((a, b) => a.at - b.at)[0] ?? null;
}

export interface Duty { who: string; stated: boolean; title: string; label: string; pay: boolean }
const MODAL = /\b(shall|must|will|agrees?\s+to|undertakes?\s+to|covenants?\s+to|(?:is|are)\s+(?:required|obligated|obliged)\s+to|has\s+to|(?:is|are)\s+responsible\s+for)(?::?\s*\([a-z0-9]{1,3}\)\s*|[:,]?\s+)/i;
const cap = (x: string) => x ? x[0].toUpperCase() + x.slice(1) : x;
const short = (x: string) => { if (x.length <= 120) return x; const c = x.slice(0, 117); return c.slice(0, Math.max(60, c.lastIndexOf(' '))).replace(/[,;\s]+$/, '') + '…'; };
/** A repeating duty in this sentence, or null. `list` is who a list belongs to ("The Tenant shall: (a) …"). */
export function dutyIn(raw: string, list = ''): Duty | null {
  const s0 = raw.replace(/^\s*(?:(?:Section|Clause)\s+)?\d+(?:\.\d+)*\.?\s+(?=[A-Z(])/, ''); // "4.4 The Client shall …"
  const item = s0.match(/^\s*\(?(?:[a-z]{1,3}|\d{1,2})\)\s+/i), s = s0.replace(/[.;,]?\s*(?:and|or)?\s*$/i, ''), ev = everyIn(s); if (!ev) return null;
  // A limit ("up to 10 hours each month") or a right ("may inspect once a year") isn't something anyone has to do.
  if (/\b(?:up to|no more than|not more than|not exceed|exceeding|maximum of|not be more)\b/i.test(s)) return null;
  const m = MODAL.exec(s);
  if (!m) { if (!item || !list || /\bmay\b/i.test(s)) return null; return finish(list, true, 'must', s.slice(item[0].length)); }
  if (/^not\b/i.test(s.slice(m.index + m[0].length)) || /\bmay\b/i.test(s.slice(0, m.index))) return null;
  let pre = s.slice(0, m.index); let act = s.slice(m.index + m[0].length);
  // "shall, no later than April 30 …, furnish X" reads better as "furnish X, no later than April 30 …".
  if (/,\s*$/.test(m[0]) && act.includes(',')) { const c = act.indexOf(','); act = act.slice(c + 1).trim() + ', ' + act.slice(0, c); }
  // "Overtime worked in each week shall be…": the words describe the subject, not when to act.
  if (ev.at < m.index && !/,/.test(pre.slice(ev.at + ev.len)) && /\w/.test(pre.slice(0, ev.at)) && !/,/.test(pre.slice(0, ev.at))) return null;
  if (ev.at < m.index) pre = pre.slice(0, ev.at) + pre.slice(ev.at + ev.len);
  const parts = pre.split(',').map(x => x.trim()).filter(Boolean), aside = /,\s*$/.test(pre) && parts.length > 1;
  let who = (aside ? parts[0] : parts[parts.length - 1] ?? '').replace(/^\s*\(?(?:[a-z]|\d{1,2})\)\s+/i, '').replace(/^(?:and|then|that)\s+/i, '').trim();
  const named = who.match(/((?:The\s+|the\s+)?[A-Z][\w&’'-]*(?:\s+[A-Z][\w&’'-]*){0,2}|(?:[Ee]ach|[Ee]ither|[Bb]oth|[Nn]either)\s+(?:party|parties|of the parties))$/);
  if (who.length > 48 || !who) who = named?.[1] ?? ''; else if (named && /^(?:on|by|in|at|before|after|during|if|when|upon|while)\b/i.test(who)) who = named[1];
  // The agreement itself renewing or continuing isn't a duty; nor is something someone gets or is counted.
  if (/\b(?:agreement|term|lease|contract)$/i.test(who) && /^(?:automatically\s+)?(?:be\s+)?(?:renew|extend|continue|remain)/i.test(act)) return null;
  if (/^(?:automatically\s+)?(?:receive|be\s+(?:entitled|deemed|paid|calculated|considered|based|payable|compounded)|accrue|mean|include|constitute|bear)\b/i.test(act)) return null;
  const responsible = /responsible/i.test(m[1]), party = !/^(?:be|remain|occur|take place|increase|decrease|rise)\b/i.test(act) && !!who && (/^(?:the\s+)?[A-Z]/i.test(who));
  return finish(who || 'A party', party && !!who, responsible ? 'is responsible for' : party ? 'must' : 'will', act);

  function finish(w: string, stated: boolean, verb: string, a: string): Duty {
    const name = cap(w.replace(/^the\s+(?=[A-Z])/i, '')), text = a.replace(/\b[a-z]+(?:-[a-z]+)?\s+\((\d+)\)/gi, (x, n) => (x.split(/[\s-]/)[0].toLowerCase() in N ? n : x)).replace(/\s+/g, ' ').trim().replace(/[.;,]$/, '');
    const before = !!m && ev!.at < m.index;
    return { who: name, stated, label: ev!.label, pay: /^pay\b/i.test(a) || /\b(?:rent|fees?|prices?|rates?|charges?)$/i.test(w), title: short(`${name} ${verb} ${text}${before ? ', ' + ev!.label.toLowerCase() : ''}`) + (text.length > 118 ? '' : '.') };
  }
}

const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, tenth: 10, fifteenth: 15, twentieth: 20 };
export const RECUR: Record<string, Recur> = { 'Every month': 'monthly', 'Every quarter': 'quarterly', 'Every 6 months': 'semiannual', 'Twice a year': 'semiannual', 'Every year': 'yearly' };
/** "January 1, April 1, July 1 and October 1": two or four month-and-day dates, evenly spread over the year. */
export function dayList(s: string): { label: string; month: number; day: number } | null {
  const l = [...s.matchAll(new RegExp(MD_RE.source, 'gi'))].map(m => ({ m: monthIndex(m[1]), d: +m[2] })).sort((a, b) => a.m - b.m); if (l.length !== 2 && l.length !== 4) return null;
  const step = 12 / l.length; return l.every((x, i) => x.d === l[0].d && x.d <= 28 && x.m === l[0].m + i * step) ? { label: l.length === 4 ? 'Every quarter' : 'Twice a year', month: l[0].m, day: l[0].d } : null;
}
/** The next date it falls due, only when the clause states one (or it runs on the anniversary of a stated start). */
export function dutyDate(s: string, l: string, now: Date, start: Date | null): { iso: string; next: Date; recur: Recur; how: string } | null {
  const r = RECUR[l]; if (!r) return null; const at = (d: Date, how: string) => { const next = nextOccurrence(iso(d), r, now); return { iso: iso(next), next, recur: r, how }; };
  // "The last day of each month" keeps a 31st as its anchor, so it lands on the 30th or 28th in shorter months.
  const last = l === 'Every month' ? /\blast\s+(?:calendar\s+)?day\s+of\s+(?:each|every|the)\s+(?:calendar\s+)?month\b/i.test(s) : l === 'Every quarter' && /\blast\s+day\s+of\s+(?:each|every)\s+calendar\s+quarter\b/i.test(s);
  if (last) { const a = iso(D(2000, l === 'Every month' ? 0 : 2, 31)); return { iso: a, next: nextOccurrence(a, r, now), recur: r, how: `The last day of each ${l === 'Every month' ? 'month' : 'calendar quarter'}` }; }
  const from = /\b(?:starting|beginning|commencing)\b/i.test(s) ? parseDate(s) : null; if (from && from.getDate() <= 28) return at(from, `Starts ${fmt(from)}, then ${l.toLowerCase()}`);
  const dl = dayList(s); if (dl && dl.label === l) return at(D(2000, dl.month, dl.day), `The dates named in the clause`);
  if (l === 'Every month') {
    const m = s.match(/\b(?:(\d{1,2})(?:st|nd|rd|th)|(first|second|third|fourth|fifth|sixth|seventh|tenth|fifteenth|twentieth))\)?(?:\s+\((\d{1,2})(?:st|nd|rd|th)?\))?\s+(?:(?:calendar\s+)?day\s+)?of\s+(?:each|every|the)\b/i), day = m ? +(m[1] ?? m[3] ?? ORD[m[2].toLowerCase()]) : 0;
    if (day >= 1 && day <= 28) return at(D(2000, 0, day), day === 1 ? 'The 1st of each month' : `Day ${day} of each month`);
  }
  // "Each quarter" alone could be the calendar's or the contract's, so only a calendar quarter gets a date.
  if (l === 'Every quarter' && /\b(?:first|1st)\s+day\s+of\s+(?:each|every)\s+calendar\s+quarter\b/i.test(s)) return at(D(2000, 0, 1), 'The 1st day of each calendar quarter');
  if (l === 'Every year') {
    const md = s.match(MD_RE); if (md) return at(D(2000, monthIndex(md[1]), +md[2]), `${cap(md[1].toLowerCase())} ${+md[2]} each year`);
    if (/\banniversary\b/i.test(s) && start) return at(D(start.getFullYear() + 1, start.getMonth(), start.getDate()), `The anniversary of ${fmt(start)}`);
  }
  return null;
}

/** 'Every month' → 'monthly', and so on; anything else keeps its label. */
export const freqKey = (l?: string) => !l ? 'once' : l === 'Every month' ? 'monthly' : l === 'Every quarter' ? 'quarterly' : l === 'Every year' ? 'yearly' : l;
/** How many times a year a label happens, for yearly totals. */
export function timesAYear(l?: string): number { if (!l) return 0; if (l === 'Twice a year') return 2; const t = l.match(/^(\d+) times a (\w+)/), m = l.match(/^Every (?:(\d+) )?(day|week|month|quarter|year)/), Y: Record<string, number> = { day: 365, week: 52, month: 12, quarter: 4, year: 1 }; return t ? +t[1] * Y[t[2]] : m ? Y[m[2]] / +(m[1] ?? 1) : 0; }
const DELAY = /^\s+(?:of\s+(?:delay|late|default|non-?payment)|(?:it|the\s+\w+)\s+is\s+(?:late|overdue))/i;
/** "$150 per hour", "$500 for each month of delay": a rate, with no schedule of its own. */
export function rateOf(after: string): string | undefined {
  const m = after.match(/^\)?(?:\s+(?:CAD|USD|dollars))?\s*(?:\b(?:per|an?)\s+|\/\s?)(hour|day|unit|user|seat|person|kilomet(?:re|er)|mile|square (?:foot|metre))\b/i), d = after.match(/^\)?\s+(?:for\s+)?(?:per|each|every)\s+(day|week|month)\s+of\s+(delay|default|non-?payment)/i);
  return d ? `${d[1]} of ${d[2]}`.toLowerCase() : m?.[1].toLowerCase();
}
export interface Pay { /** What the amount covers. */ base?: string; /** How it's split up, when that differs. */ paid?: string }
/**
 * What an amount covers and how it's paid. "An annual fee of $12,000 payable in monthly instalments" is $12,000 a
 * year split monthly, not $12,000 a month; "quarterly instalments of $3,000" is $3,000 a quarter.
 */
export function amountEvery(s: string, at: number, len: number): Pay {
  const C: { l: string; a: number; z: number; way: 0 | 1 | 2 }[] = [], end = at + len, days = dayList(s);
  const put = (l: string, a: number, n: number) => { const z = a + n; if (C.some(c => a < c.z && c.a < z)) return;
    const pre = s.slice(Math.max(0, a - 40), a), post = s.slice(z);
    if (DELAY.test(post)) return; // "for each month of delay" is a penalty, not a schedule
    // "quarterly instalments of $3,000" names this very amount; "$12,000 … in monthly instalments" splits it.
    const split = /^\s+(?:equal\s+)?(?:instal|payments?\b)/i.test(post) && !(z <= at && /^\s+(?:equal\s+)?\w+\s+(?:each\s+)?(?:of|in the amount of)\b/i.test(post));
    C.push({ l, a, z, way: split ? 2 : /\b(?:payable|paid|billed|invoiced|collected|day of)\s+(?:in\s+)?$/i.test(pre) ? 1 : 0 }); };
  for (const m of s.matchAll(new RegExp(String.raw`\b(once|twice)\s+(?:a|per|each|every)\s+${KINDS}(week|month|quarter|year)\b`, 'gi'))) put(/twice/i.test(m[1]) ? `Twice a ${m[2].toLowerCase()}` : label(1, m[2]), m.index, m[0].length);
  for (const m of s.matchAll(new RegExp(String.raw`(?:\b(per|an?|each|every)\s+|\/\s?)(other\s+)?(${NUM}\s+)?${KINDS}(weeks?|months?|quarters?|years?|annum)\b`, 'gi'))) {
    if (/^an?$/i.test(m[1] ?? '') && s.slice(end, m.index).trim()) continue; // "a year" counts only right after the amount
    if (days && /year/i.test(m[4])) continue;
    put(label(m[2] ? 2 : toNum(m[3]), /annum/i.test(m[4]) ? 'year' : m[4]), m.index, m[0].length); }
  for (const [re, l] of ADV) if (l !== 'Every day') for (const m of s.matchAll(new RegExp(String.raw`\b(?:${re.source})\b`, 'gi'))) put(l, m.index, m[0].length);
  const far = (c: { a: number; z: number }) => c.a >= end ? c.a - end : at - c.z, by = (l: typeof C) => l.sort((x, y) => far(x) - far(y))[0];
  const base = (by(C.filter(c => c.way === 0)) ?? (days ? undefined : by(C.filter(c => c.way === 1))))?.l ?? (days?.label);
  const paid = days && days.label !== base ? days.label : C.filter(c => c.way > 0 && c.l !== base).sort((x, y) => y.way - x.way)[0]?.l;
  return { base, paid };
}
/** The same question answered word by word, for the second reading. */
export function amountByWords(q: string): Pay {
  const t = q.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/\$\s+/g, '$').split(/[^a-z0-9$.%]+/).map(x => x.replace(/\.+$/, '')).filter(Boolean), at = t.findIndex(x => /^\$\d/.test(x)); if (at < 0) return {};
  if (t.slice(at + 1, at + 4).some(x => ['hour', 'day', 'unit', 'user', 'seat', 'person', 'mile', 'kilometre', 'kilometer'].includes(x))) return {};
  const units = ['week', 'month', 'quarter', 'year', 'annum'], A: Record<string, string> = { annual: 'year', annually: 'year', yearly: 'year', quarterly: 'quarter', monthly: 'month', weekly: 'week', semiannual: 'half', semiannually: 'half', biannual: 'half', biannually: 'half', biweekly: 'fort', fortnightly: 'fort' };
  const months = t.map((x, i) => monthIndex(x) >= 0 && /^\d{1,2}(?:st|nd|rd|th)?$/.test(t[i + 1] ?? '') && !/^\d{4}$/.test(t[i + 2] ?? '') ? monthIndex(x) : -1).filter(x => x >= 0), listed = months.length === 4 ? 'Every quarter' : months.length === 2 ? 'Twice a year' : '';
  const out: { l: string; i: number; way: number }[] = [];
  t.forEach((w, i) => {
    let l = ''; const pre = ['semi', 'bi', 'half'].includes(t[i - 1]);
    if (A[w]) l = A[w] === 'half' || (A[w] === 'year' && pre) ? 'Twice a year' : A[w] === 'fort' || (A[w] === 'week' && pre) ? 'Every 2 weeks' : A[w] === 'month' && pre ? 'Every 2 months' : `Every ${A[w]}`;
    else { const u = w === 'annum' ? 'year' : w.replace(/s$/, ''); if (!units.includes(w === 'annum' ? w : u) || (listed && u === 'year')) return; let n = 1, on = i - 1 === at, tw = false;
      for (let j = i - 1; j >= Math.max(0, i - 6) && !on; j--) { const x = t[j]; if (units.includes(x.replace(/s$/, ''))) break; if (/^\d+$/.test(x)) n = +x; else if (n === 1 && x in N) n = N[x]; else if (x === 'other') n = 2; if (['per', 'each', 'every'].includes(x) || (['a', 'an'].includes(x) && j - 1 === at) || x === 'twice') { on = true; tw = x === 'twice' || t[j - 1] === 'twice'; } }
      if (!on || (t[i + 1] === 'of' && ['delay', 'default', 'late', 'nonpayment', 'non'].includes(t[i + 2]))) return; l = tw ? `Twice a ${u}` : label(n, u); }
    const next = t.slice(i + 1, i + 3).findIndex(x => /^(?:instal|payments?$)/.test(x)), split = next >= 0 && !(at > i && t.slice(i + 1, at).includes('of'));
    out.push({ l, i, way: split ? 2 : t.slice(Math.max(0, i - 3), i).some(x => ['payable', 'paid', 'billed', 'invoiced', 'collected', 'day'].includes(x)) ? 1 : 0 });
  });
  const near = (o: typeof out) => o.sort((a, b) => Math.abs(a.i - at) - Math.abs(b.i - at))[0], base = (near(out.filter(o => o.way === 0)) ?? (listed ? undefined : near(out.filter(o => o.way === 1))))?.l ?? (listed || undefined);
  return { base, paid: listed && listed !== base ? listed : out.filter(o => o.way > 0 && o.l !== base).sort((a, b) => b.way - a.way)[0]?.l };
}

/** The second reading: walks the words instead of matching phrases, and returns every frequency it finds. */
export function everyByWords(q: string): string[] {
  const t = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), out = new Set<string>(), units = ['day', 'week', 'month', 'quarter', 'year'], A: Record<string, string> = { annually: 'year', yearly: 'year', annual: 'year', biannual: 'half', biannually: 'half', semiannual: 'half', semiannually: 'half', quarterly: 'quarter', monthly: 'month', weekly: 'week', biweekly: '2week', fortnightly: '2week', daily: 'day', anniversary: 'year' };
  t.forEach((w, i) => {
    if (w === 'times') { const u = t.slice(i + 1, i + 5).find(x => units.includes(x)), n = [t[i - 1], t[i - 2]].map(x => /^\d+$/.test(x) ? +x : N[x]).find(Boolean); if (u && n) out.add(`${n} times a ${u}`); return; }
    if (units.includes(w) && t.slice(Math.max(0, i - 4), i).includes('times')) return;
    const half = ['semi', 'bi', 'half'].includes(t[i - 1]), a = A[w];
    if (a) { if (AMOUNTISH.test(' ' + t.slice(i + 1, i + 3).join(' ')) && !t.includes('pay')) return; out.add(a === 'half' || (a === 'year' && half) ? 'Twice a year' : a === '2week' || (a === 'week' && half) ? 'Every 2 weeks' : half && a === 'month' ? 'Every 2 months' : `Every ${a}`); return; }
    const u = w.replace(/s$/, ''); if (!units.includes(u)) return; let n = 1, on = false, twice = false;
    for (let j = i - 1; j >= Math.max(0, i - 6); j--) { const x = t[j]; if (units.includes(x.replace(/s$/, ''))) break; if (/^\d+$/.test(x)) n = +x; else if (n === 1 && x in N) n = N[x]; else if (x === 'other') n = 2; if (x === 'twice') { twice = on = true; break; } if (['each', 'every', 'once'].includes(x)) { on = true; if (t[j - 1] === 'twice') twice = true; break; } }
    if (on) out.add(twice ? `Twice a ${u}` : label(n, u));
  });
  return [...out];
}
