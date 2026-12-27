// Consent, download and first run for GLiNER, the small on-device reader.
import { useState } from 'react';
import type { Contract } from '../lib/types';
import { GLINER_MB, glinerReady, loadGliner, glinerSpans, confirms } from '../lib/glinerRun';
import { clearSecond, secondCheck } from '../lib/second';
import { Modal } from './kit';
export function GlinerPanel({ cs, onClose, onDone }: { cs: Contract[]; onClose: () => void; onDone: (next: Contract[], msg: string) => void }) {
  const [step, setStep] = useState<'ask' | 'load' | 'read' | 'err'>('ask'), [mb, setMb] = useState(0), [err, setErr] = useState('');
  const go = async () => {
    try {
      if (!glinerReady()) { setStep('load'); await loadGliner(m => setMb(Math.round(m))); }
      setStep('read'); const next: Contract[] = []; let agreed = 0;
      for (const c0 of cs.filter(c => !c.sample && !c.scanning)) { const c = clearSecond(c0), sp = await glinerSpans(c), out = secondCheck(c, it => confirms(it, sp.get(it.id))); next.push(out.contract); agreed += out.agreed; }
      onDone(next, `Read ${next.length} ${next.length === 1 ? 'file' : 'files'} again. Both readings agree on ${agreed}. Nothing left this device.`);
    } catch (e: any) { setErr(String(e?.message || e).split('\n')[0].slice(0, 200)); setStep('err'); }
  };
  return <Modal label="On-device reader" onClose={step === 'ask' || step === 'err' ? onClose : () => { }}>
    {step === 'ask' && <><h2 className="ph">Read with GLiNER on this device</h2>
      <p className="pp">GLiNER, a small free open model, reads each clause a second way and finds its amounts, dates, periods and rates on its own. It takes a fraction of a second a clause and runs on this device. Nothing is sent.</p>
      <p className="pp">The first time, your browser downloads it, about {GLINER_MB} MB, from Hugging Face, and keeps it for next time.</p>
      <div className="acts"><button className="b q" onClick={onClose}>Not now</button><button className="b pri" autoFocus onClick={go}>{glinerReady() ? 'Read my files' : `Download ${GLINER_MB} MB and read`}</button></div></>}
    {step === 'load' && <><h2 className="ph" role="status">Getting the reader ready: {mb} of {GLINER_MB} MB</h2><div className="prog" aria-hidden><i style={{ width: Math.min(100, mb / GLINER_MB * 100) + '%' }} /></div><p className="faint" style={{ fontSize: 14, margin: 0 }}>This happens once in this browser.</p></>}
    {step === 'read' && <><h2 className="ph" role="status">Reading your files…</h2></>}
    {step === 'err' && <><h2 className="ph" role="alert">The reader couldn’t run here</h2><p className="pp">{err}. Nothing was sent. The quick reader keeps working.</p><div className="acts"><button className="b pri" autoFocus onClick={onClose}>Close</button></div></>}
  </Modal>;
}
