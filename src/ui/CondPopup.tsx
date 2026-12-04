// Conditional breakdown: trigger, condition and action, each an exact phrase from the clause or empty.
// To correct a part, pick it, then select the right words in the clause. Nothing is typed in or invented.
import { useState } from 'react';
import { Modal } from './kit';
type Parts = { trigger: string; condition: string; action: string };
const NAMES: [keyof Parts, string, string][] = [['trigger', 'Trigger', 'The event that starts it'], ['condition', 'Condition', 'What must be true'], ['action', 'Action', 'What has to happen']];
export function CondPopup({ clause, init, onSave, onCancel }: { clause: string; init: Parts; onSave: (p: Parts) => void; onCancel: () => void }) {
  const [p, setP] = useState(init), [on, setOn] = useState<keyof Parts | null>(null);
  const take = () => { const g = getSelection(), t = (g?.toString() || '').replace(/\s+/g, ' ').trim(); if (!on || !t || !clause.replace(/\s+/g, ' ').includes(t)) return; setP({ ...p, [on]: t }); g?.removeAllRanges(); setOn(null); };
  const shown = on ? p[on] : '', i = shown ? clause.indexOf(shown) : -1;
  return <Modal label="Trigger, condition and action" onClose={onCancel} style={{ maxWidth: 640 }}>
    <h2 className="ph" style={{ margin: 0, fontSize: 22 }}>Trigger, condition and action</h2>
    <span className="faint" style={{ fontSize: 14 }}>Each part is the contract’s own words. If a part isn’t in the text, it stays empty.</span>
    <div className="cparts">{NAMES.map(([k, t, d]) => <div key={k} className={on === k ? 'cpart on' : 'cpart'}>
      <div><b>{t}</b><span className="faint" style={{ fontSize: 14 }}> · {d}</span></div>
      <span className={p[k] ? '' : 'faint'}>{p[k] ? `“${p[k]}”` : 'Not stated in this clause'}</span>
      <div className="acts"><button className="b" aria-pressed={on === k} onClick={() => setOn(on === k ? null : k)}>{on === k ? 'Now select it in the clause' : 'Correct this'}</button>{p[k] && <button className="b q" onClick={() => setP({ ...p, [k]: '' })}>Clear</button>}</div>
    </div>)}</div>
    <blockquote className="qt" onMouseUp={take} onKeyUp={e => e.shiftKey && take()} tabIndex={0} aria-label="The clause. Select words to set the chosen part." style={{ userSelect: 'text', cursor: on ? 'text' : 'auto' }}>
      {i >= 0 ? <>{clause.slice(0, i)}<mark>{shown}</mark>{clause.slice(i + shown.length)}</> : clause}
    </blockquote>
    <div className="acts"><button className="b pri" onClick={() => onSave(p)}>Save</button><button className="b q" onClick={onCancel}>Cancel</button></div>
  </Modal>;
}
