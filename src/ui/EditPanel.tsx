// Editing an item, inside the document viewer: the fields on the side, the quote adjusted in the document itself.
import { useState } from 'react';
import { X } from 'lucide-react';
import type { DateKind, Edits, Item } from '../lib/types';
import { splitCondition, TYPE_OPTIONS, type defaultsOf } from '../lib/itemview';
import { CondPopup } from './CondPopup';
export type Form = ReturnType<typeof defaultsOf>;
export function EditPanel({ it, init, clause, quote, onSave, onCancel }: { it: Item; init: Form; clause: string; quote: string; onSave: (e: Edits) => void; onCancel: () => void }) {
  const [f, setF0] = useState(init), [cond, setCond] = useState(false), setF = (p: Partial<Form>) => setF0(o => ({ ...o, ...p }));
  const save = () => onSave({ type: f.type, dateKind: f.dateKind, date: f.date, value: f.value, who: f.who, trigger: f.trigger, condition: f.condition, action: f.action, quote: quote !== it.quote ? quote : undefined });
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  return <aside className="dv-side" aria-label="Edit this item">
    <div className="sech"><h2>Edit</h2><button className="ib" onClick={onCancel} aria-label="Cancel editing"><X size={20} aria-hidden /></button></div>
    <span className="faint" style={{ fontSize: 14 }}>Drag the handles at either end of the highlight to change the quote. Arrow keys move a focused handle a word at a time.</span>
    <blockquote className="qt">“{quote}”</blockquote>
    <div className="rvf">
      <label htmlFor="e-type">Type</label><select id="e-type" value={f.type} onChange={e => setF({ type: e.target.value })}>{[...new Set([f.type, ...TYPE_OPTIONS])].map(t => <option key={t}>{t}</option>)}</select>
      <label htmlFor="e-date">Date</label><div className="rvdate"><select aria-label="Kind of date" value={f.dateKind} onChange={e => { const dk = e.target.value as DateKind; setF(dk === 'Conditional' && !f.trigger && !f.condition && !f.action ? { dateKind: dk, ...splitCondition(quote) } : { dateKind: dk }); }}><option value="Due">Due</option><option value="Renewal">Renewal</option><option value="Conditional">Conditional</option></select><input id="e-date" value={f.date} onChange={e => setF({ date: e.target.value })} onKeyDown={enter} /></div>
      {f.dateKind === 'Conditional' && <><span>Breakdown</span><div className="rvcond"><dl>{(['trigger', 'condition', 'action'] as const).map(k => <div key={k} style={{ display: 'contents' }}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd className={f[k] ? '' : 'faint'}>{f[k] || 'Not stated'}</dd></div>)}</dl><button className="b" onClick={() => setCond(true)}>Trigger, condition, action</button></div></>}
      <label htmlFor="e-value">{it.kind === 'money' ? 'Amount' : 'What'}</label><input id="e-value" value={f.value} onChange={e => setF({ value: e.target.value })} onKeyDown={enter} />
      <label htmlFor="e-who">Who</label><input id="e-who" value={f.who} onChange={e => setF({ who: e.target.value })} onKeyDown={enter} />
    </div>
    <div className="acts"><button className="b pri" onClick={save}>Save</button><button className="b q" onClick={onCancel}>Cancel</button></div>
    {cond && <CondPopup clause={clause} init={{ trigger: f.trigger ?? '', condition: f.condition ?? '', action: f.action ?? '' }} onCancel={() => setCond(false)} onSave={p => { setF(p); setCond(false); }} />}
  </aside>;
}
