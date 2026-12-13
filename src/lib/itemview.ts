// How an item is shown in the review screen: title, "Article + Ref #", type, date kind, the full clause,
// and a trigger / condition / action breakdown. Pure functions; nothing here invents text.
import type { Contract, DateKind, Edits, Item } from './types';
export const paraText = (pa: Contract['pages'][number]['paras'][number]) => (pa.lead + ' ' + pa.segs.map(s => s.x).join('')).trim();
const title = (s: string) => s.toLowerCase().replace(/\b\p{L}/gu, ch => ch.toUpperCase());
/** The item's section number: from its ref, else the number its clause starts with ("13.1 During the Term…"). */
export const sectionOf = (it: Item, c?: Contract) => (it.ref.match(/§\s?(\d+(?:\.\d+)*)/) || [])[1] || (c && (clauseOf(c, it).text.match(/^(\d+(?:\.\d+)+)\b/) || [])[1]) || undefined;
/** "Article 13 Insurance", from the contract's own headings when they exist, else "Article 13". */
export function articleOf(c: Contract, sec?: string): string {
  const major = sec?.split('.')[0]; if (!major) return '';
  const lines = c.pages.flatMap(p => [p.h, ...p.paras.map(paraText)]);
  for (const l of lines) {
    const m = l.match(new RegExp(`^(?:ARTICLE|Article|SECTION|Section)\\s+${major}\\b[.:]?\\s*([^.]{0,60})$`)) || l.match(new RegExp(`^${major}\\.?\\s+([A-Z][A-Z &,'-]{2,50})$`));
    if (m) return `Article ${major}${m[1]?.trim() ? ' ' + title(m[1].trim()) : ''}`;
  }
  return `Article ${major}`;
}
/** "Article 13 Insurance · §13.1 · p. 8" */
export function refOf(c: Contract, it: Item): string { const sec = sectionOf(it, c); return [articleOf(c, sec), sec ? `§${sec}` : '', `${c.lines ? 'line' : 'p.'} ${it.page}`].filter(Boolean).join(' · '); }
const TYPES: Record<string, string> = { payment: 'Payment', late: 'Late fee', tax: 'Tax', term: 'Term', renewal: 'Renewal', cancel: 'Termination', deadline: 'Deadline', notice: 'Notice', insurance: 'Insurance' };
export const TYPE_OPTIONS = ['Payment', 'Late fee', 'Tax', 'Term', 'Renewal', 'Termination', 'Deadline', 'Notice', 'Insurance', 'Condition', 'Date', 'Other'];
export function typeOf(it: Item): string {
  if (it.fact?.cls && TYPES[it.fact.cls]) return TYPES[it.fact.cls];
  if (/^If\b/.test(it.sentence)) return 'Condition';
  return it.kind === 'money' ? 'Payment' : it.kind === 'date' ? 'Date' : 'Other';
}
export function dateKindOf(it: Item, type = typeOf(it)): DateKind {
  if (type === 'Renewal' || /\brenew/i.test(it.sentence)) return 'Renewal';
  if (type === 'Condition' || type === 'Deadline' || /^If\b/.test(it.sentence) || /\b(after|upon|following|when|trigger)\b/i.test(it.due)) return 'Conditional';
  return 'Due';
}
/** The whole clause (paragraph) the item comes from, with where its quote sits inside it. */
export function clauseOf(c: Contract, it: Item): { text: string; at: number } {
  for (const p of [c.pages.find(x => x.n === it.page), ...c.pages]) for (const pa of p?.paras ?? []) if (pa.segs.some(s => s.q === it.id)) { const t = paraText(pa); return { text: t, at: t.indexOf(it.quote) }; }
  return { text: it.quote, at: 0 };
}
/** The quote as the user last set it, else as read. */
export const quoteOf = (c: Contract, it: Item) => c.edits?.[it.id]?.quote || it.quote;
/** Trigger, condition and action as exact phrases from the clause. A part that isn't stated stays empty. */
export function splitCondition(text: string): { trigger: string; condition: string; action: string } {
  const grab = (re: RegExp) => (text.match(re)?.[0] ?? '').trim().replace(/[,;.]$/, '');
  return {
    condition: grab(/\b(?:if|unless|provided that|in the event (?:that|of)|where|should)\b[^,;.]*/i),
    trigger: grab(/\b(?:upon|after|following|on receipt of|once|when)\b[^,;.]*/i),
    action: grab(/\b(?:shall|must|will|may)\b[^,;.]*/i),
  };
}
/** The review panel's starting values: the item as read, plus anything the user already changed. */
export function defaultsOf(c: Contract, it: Item): Required<Omit<Edits, 'trigger' | 'condition' | 'action' | 'quote' | 'title' | 'iso'>> & Pick<Edits, 'trigger' | 'condition' | 'action' | 'quote' | 'title' | 'iso'> {
  const type = typeOf(it), e = c.edits?.[it.id] ?? {};
  const dateKind = e.dateKind ?? dateKindOf(it, type);
  return { type, dateKind, date: it.due, value: c.conf[it.id]?.v ?? it.value, who: it.who, ...(dateKind === 'Conditional' ? splitCondition(it.quote) : {}), ...e };
}
const flat = (s: string) => s.replace(/[\s­]+/g, ' ').replace(/[‐-―-]\s?/g, '-').trim().toLowerCase();
/** An item the user added by selecting wording in the viewer. Its quote is the selection, marked in the clause when found. */
export function addPicked(c: Contract, kind: Item['kind'], text: string, page: number): { contract: Contract; id: number } {
  const id = Math.max(0, ...c.items.map(i => i.id), ...c.tracked.map(t => t.id)) + 1, qid = 'u' + id, want = flat(text);
  const pages = c.pages.map(p => ({ ...p, paras: p.paras.map(pa => ({ ...pa, segs: pa.segs.map(s => ({ ...s })) })) }));
  let at = page, sec = '';
  outer: for (const p of [pages.find(x => x.n === page), ...pages]) for (const pa of p?.paras ?? []) {
    if (!flat(paraText(pa)).includes(want)) continue; at = p!.n; sec = (pa.lead.match(/\d+(?:\.\d+)*/) || [])[0] || '';
    for (let i = 0; i < pa.segs.length; i++) { const sg = pa.segs[i]; if (sg.q) continue; const k = flat(sg.x).indexOf(want); if (k < 0) continue;
      const raw = sg.x.toLowerCase().indexOf(text.trim().toLowerCase().slice(0, 20)); if (raw < 0) continue; const end = Math.min(sg.x.length, raw + text.trim().length);
      pa.segs.splice(i, 1, ...[{ x: sg.x.slice(0, raw), q: 0, qid: '' }, { x: sg.x.slice(raw, end), q: id, qid }, { x: sg.x.slice(end), q: 0, qid: '' }].filter(z => z.x)); break outer; }
    break;
  }
  const short = text.split(/\s+/).slice(0, 8).join(' ') + (text.split(/\s+/).length > 8 ? '…' : '');
  const money = text.match(/\$\s?[\d,]+(?:\.\d\d)?/)?.[0] || '', date = text.match(/\b(?:\w+ \d{1,2}, \d{4}|\d+ \(?\d*\)? ?(?:business )?(?:days?|months?|years?))\b/i)?.[0] || '';
  const it: Item = { id, k: 'u', kind, sentence: (kind === 'money' ? 'Amount: ' : kind === 'date' ? 'Date: ' : '') + short, value: kind === 'money' ? money : kind === 'date' ? date : short, who: 'You', due: kind === 'date' ? date : '', rules: 'Added by you', quote: text.trim(), ref: `${sec ? '§' + sec + ' · ' : ''}${c.lines ? 'line' : 'p.'} ${at}`, qid, page: at, cal: 0 };
  return { contract: { ...c, pages, items: [...c.items, it] }, id };
}
