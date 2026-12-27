// Menus that behave like the system's: focus moves in, arrows and first letters move, Esc or Tab closes,
// and focus goes back to where it was. Used for the Export and Sort menus and for right-click menus.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
export function MenuBox({ label, onClose, children, className = '', at }: { label: string; onClose: () => void; children: ReactNode; className?: string; at?: { x: number; y: number } }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState(at), typed = useRef({ s: '', t: 0 });
  const items = () => [...ref.current!.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)')];
  useEffect(() => { const prev = document.activeElement as HTMLElement | null; (ref.current!.querySelector<HTMLElement>('[aria-checked=true]') ?? items()[0])?.focus({ preventScroll: true });
    return () => { const a = document.activeElement; if (!a || a === document.body) prev?.focus?.({ preventScroll: true }); }; }, []);
  // Every menu stays inside the window.
  useLayoutEffect(() => { const r = ref.current!.getBoundingClientRect(); if (!at) { const dx = r.right > innerWidth - 8 ? innerWidth - 8 - r.right : r.left < 8 ? 8 - r.left : 0; if (dx) ref.current!.style.translate = `${Math.round(dx)}px`; return; } setPos({ x: Math.max(8, Math.min(at.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) }); }, [at?.x, at?.y]);
  const key = (e: KeyboardEvent) => {
    const l = items(), i = l.indexOf(document.activeElement as HTMLElement), go = (n: number) => { e.preventDefault(); e.stopPropagation(); l[(n + l.length) % l.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i < 0 ? -1 : i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(-1);
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey) { const now = Date.now(), q = typed.current; q.s = (now - q.t < 700 ? q.s : '') + e.key.toLowerCase(); q.t = now; const j = l.findIndex(x => x.textContent!.trim().toLowerCase().startsWith(q.s)); e.stopPropagation(); if (j >= 0) l[j].focus(); }
  };
  return <><div className="d-scrim" aria-hidden onMouseDown={onClose} onContextMenu={e => { e.preventDefault(); onClose(); }} />
    <div ref={ref} role="menu" aria-label={label} className={'d-pop ' + className + (at ? ' d-ctx' : '')} style={pos ? { left: pos.x, top: pos.y } : undefined} onKeyDown={key}>{children}</div></>;
}
/** A draggable divider between two panes. Arrow keys resize it, double-click restores the default. */
export function Divider({ label, w, set, def, min, max, side }: { label: string; w: number; set: (w: number) => void; def: number; min: number; max: number; side: 'left' | 'right' }) {
  const from = useRef<{ x: number; w: number } | null>(null), [on, setOn] = useState(false), sign = side === 'left' ? 1 : -1, clamp = (n: number) => Math.round(Math.max(min, Math.min(max, n)));
  return <div className={'d-split' + (on ? ' on' : '')} role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={w} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
    onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, w }; setOn(true); }}
    onPointerMove={e => { if (from.current) set(clamp(from.current.w + sign * (e.clientX - from.current.x))); }}
    onPointerUp={() => { from.current = null; setOn(false); }} onPointerCancel={() => { from.current = null; setOn(false); }} onDoubleClick={() => set(def)}
    onKeyDown={e => { const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0; if (d) { e.preventDefault(); e.stopPropagation(); set(clamp(w + sign * d)); } }} />;
}
/** A file name cut in the middle, so its ending and extension stay readable. */
export function FileName({ name }: { name: string }) {
  const n = name.length > 10 ? 8 : 0;
  return <span className="d-mid" title={name}>{n ? <><span aria-hidden>{name.slice(0, -n)}</span><span aria-hidden>{name.slice(-n)}</span><span className="vh">{name}</span></> : name}</span>;
}
