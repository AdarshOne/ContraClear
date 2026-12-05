// The clause with the item's words highlighted. The highlight's two ends are handles: drag them (or focus one
// and use the arrow keys) to fix a quote that starts or ends in the wrong place. Ends snap to whole words.
import { useRef, useState } from 'react';
type Caret = { offsetNode: Node; offset: number };
const caretAt = (x: number, y: number): Caret | null => {
  const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => Caret | null };
  if (d.caretPositionFromPoint) return d.caretPositionFromPoint(x, y);
  const r = document.caretRangeFromPoint?.(x, y); return r ? { offsetNode: r.startContainer, offset: r.startOffset } : null;
};
/** Move an offset to the nearest word edge: a start goes to the start of its word, an end to the end of its word. */
const snap = (t: string, i: number, end: boolean) => { if (end) { while (i < t.length && /\S/.test(t[i]) && i > 0 && /\S/.test(t[i - 1])) i++; while (i > 0 && /[\s,;:]/.test(t[i - 1])) i--; } else { while (i > 0 && /\S/.test(t[i - 1])) i--; while (i < t.length && /\s/.test(t[i])) i++; } return i; };
const nextWord = (t: string, i: number, dir: 1 | -1, end: boolean) => { let j = i + dir; while (j > 0 && j < t.length && !(end ? /\S/.test(t[j - 1]) && /\s/.test(t[j]) : /\s/.test(t[j - 1]) && /\S/.test(t[j]))) j += dir; return Math.max(0, Math.min(t.length, j)); };

export function QuoteMarks({ text, a, b, onChange, onBeyond }: { text: string; a: number; b: number; onChange: (a: number, b: number) => void; /** Called when an end is pushed past the text shown. */ onBeyond?: () => void }) {
  const box = useRef<HTMLSpanElement>(null), [drag, setDrag] = useState<'' | 'a' | 'b'>('');
  // Character offset in `text` under the pointer, counting only the clause's own text nodes.
  const offsetAt = (x: number, y: number) => { const c = caretAt(x, y), root = box.current; if (!c || !root || !root.contains(c.offsetNode)) return null; let n = 0; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) { if (t === c.offsetNode) return n + c.offset; n += (t as Text).data.length; } return null; };
  const move = (e: React.PointerEvent) => { if (!drag) return; if (onBeyond && document.elementsFromPoint(e.clientX, e.clientY).some(x => x.classList.contains('gbar'))) { setDrag(''); return onBeyond(); } const o = offsetAt(e.clientX, e.clientY); if (o === null) return; if (drag === 'a') onChange(Math.min(snap(text, o, false), b - 1), b); else onChange(a, Math.max(snap(text, o, true), a + 1)); };
  const key = (which: 'a' | 'b') => (e: React.KeyboardEvent) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); const d = e.key === 'ArrowRight' ? 1 : -1; if (onBeyond && ((which === 'a' && d < 0 && a === 0) || (which === 'b' && d > 0 && b === text.length))) return onBeyond(); if (which === 'a') onChange(Math.min(nextWord(text, a, d, false), b - 1), b); else onChange(a, Math.max(nextWord(text, b, d, true), a + 1)); };
  const handle = (which: 'a' | 'b') => <span className={'qh qh-' + which + (drag === which ? ' on' : '')} role="slider" tabIndex={0} aria-label={which === 'a' ? 'Start of the quote. Drag, or use the left and right arrow keys.' : 'End of the quote. Drag, or use the left and right arrow keys.'} aria-valuemin={0} aria-valuemax={text.length} aria-valuenow={which === 'a' ? a : b}
    onPointerDown={e => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag(which); }} onPointerMove={move} onPointerUp={() => setDrag('')} onPointerCancel={() => setDrag('')} onKeyDown={key(which)} />;
  return <span ref={box} className={drag ? 'qm dragging' : 'qm'}>{text.slice(0, a)}<mark>{handle('a')}{text.slice(a, b)}{handle('b')}</mark>{text.slice(b)}</span>;
}
