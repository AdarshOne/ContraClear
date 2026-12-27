// Editing a clause, inside the document viewer: the fields on the side, the quote adjusted in the document itself.
import { useState, type RefObject } from 'react';
import { X } from 'lucide-react';
import type { Edits, Item } from '../lib/types';
import { TYPES, TYPEDEF } from '../lib/clauses';
export interface Form { title: string; type: string; term: string; iso: string; who: string }
export function EditPanel({ it, init, quote, onSave, onCancel, dirty }: { dirty: RefObject<boolean>; it: Item; init: Form; clause: string; quote: string; onSave: (e: Edits) => void; onCancel: () => void }) {
  const [f, setF0] = useState(init), setF = (p: Partial<Form>) => setF0(o => ({ ...o, ...p }));
  const save = () => onSave({ title: f.title.trim() || undefined, type: f.type, value: f.term, iso: f.iso || undefined, who: f.who, quote: quote !== it.quote ? quote : undefined });
  dirty.current = quote !== it.quote || (Object.keys(init) as (keyof Form)[]).some(k => f[k] !== init[k]);
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  return <aside className="dv-side" aria-label="Edit this clause">
    <div className="sech"><h2>Edit</h2><button className="ib" onClick={onCancel} aria-label="Cancel editing"><X size={20} aria-hidden /></button></div>
    <span className="faint" style={{ fontSize: 14 }}>Drag the handles at either end of the highlight to change the quote. Arrow keys move a focused handle a word at a time.</span>
    <blockquote className="qt">“{quote}”</blockquote>
    <div className="rvf">
      <label htmlFor="e-title">Plain-language line</label><input id="e-title" value={f.title} onChange={e => setF({ title: e.target.value })} onKeyDown={enter} />
      <label htmlFor="e-type">Type</label><select id="e-type" value={f.type} onChange={e => setF({ type: e.target.value })} aria-describedby="e-typedef">{TYPES.map(t => <option key={t}>{t}</option>)}</select>
      <span id="e-typedef" className="faint" style={{ fontSize: 13, marginTop: -4 }}>{TYPEDEF[f.type as keyof typeof TYPEDEF]}</span>
      <label htmlFor="e-term">Key term</label><input id="e-term" value={f.term} onChange={e => setF({ term: e.target.value })} onKeyDown={enter} />
      <label htmlFor="e-date">Date</label><input id="e-date" type="date" value={f.iso} onChange={e => setF({ iso: e.target.value })} onKeyDown={enter} />
      <label htmlFor="e-who">Who</label><input id="e-who" value={f.who} onChange={e => setF({ who: e.target.value })} onKeyDown={enter} />
    </div>
    <div className="acts"><button className="b q" onClick={onCancel}>Cancel</button><button className="b pri" onClick={save}>Save</button></div>
  </aside>;
}
