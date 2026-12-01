// The built-in document viewer: the original file as it really looks (PDF pages, or a Word file's formatting),
// opened at the referenced page with the quote highlighted. ContraClear doesn't keep files, so this works for
// files added in this session; otherwise the user adds the file again and we check it's the same version.
import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, TriangleAlert } from 'lucide-react';
import type { Contract } from '../lib/types';
import { readFile } from '../lib/read';
import { pagesToText, normalizeDoc, buildClauses } from '../anchor';

/** Highlight `quote` inside `root` without changing the DOM (CSS Custom Highlight API), and scroll to it. */
function highlight(root: HTMLElement, quote: string): boolean {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes: Text[] = [], starts: number[] = []; let all = '';
  for (let n = w.nextNode(); n; n = w.nextNode()) { nodes.push(n as Text); starts.push(all.length); all += (n as Text).data; }
  const words = quote.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").split(/\s+/).filter(Boolean).slice(0, 14);
  if (!words.length) return false;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/["']/g, '["“”\'‘’]');
  const m = new RegExp(words.map(esc).join('[\\s\\-]*'), 'i').exec(all); if (!m) return false;
  const at = (pos: number) => { let i = starts.length - 1; while (i > 0 && starts[i] > pos) i--; return { node: nodes[i], off: Math.min(nodes[i].data.length, pos - starts[i]) }; };
  const a = at(m.index), b = at(m.index + m[0].length), r = document.createRange(); r.setStart(a.node, a.off); r.setEnd(b.node, b.off);
  const H = (globalThis as unknown as { Highlight?: new (...r: Range[]) => object }).Highlight, reg = (CSS as unknown as { highlights?: Map<string, object> }).highlights;
  if (H && reg) reg.set('cc-quote', new H(r));
  (a.node.parentElement as HTMLElement | null)?.scrollIntoView({ block: 'center' });
  return true;
}
const clean = (html: string) => html.replace(/<(script|iframe|object|embed)[\s\S]*?<\/\1>/gi, '').replace(/\son\w+="[^"]*"/gi, '').replace(/href="\s*javascript:[^"]*"/gi, 'href="#"');

export function DocViewer({ c, file, page, quote, onClose, onFile }: { c: Contract; file?: File; page: number; quote: string; onClose: () => void; onFile: (f: File) => void }) {
  const box = useRef<HTMLDivElement>(null), [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'), [msg, setMsg] = useState(''), [warn, setWarn] = useState(''), [found, setFound] = useState(true);
  const [pdf, setPdf] = useState<{ doc: any; n: number } | null>(null), [cur, setCur] = useState(page), [zoom, setZoom] = useState(1);
  const ext = (file?.name || c.files[0] || '').split('.').pop()!.toLowerCase();
  // Load the file.
  useEffect(() => {
    if (!file) return; let dead = false; setState('loading'); setPdf(null);
    (async () => {
      try {
        if (ext === 'pdf') { const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default; const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; if (!dead) setPdf({ doc, n: doc.numPages }); }
        else if (ext === 'docx') { const mammoth = await import('mammoth'); const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }); if (!dead && box.current) { box.current.innerHTML = `<article class="dv-doc">${clean(value)}</article>`; setFound(highlight(box.current, quote)); } }
        else if (box.current) { const pre = document.createElement('pre'); pre.className = 'dv-doc'; pre.textContent = await file.text(); box.current.replaceChildren(pre); setFound(highlight(box.current, quote)); }
        if (!dead) setState('ready');
      } catch (e) { if (!dead) { setMsg(String((e as Error)?.message || e)); setState('error'); } }
    })();
    return () => { dead = true; (CSS as unknown as { highlights?: Map<string, object> }).highlights?.delete('cc-quote'); };
  }, [file]);
  // A re-added file: is it the version that was reviewed?
  useEffect(() => {
    if (!file || !c.versionId) return; let dead = false;
    readFile(file).then(raw => { const v = buildClauses(normalizeDoc(pagesToText(raw)), c.docId || '')[0]?.versionId; if (!dead && v && v !== c.versionId) setWarn('This file isn’t the version you reviewed, so the highlight may not line up.'); }).catch(() => {});
    return () => { dead = true; };
  }, [file]);
  // Render PDF pages as they scroll into view; the referenced page first.
  useEffect(() => {
    if (!pdf || !box.current) return; const root = box.current; root.replaceChildren(); let dead = false, io: IntersectionObserver | null = null;
    const done = new Set<number>(), slots: HTMLDivElement[] = [];
    const render = async (n: number) => {
      if (done.has(n) || dead) return; done.add(n);
      const pg = await pdf.doc.getPage(n), base = pg.getViewport({ scale: 1 }), scale = Math.min(2, (Math.min(root.clientWidth - 48, 900) / base.width)) * zoom, vp = pg.getViewport({ scale }), slot = slots[n - 1];
      slot.style.width = `${vp.width}px`; slot.style.height = `${vp.height}px`; slot.style.setProperty('--scale-factor', String(scale)); slot.style.setProperty('--total-scale-factor', String(scale));
      const cv = document.createElement('canvas'), dpr = window.devicePixelRatio || 1; cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr); cv.style.width = `${vp.width}px`; cv.style.height = `${vp.height}px`;
      const tl = document.createElement('div'); tl.className = 'textLayer'; slot.replaceChildren(cv, tl);
      await pg.render({ canvasContext: cv.getContext('2d')!, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined, canvas: cv } as any).promise;
      const pdfjs = await import('pdfjs-dist'); await new pdfjs.TextLayer({ textContentSource: await pg.getTextContent(), container: tl, viewport: vp }).render();
      if (n === page && !dead) setFound(highlight(tl, quote));
    };
    (async () => {
      const first = await pdf.doc.getPage(1), b = first.getViewport({ scale: 1 }), w = Math.min(root.clientWidth - 48, 900) * zoom, h = w * b.height / b.width;
      for (let n = 1; n <= pdf.n; n++) { const d = document.createElement('div'); d.className = 'dv-page'; d.dataset.n = String(n); d.style.width = `${w}px`; d.style.height = `${h}px`; d.setAttribute('aria-label', `Page ${n}`); root.appendChild(d); slots.push(d); }
      io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) render(+(e.target as HTMLElement).dataset.n!); }), { root, rootMargin: '400px 0px' });
      slots.forEach(s => io!.observe(s)); slots[page - 1]?.scrollIntoView({ block: 'start' }); setCur(Math.min(page, pdf.n)); await render(Math.min(page, pdf.n));
    })();
    return () => { dead = true; io?.disconnect(); };
  }, [pdf, zoom]);
  // The page shown in the counter is the one crossing the middle of the view.
  const onScroll = () => { const r = box.current; if (!r) return; const mid = r.getBoundingClientRect().top + r.clientHeight / 2; for (const el of r.querySelectorAll<HTMLElement>('.dv-page')) { const b = el.getBoundingClientRect(); if (b.top <= mid && b.bottom >= mid) { setCur(+el.dataset.n!); break; } } };
  const go = (n: number) => { const el = box.current?.querySelector<HTMLElement>(`.dv-page[data-n="${n}"]`); el?.scrollIntoView({ block: 'start' }); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); }, []);
  return <div className="dv" role="dialog" aria-modal="true" aria-label={`Preview of ${c.files[0] || c.name}`}>
    <div className="dv-bar">
      <button className="ib" onClick={onClose} aria-label="Close preview" autoFocus><X size={20} aria-hidden /></button>
      <b className="dv-title">{file?.name || c.files[0] || c.name}</b>
      {pdf && <><button className="ib" onClick={() => go(cur - 1)} aria-label="Previous page"><ChevronLeft size={20} aria-hidden /></button><span className="num" style={{ whiteSpace: 'nowrap' }}>Page {cur} of {pdf.n}</span><button className="ib" onClick={() => go(cur + 1)} aria-label="Next page"><ChevronRight size={20} aria-hidden /></button>
        <button className="ib" onClick={() => setZoom(z => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><ZoomOut size={20} aria-hidden /></button><span className="num faint">{Math.round(zoom * 100)}%</span><button className="ib" onClick={() => setZoom(z => Math.min(2, z + 0.25))} aria-label="Zoom in"><ZoomIn size={20} aria-hidden /></button></>}
    </div>
    {warn && <div className="dv-note" role="status"><TriangleAlert size={18} aria-hidden />{warn}</div>}
    {file && state === 'ready' && !found && <div className="dv-note" role="status">Couldn’t find the exact words here{pdf ? `; showing page ${page}` : ''}.</div>}
    {!file ? <div className="dv-empty"><h2 className="ph">The original file isn’t kept</h2><p className="pp">ContraClear doesn’t store your files. Add <b>{c.files[0] || 'the file'}</b> again to see it here. It stays on this device and is forgotten when you close the tab.</p><label className="b pri" style={{ cursor: 'pointer' }}>Choose the file<input type="file" hidden accept=".pdf,.docx,.txt" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} /></label></div>
      : state === 'error' ? <div className="dv-empty"><h2 className="ph" role="alert">This file can’t be shown</h2><p className="pp">{msg}</p></div> : null}
    <div className="dv-scroll" ref={box} onScroll={onScroll} tabIndex={0} aria-busy={state === 'loading'} style={!file || state === 'error' ? { display: 'none' } : undefined} />
  </div>;
}
