import { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import type { Job } from './Add';
import type { Contract } from '../lib/types';

const FAIL: Record<string, string> = { ocr: 'The scan reader stopped. Try again, or add a copy with selectable text.', pages: 'Too many pages to read as a scan.', damaged: 'No text could be read from it.' };

/** Floating status for scans being read in the background. Clauses appear in the dashboard as pages finish. */
export function ScanStatus({ jobs, contracts, onStop, onDismiss, onOpen }: { jobs: Job[]; contracts: Contract[]; onStop: (j: Job) => void; onDismiss: (j: Job) => void; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(true);
  if (!jobs.length) return null;
  const busy = jobs.filter(j => j.state !== 'failed').length;
  return <section className="scanpop" aria-label="Scans being read">
    <button className="scanpop-h" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      {busy > 0 && <span className="spin" style={{ width: 14, height: 14 }} aria-hidden />}
      <span role="status" aria-live="polite">{busy ? `Reading ${busy === 1 ? '1 scan' : `${busy} scans`}` : 'A scan couldn’t be read'}</span>
      {open ? <ChevronDown size={16} aria-hidden /> : <ChevronUp size={16} aria-hidden />}
    </button>
    {open && <ul>{jobs.map(j => {
      const c = contracts.find(x => x.id === j.contractId), sc = c?.scanning, n = c?.items.length ?? 0;
      const pct = sc && sc.of ? Math.round(sc.done / sc.of * 100) : 0;
      const line = j.state === 'failed' ? FAIL[j.code || ''] || 'It couldn’t be read.' : j.state === 'waiting' ? 'Waiting for the scan before it' : sc ? (sc.done >= sc.of ? 'Checking the clauses' : `${sc.done} of ${sc.of} pages read`) + ` · ${n} ${n === 1 ? 'clause' : 'clauses'} so far` : j.progress?.note || 'Getting the scan reader ready…';
      return <li key={j.id}>
        <div className="scanpop-r">
          {c ? <button className="lk scanpop-n" title={j.input.name} onClick={() => onOpen(c.id)}>{j.input.name}</button> : <span className="scanpop-n" title={j.input.name}>{j.input.name}</span>}
          <button className="scanpop-x" aria-label={(j.state === 'failed' ? 'Dismiss ' : 'Stop reading ') + j.input.name} title={j.state === 'failed' ? 'Dismiss' : 'Stop'} onClick={() => j.state === 'failed' ? onDismiss(j) : onStop(j)}><X size={16} aria-hidden /></button>
        </div>
        <div className="scanpop-s">{line}</div>
        {j.state === 'reading' && <div className="scanpop-bar" role="progressbar" aria-label={`${j.input.name} pages read`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${Math.max(pct, sc ? 2 : 0)}%` }} /></div>}
      </li>;
    })}</ul>}
  </section>;
}
