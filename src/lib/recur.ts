// Repeating duties: "renew its insurance every year", "deliver quarterly reports", "service the unit every six (6) months".
// Reads how often from the wording, and a date only when the clause states one. Nothing is guessed: when the start
// isn't stated the duty has a frequency and no date.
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
/** The next date it falls due, only when the clause states one (or it runs on the anniversary of a stated start). */
export function dutyDate(s: string, l: string, now: Date, start: Date | null): { iso: string; recur: 'monthly' | 'yearly'; how: string } | null {
  if (l === 'Every month') {
    const m = s.match(/\b(?:(\d{1,2})(?:st|nd|rd|th)|(first|second|third|fourth|fifth|sixth|seventh|tenth|fifteenth|twentieth))\)?(?:\s+\((\d{1,2})(?:st|nd|rd|th)?\))?\s+(?:(?:calendar\s+)?day\s+)?of\s+(?:each|every|the)\b/i), day = m ? +(m[1] ?? m[3] ?? ORD[m[2].toLowerCase()]) : 0;
    if (day >= 1 && day <= 28) return { iso: iso(nextOccurrence(iso(D(2000, 0, day)), 'monthly', now)), recur: 'monthly', how: `Day ${day} of each month` };
  }
  if (l === 'Every year') {
    const md = s.match(MD_RE); if (md) return { iso: iso(nextOccurrence(iso(D(2000, monthIndex(md[1]), +md[2])), 'yearly', now)), recur: 'yearly', how: `${cap(md[1].toLowerCase())} ${+md[2]} each year` };
    if (/\banniversary\b/i.test(s) && start) { const first = D(start.getFullYear() + 1, start.getMonth(), start.getDate()); return { iso: iso(nextOccurrence(iso(first), 'yearly', now)), recur: 'yearly', how: `The anniversary of ${fmt(start)}` }; }
  }
  const from = /\b(?:starting|beginning|commencing)\b/i.test(s) ? parseDate(s) : null;
  if (from && (l === 'Every month' || l === 'Every year') && from.getDate() <= 28) { const r = l === 'Every month' ? 'monthly' as const : 'yearly' as const; return { iso: iso(nextOccurrence(iso(from), r, now)), recur: r, how: `Starts ${fmt(from)}, then ${l.toLowerCase()}` }; }
  return null;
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
