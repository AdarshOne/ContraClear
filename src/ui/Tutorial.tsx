// A short tutorial that starts on the upload screen and carries on in the dashboard. It never blocks: the app stays
// usable, focus isn't moved, and it moves on by itself when you add a file or open the dashboard.
import { useLayoutEffect, useRef, useState } from 'react';
type Side = 'below' | 'right' | 'left' | 'inside';
interface Step { t: string; b: string; ring: string; by?: string; side: Side }
export const TUT_DASH = 2; // steps before this one belong to the upload and reading screens
const STEPS: Step[] = [
  { t: 'Add a contract', b: 'Drop a signed PDF or Word file anywhere, or choose one. It’s read on this device and never uploaded.', ring: '.stage .full .b.pri', by: '.stage .full > :last-child', side: 'below' },
  { t: 'ContraClear reads it', b: 'It pulls out every payment, date and duty. Open the dashboard when it’s ready.', ring: '.stage .full .b.pri', by: '.stage .full > :last-child', side: 'below' },
  { t: 'Every promise, in plain English', b: 'Each line is one thing the contract asks for. Click a line to see its exact words on the right.', ring: '.d-scroll', side: 'inside' },
  { t: 'Review only what’s uncertain', b: 'An amber triangle means the wording wasn’t clear. Compare it with the quote, then confirm or edit it.', ring: '.d-segs', side: 'right' },
  { t: 'See what’s coming', b: 'Timeline puts every date in order, including ones that repeat. Triggers shows what starts a clock, like a late payment.', ring: '.d-tabs', side: 'right' },
  { t: 'Take it with you', b: 'Click your account to export your clauses as a spreadsheet or send reviewed dates to your calendar. That’s it.', ring: '.d-side .acct-b', side: 'right' },
];
export function Tutorial({ step, onNext, onBack, onSkip, onSample }: { step: number; onNext: () => void; onBack: () => void; onSkip: () => void; onSample?: () => void }) {
  const s = STEPS[step], card = useRef<HTMLElement>(null), [at, setAt] = useState<{ x: number; y: number; r: { x: number; y: number; w: number; h: number } | null } | null>(null);
  // Follow the thing being pointed at while the page moves or changes.
  useLayoutEffect(() => {
    let id = 0, was = ''; const place = () => {
      id = requestAnimationFrame(place); const c = card.current; if (!c) return;
      const ring = document.querySelector(s.ring)?.getBoundingClientRect(), by = (s.by ? document.querySelector(s.by)?.getBoundingClientRect() : ring) ?? ring, w = c.offsetWidth, h = c.offsetHeight, g = 16;
      let x = (innerWidth - w) / 2, y = innerHeight - h - 32;
      if (by) {
        if (s.side === 'below') { x = s.by ? by.left + by.width / 2 - w / 2 : by.left; y = by.bottom + g; }
        else if (s.side === 'right') { x = by.right + g + 12; y = by.top; }
        else if (s.side === 'left') { x = by.left - w - g; y = by.top; }
        else { x = by.right - w - 24; y = by.bottom - h - 24; }
      }
      x = Math.round(Math.max(16, Math.min(x, innerWidth - w - 16))); y = Math.round(Math.max(16, Math.min(y, innerHeight - h - 16)));
      const r = ring && ring.width ? { x: Math.round(ring.left), y: Math.round(ring.top), w: Math.round(ring.width), h: Math.round(ring.height) } : null, now = JSON.stringify([x, y, r]);
      if (now !== was) { was = now; setAt({ x, y, r }); }
    };
    place(); return () => cancelAnimationFrame(id);
  }, [step]);
  const inDash = step >= TUT_DASH, last = step === STEPS.length - 1;
  return <>
    {at?.r && <div className={'tut-ring' + (s.side === 'inside' ? ' in' : '')} aria-hidden style={{ left: at.r.x, top: at.r.y, width: at.r.w, height: at.r.h }} />}
    <section ref={card} className="tut" aria-label="Tutorial" style={at ? { left: at.x, top: at.y } : { visibility: 'hidden' }}>
      <div aria-live="polite"><span className="tut-n">Step {step + 1} of {STEPS.length}</span><h2>{s.t}</h2><p>{s.b}</p></div>
      <div className="tut-a">{!last && <button className="tut-s" onClick={onSkip}>Skip Tutorial</button>}
        {step === 0 && onSample && <button className="b" onClick={onSample}>Use a sample contract</button>}
        {inDash && step > TUT_DASH && <button className="b" onClick={onBack}>Back</button>}
        {inDash && <button className="b pri" onClick={onNext}>{last ? 'Done' : 'Next'}</button>}</div>
    </section>
  </>;
}
export const TUT_LAST = STEPS.length - 1;
