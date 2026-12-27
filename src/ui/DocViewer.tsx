// The built-in document viewer: the original file as it really looks (PDF pages, or a Word file's formatting),
// opened at the referenced page with the quote highlighted. ContraClear doesn't keep files, so this works for
// files added in this session; otherwise the user adds the file again and we check it's the same version.
import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, TriangleAlert } from 'lucide-react';
import type { Contract } from '../lib/types';
import { readFile } from '../lib/read';
import { pagesToText, normalizeDoc, buildClauses } from '../anchor';

type HL = { Highlight?: new (...r: Range[]) => object }; type REG = { highlights?: Map<string, object> };
const hlSet = (name: string, r: Range | null | Range[]) => { const H = (globalThis as unknown as HL).Highlight, reg = (CSS as unknown as REG).highlights; if (!H || !reg) return; const rs = Array.isArray(r) ? r : r ? [r] : []; if (rs.length) reg.set(name, new H(...rs)); else reg.delete(name); };
import { SKIP, fold, foldAll, locate } from '../lib/fold';
import type { Edits, Item } from '../lib/types';
import { EditPanel, type Form } from './EditPanel';
import { QuoteMarks } from './QuoteMarks';
import { Modal } from './kit';
/**
 * Find `quote` in the text of `roots` (in order, e.g. the page before, the page, the page after, so a clause
 * running over a page break is found) and return a Range over it. Compares folded text, mapped back to the
 * exact text nodes. For a long quote that doesn't match whole, it matches its first and last 60 characters.
 */
export function findQuote(roots: HTMLElement[], quote: string): Range | null {
  const want = foldAll(quote); if (want.length < 2) return null;
  let hay = ''; const map: [Text, number][] = [];
  for (const root of roots) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) { const d = n.data; for (let i = 0; i < d.length; i++) { if (SKIP.test(d[i])) continue; const f = fold(d[i]); for (const ch of f) { hay += ch; map.push([n, i]); } } } }
  let at = hay.indexOf(want), end = at + want.length;
  if (at < 0 && want.length > 160) { const h = hay.indexOf(want.slice(0, 60)); if (h >= 0) { const t = hay.indexOf(want.slice(-60), h + 60); if (t >= 0 && t - h < want.length * 1.5) { at = h; end = t + 60; } } }
  if (at < 0) return null;
  const r = document.createRange(), [an, ao] = map[at], [bn, bo] = map[end - 1]; r.setStart(an, ao); r.setEnd(bn, bo + 1); return r;
}
function highlight(roots: HTMLElement[], quote: string): Range | null {
  const r = findQuote(roots, quote); hlSet('cc-quote', r); if (!r) return null;
  (r.startContainer.parentElement as HTMLElement | null)?.scrollIntoView({ block: 'center' }); return r;
}
/** A range's text, with a space where it crosses from one text run (a PDF span, a paragraph) to the next. */
function textOf(r: Range): string {
  const root = r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentNode! : r.commonAncestorContainer, w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let out = '', prev: Node | null = null;
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) { if (!r.intersectsNode(n)) continue; const a = n === r.startContainer ? r.startOffset : 0, b = n === r.endContainer ? r.endOffset : n.data.length, t = n.data.slice(a, b); if (prev && prev.parentNode !== n.parentNode && out && !/[\s-]$/.test(out) && !/^\s/.test(t)) out += ' '; out += t; prev = n; }
  return out.replace(/\s+/g, ' ').trim();
}
/** Move a range's ends out to whole words, within their text nodes. */
function toWords(r: Range) {
  const s = r.startContainer, e = r.endContainer;
  if (s.nodeType === 3) { const d = (s as Text).data; let i = r.startOffset; while (i > 0 && /\S/.test(d[i - 1])) i--; r.setStart(s, i); }
  if (e.nodeType === 3) { const d = (e as Text).data; let i = r.endOffset; while (i < d.length && /\S/.test(d[i]) && i > 0 && /\S/.test(d[i - 1])) i++; r.setEnd(e, i); }
}
type Caret = { offsetNode: Node; offset: number };
const caretAt = (x: number, y: number): Caret | null => { const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => Caret | null }; if (d.caretPositionFromPoint) return d.caretPositionFromPoint(x, y); const r = document.caretRangeFromPoint?.(x, y); return r ? { offsetNode: r.startContainer, offset: r.startOffset } : null; };
const clean = (html: string) => html.replace(/<(script|iframe|object|embed)[\s\S]*?<\/\1>/gi, '').replace(/\son\w+="[^"]*"/gi, '').replace(/href="\s*javascript:[^"]*"/gi, 'href="#"');

export type Pick = { kind: 'date' | 'money' | 'duty'; text: string; page: number };
export type EditReq = { it: Item; init: Form; clause: string; onSave: (e: Edits) => void };
export type AllQuote = { id: number; quote: string; page: number };
export function DocViewer({ c, file, page, quote, onClose, onFile, onAdd, edit, all, onOpenItem, onCancelEdit }: { c: Contract; file?: File; page: number; quote: string; onClose: () => void; onFile: (f: File) => void; onAdd: (p: Pick) => void; edit?: EditReq; /** View all text: every item's quote highlighted; clicking one opens it for editing. */ all?: AllQuote[]; onOpenItem?: (id: number) => void; onCancelEdit?: () => void }) {
  const box = useRef<HTMLDivElement>(null), [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'), [msg, setMsg] = useState(''), [warn, setWarn] = useState(''), [found, setFound0] = useState(true);
  // Edit mode: the quote's range in the document, with a handle at each end.
  const main = useRef<HTMLDivElement>(null), rng = useRef<Range | null>(null), [q, setQ] = useState(quote), [hp, setHp] = useState<null | { a: [number, number, number]; b: [number, number, number] }>(null), [drag, setDrag] = useState<'' | 'a' | 'b'>(''), [askFile, setAskFile] = useState(false);
  const place = () => { const r = rng.current, m = main.current; if (!r || !m) return setHp(null); const rs = r.getClientRects(); if (!rs.length) return setHp(null); const mb = m.getBoundingClientRect(), f = rs[0], l = rs[rs.length - 1]; setHp({ a: [f.left - mb.left, f.top - mb.top, f.height], b: [l.right - mb.left, l.top - mb.top, l.height] }); };
  const setFound = (r: Range | null) => { setFound0(!!r); if (edit && r) { rng.current = r; setQ(locateIn(textOf(r))); requestAnimationFrame(place); } };
  // A quote inside the item's clause is stored as the clause's own wording (the PDF's text layer may differ in spacing).
  const locateIn = (t: string) => { if (!edit) return t; const at = locate(edit.clause, t); return at ? edit.clause.slice(...at) : t; };
  const moveTo = (which: 'a' | 'b', node: Node, off: number, snap = true) => { const r = rng.current, root = box.current; if (!r || !root?.contains(node) || node.nodeType !== 3) return; const n = r.cloneRange(); try { if (which === 'a') n.setStart(node, off); else n.setEnd(node, off); } catch { return; } if (n.collapsed || n.toString().trim().length < 2) return; if (!snap) { /* keep the exact word edge */ } else if (which === 'a') { const d = (node as Text).data; let i = off; while (i > 0 && /\S/.test(d[i - 1])) i--; n.setStart(node, i); } else { const d = (node as Text).data; let i = off; while (i < d.length && /\S/.test(d[i]) && i > 0 && /\S/.test(d[i - 1])) i++; n.setEnd(node, i); } rng.current = n; hlSet('cc-quote', n); setQ(locateIn(textOf(n))); place(); };
  const hDown = (which: 'a' | 'b') => (e: React.PointerEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag(which); };
  const hMove = (e: React.PointerEvent) => { if (!drag) return; const el = e.currentTarget as HTMLElement; el.style.pointerEvents = 'none'; const cp = caretAt(e.clientX, e.clientY); el.style.pointerEvents = ''; if (cp) moveTo(drag, cp.offsetNode, cp.offset); };
  // Arrow keys: one whole word at a time, within the text run; at its edge, the browser's word step into the next run.
  const hKey = (which: 'a' | 'b') => (e: React.KeyboardEvent) => { const r = rng.current; if (!r || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return; e.preventDefault(); const right = e.key === 'ArrowRight', node = which === 'a' ? r.startContainer : r.endContainer, off = which === 'a' ? r.startOffset : r.endOffset;
    if (node.nodeType === 3) { const d = (node as Text).data, S = (i: number) => /\S/.test(d[i]); let j = off;
      if (right) { if (which === 'a') { while (j < d.length && S(j)) j++; while (j < d.length && !S(j)) j++; } else { while (j < d.length && !S(j)) j++; while (j < d.length && S(j)) j++; } }
      else { if (which === 'a') { while (j > 0 && !S(j - 1)) j--; while (j > 0 && S(j - 1)) j--; } else { while (j > 0 && S(j - 1)) j--; while (j > 0 && !S(j - 1)) j--; } }
      if (j !== off && j > 0 && j < d.length) return moveTo(which, node, j, false); }
    const g = getSelection() as Selection & { modify?: (a: string, d: string, g: string) => void }; if (!g?.modify) return; g.collapse(node, off); g.modify('move', right ? 'forward' : 'backward', 'word'); const n = g.focusNode, o = g.focusOffset; g.removeAllRanges(); if (n) moveTo(which, n, o, false); };
  // Pages ready to search: `near(page)` renders the page and its neighbours and returns their text roots. `gen` changes when the layout is rebuilt.
  const near = useRef<((pg: number) => Promise<HTMLElement[]>) | null>(null), [gen, setGen] = useState(0), allR = useRef<{ id: number; r: Range }[]>([]);
  // Click a highlighted quote (View all text) to open it.
  const hitAt = (x: number, y: number) => { const cp = caretAt(x, y); if (!cp) return null; return allR.current.find(({ r }) => { try { return r.isPointInRange(cp.offsetNode, cp.offset); } catch { return false; } })?.id ?? null; };
  const onClickDoc = (e: React.MouseEvent) => { if (!all || !onOpenItem || drag || !getSelection()?.isCollapsed) return; const id = hitAt(e.clientX, e.clientY); if (id !== null) onOpenItem(id); };
  const lastMove = useRef(0); const onMoveDoc = (e: React.MouseEvent) => { if (!all || !box.current || Date.now() - lastMove.current < 60) return; lastMove.current = Date.now(); box.current.style.cursor = hitAt(e.clientX, e.clientY) !== null ? 'pointer' : ''; };
  // Add from selection: the selected text stays highlighted while the side panel is open.
  const [pick, setPick] = useState<Pick | null>(null);
  const onUp = () => { if (edit) return; const g = getSelection(); if (!g || g.isCollapsed || !box.current?.contains(g.anchorNode)) return; const r = g.getRangeAt(0).cloneRange(); toWords(r); const text = textOf(r); if (text.length < 2) return; hlSet('cc-pick', r); const pg = (r.startContainer.parentElement as HTMLElement | null)?.closest<HTMLElement>('.dv-page'); setPick(p => ({ kind: p?.kind ?? 'date', text, page: pg ? +pg.dataset.n! : page })); };
  const closePick = () => { setPick(null); hlSet('cc-pick', null); getSelection()?.removeAllRanges(); };
  const [pdf, setPdf] = useState<{ doc: any; n: number } | null>(null), [cur, setCur] = useState(page), [zoom, setZoom] = useState(1);
  const ext = (file?.name || c.files[0] || '').split('.').pop()!.toLowerCase();
  // Load the file.
  useEffect(() => {
    if (!file) return; let dead = false; setState('loading'); setPdf(null);
    (async () => {
      try {
        if (ext === 'pdf') { const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default; const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; if (!dead) setPdf({ doc, n: doc.numPages }); }
        else if (ext === 'docx') { const mammoth = await import('mammoth'); const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }); if (!dead && box.current) { box.current.innerHTML = `<article class="dv-doc">${clean(value)}</article>`; near.current = async () => [box.current!]; setGen(g => g + 1); } }
        else if (box.current) { const pre = document.createElement('pre'); pre.className = 'dv-doc'; pre.textContent = await file.text(); box.current.replaceChildren(pre); near.current = async () => [box.current!]; setGen(g => g + 1); }
        if (!dead) setState('ready');
      } catch (e) { if (!dead) { setMsg(String((e as Error)?.message || e)); setState('error'); } }
    })();
    return () => { dead = true; hlSet('cc-quote', null); hlSet('cc-pick', null); hlSet('cc-all', null); };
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
    const jobs = new Map<number, Promise<void>>(), slots: HTMLDivElement[] = [];
    // One render per page. Callers share its promise, so a search waits for the text layer instead of
    // finding an empty page when the scroll observer started rendering it first.
    const render = (n: number): Promise<void> => { if (!jobs.has(n)) jobs.set(n, draw(n)); return jobs.get(n)!; };
    const draw = async (n: number) => {
      if (dead) return;
      const pg = await pdf.doc.getPage(n), base = pg.getViewport({ scale: 1 }), scale = Math.min(2, (Math.min(root.clientWidth - 48, 900) / base.width)) * zoom, vp = pg.getViewport({ scale }), slot = slots[n - 1];
      slot.style.width = `${vp.width}px`; slot.style.height = `${vp.height}px`; slot.style.setProperty('--scale-factor', String(scale)); slot.style.setProperty('--total-scale-factor', String(scale));
      const cv = document.createElement('canvas'), dpr = window.devicePixelRatio || 1; cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr); cv.style.width = `${vp.width}px`; cv.style.height = `${vp.height}px`;
      const tl = document.createElement('div'); tl.className = 'textLayer'; slot.replaceChildren(cv, tl);
      await pg.render({ canvasContext: cv.getContext('2d')!, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined, canvas: cv } as any).promise;
      const pdfjs = await import('pdfjs-dist'); await new pdfjs.TextLayer({ textContentSource: await pg.getTextContent(), container: tl, viewport: vp }).render();
    };
    // The quote may start on the page before or run onto the next one: render those too, and search all three.
    near.current = async (pg: number) => { const ns = [pg - 1, pg, pg + 1].filter(n => n >= 1 && n <= pdf.n); for (const n of ns) await render(n); return ns.map(n => slots[n - 1].querySelector<HTMLElement>('.textLayer')).filter((x): x is HTMLElement => !!x); };
    (async () => {
      const first = await pdf.doc.getPage(1), b = first.getViewport({ scale: 1 }), w = Math.min(root.clientWidth - 48, 900) * zoom, h = w * b.height / b.width;
      for (let n = 1; n <= pdf.n; n++) { const d = document.createElement('div'); d.className = 'dv-page'; d.dataset.n = String(n); d.style.width = `${w}px`; d.style.height = `${h}px`; d.setAttribute('aria-label', `Page ${n}`); root.appendChild(d); slots.push(d); }
      io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) render(+(e.target as HTMLElement).dataset.n!); }), { root, rootMargin: '400px 0px' });
      slots.forEach(s => io!.observe(s)); slots[page - 1]?.scrollIntoView({ block: 'start' }); setCur(Math.min(page, pdf.n)); if (!dead) setGen(g => g + 1);
    })();
    return () => { dead = true; io?.disconnect(); };
  }, [pdf, zoom]);
  // Highlight this quote (and, in edit mode, put the handles on it). Runs again when another item is opened.
  useEffect(() => {
    if (!gen || !near.current) return; let dead = false; setQ(quote); setPick(null); hlSet('cc-pick', null);
    (async () => { const roots = await near.current!(page); if (dead) return;
      if (!quote) { hlSet('cc-quote', null); rng.current = null; setHp(null); setFound0(true); return; }
      setFound(highlight(roots, quote)); })();
    return () => { dead = true; };
  }, [gen, page, quote, edit?.it.id]);
  // View all text: every item's quote, except the one being edited.
  const allKey = (all || []).map(x => x.id + ':' + x.quote).join('|');
  useEffect(() => {
    if (!gen || !near.current || !all) { hlSet('cc-all', null); allR.current = []; return; } let dead = false;
    (async () => { const out: { id: number; r: Range }[] = [];
      for (const x of all) { if (x.id === edit?.it.id) continue; const r = findQuote(await near.current!(x.page), x.quote); if (dead) return; if (r) out.push({ id: x.id, r }); }
      allR.current = out; hlSet('cc-all', out.map(o => o.r)); })();
    return () => { dead = true; };
  }, [gen, allKey, edit?.it.id]);
  // The page shown in the counter is the one crossing the middle of the view.
  const onScroll = () => { const r = box.current; if (!r) return; if (edit) place(); const mid = r.getBoundingClientRect().top + r.clientHeight / 2; for (const el of r.querySelectorAll<HTMLElement>('.dv-page')) { const b = el.getBoundingClientRect(); if (b.top <= mid && b.bottom >= mid) { setCur(+el.dataset.n!); break; } } };
  const go = (n: number) => { const el = box.current?.querySelector<HTMLElement>(`.dv-page[data-n="${n}"]`); el?.scrollIntoView({ block: 'start' }); };
  // Leaving with unsaved edits asks first.
  const dirty = useRef(false), [leave, setLeave] = useState<(() => void) | null>(null); if (!edit) dirty.current = false;
  const quit = (f: () => void) => dirty.current ? setLeave(() => f) : f(), stopEdit = () => quit(onCancelEdit ?? onClose), shut = () => quit(onClose);
  const esc = useRef(onClose); esc.current = leave ? () => setLeave(null) : askFile ? () => setAskFile(false) : pick ? closePick : edit ? stopEdit : shut;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); esc.current(); } }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); }, []);
  return <div className="dv" role="dialog" aria-modal="true" aria-label={`Preview of ${c.files[0] || c.name}`}>
    <div className="dv-bar">
      <button className="ib" onClick={shut} aria-label="Close" title="Close (Esc)" autoFocus><X size={20} aria-hidden /></button>
      <b className="dv-title">{file?.name || c.files[0] || c.name}</b>
      {pdf && <><button className="ib" onClick={() => go(cur - 1)} aria-label="Previous page"><ChevronLeft size={20} aria-hidden /></button><span className="num" style={{ whiteSpace: 'nowrap' }}>Page {cur} of {pdf.n}</span><button className="ib" onClick={() => go(cur + 1)} aria-label="Next page"><ChevronRight size={20} aria-hidden /></button>
        <button className="ib" onClick={() => setZoom(z => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><ZoomOut size={20} aria-hidden /></button><span className="num faint">{Math.round(zoom * 100)}%</span><button className="ib" onClick={() => setZoom(z => Math.min(2, z + 0.25))} aria-label="Zoom in"><ZoomIn size={20} aria-hidden /></button></>}
    </div>
    <div className="dv-body">
    <div className="dv-main" ref={main}>
    {warn && <div className="dv-note" role="status"><TriangleAlert size={18} aria-hidden />{warn}</div>}
    {file && state === 'ready' && !found && quote && <div className="dv-note" role="status">Couldn’t find the exact words here{pdf ? `; showing page ${page}` : ''}.</div>}
    {!file && edit ? <GreyEdit quote={edit.it.quote} cur={q} onChange={setQ} onBeyond={() => setAskFile(true)} name={c.files[0] || 'the file'} canAdd={!c.sample && !c.lines} onFile={onFile} />
    : !file ? <div className="dv-empty"><h2 className="ph">The original file isn’t kept</h2><p className="pp">ContraClear doesn’t store your files. Add <b>{c.files[0] || 'the file'}</b> again to see it here. It stays on this device and is forgotten when you close the tab.</p><label className="b pri" style={{ cursor: 'pointer' }}>Choose the file<input type="file" hidden accept=".pdf,.docx,.txt" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} /></label></div>
      : state === 'error' ? <div className="dv-empty"><h2 className="ph" role="alert">This file can’t be shown</h2><p className="pp">{msg}</p></div> : null}
    <div className="dv-scroll" ref={box} onScroll={onScroll} onMouseUp={onUp} onClick={onClickDoc} onMouseMove={onMoveDoc} onKeyUp={e => e.shiftKey && onUp()} tabIndex={0} aria-busy={state === 'loading'} style={!file || state === 'error' ? { display: 'none' } : undefined} />
    {file && state === 'ready' && !pick && !edit && <div className="dv-tip faint">{all ? 'Click a highlighted quote to open it, or select wording to add it for review.' : 'Select wording to add it for review.'}</div>}
    {edit && file && hp && (['a', 'b'] as const).map(w => <span key={w} className={'eh eh-' + w + (drag === w ? ' on' : '')} style={{ left: hp[w][0], top: hp[w][1], height: hp[w][2] }} role="slider" tabIndex={0} aria-label={w === 'a' ? 'Start of the quote' : 'End of the quote'} aria-valuetext={q.slice(0, 40)} onPointerDown={hDown(w)} onPointerMove={hMove} onPointerUp={() => setDrag('')} onPointerCancel={() => setDrag('')} onKeyDown={hKey(w)} />)}
    </div>
    {edit && <EditPanel it={edit.it} init={edit.init} clause={edit.clause} quote={q} dirty={dirty} onSave={edit.onSave} onCancel={stopEdit} />}
    {leave && <Modal label="Discard your changes?" onClose={() => setLeave(null)} style={{ width: 400 }}><h2 className="ph">Discard your changes?</h2><p className="pp">Your edits to this clause haven’t been saved.</p><div className="acts"><button className="b" onClick={() => { dirty.current = false; const f = leave; setLeave(null); f(); }}>Discard</button><button className="b pri" autoFocus onClick={() => setLeave(null)}>Keep editing</button></div></Modal>}
    {askFile && <Modal label="Re-upload the document" onClose={() => setAskFile(false)} style={{ maxWidth: 460 }}><h2 className="ph">Re-upload the document to expand the quote</h2><p className="pp" style={{ margin: 0 }}>ContraClear doesn’t keep your files, so only the quote itself is here. {c.sample || c.lines ? 'This contract has no original file to add.' : <>Add <b>{c.files[0] || 'the file'}</b> again to see the words around it. It stays on this device.</>}</p><div className="acts"><button className="b q" onClick={() => setAskFile(false)}>{c.sample || c.lines ? 'OK' : 'Cancel'}</button>{!c.sample && !c.lines && <label className="b pri" style={{ cursor: 'pointer' }}>Choose the file<input type="file" hidden accept=".pdf,.docx,.txt" onChange={e => { const f = e.target.files?.[0]; if (f) { setAskFile(false); onFile(f); } }} /></label>}</div></Modal>}
    {pick && <aside className="dv-side" aria-label="Add from selection">
      <div className="sech"><h2>Add for review</h2><button className="ib" onClick={closePick} aria-label="Close"><X size={20} aria-hidden /></button></div>
      <div className="seg3" role="radiogroup" aria-label="What is it?">{([['date', 'Date'], ['money', '$'], ['duty', 'Other']] as const).map(([k, t]) => <button key={k} role="radio" aria-checked={pick.kind === k} onClick={() => setPick({ ...pick, kind: k })}>{t}</button>)}</div>
      <span className="faint" style={{ fontSize: 14 }}>Clause · {c.lines ? 'line' : 'page'} {pick.page}. Select other wording to change it.</span>
      <blockquote className="qt">“{pick.text}”</blockquote>
      <div className="acts"><button className="b q" onClick={closePick}>Cancel</button><button className="b pri" onClick={() => { onAdd(pick); closePick(); }}>Save</button></div>
    </aside>}
    </div>
  </div>;
}

/** Editing without the original file: the quote between grey bars that stand for the unseen text. Its ends can move
 * inward; dragging past them asks for the file. */
function GreyEdit({ quote, cur, onChange, onBeyond, name, canAdd, onFile }: { quote: string; cur: string; onChange: (q: string) => void; onBeyond: () => void; name: string; canAdd: boolean; onFile: (f: File) => void }) {
  const at = quote.indexOf(cur), a = at < 0 ? 0 : at, b = at < 0 ? quote.length : at + cur.length;
  return <div className="ge">
    <p className="pp" style={{ margin: 0 }}>The original file isn’t open, so only the quote is shown. Drag its ends inward to shorten it. {canAdd ? <>To extend it, <label className="ref" style={{ cursor: 'pointer' }}>add {name} again<input type="file" hidden accept=".pdf,.docx,.txt" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} /></label>.</> : null}</p>
    <div className="gdoc" aria-label="The quote, with the rest of the contract hidden">
      <span className="gbar" style={{ width: '92%' }} /><span className="gbar" style={{ width: '100%' }} /><span className="gbar" style={{ width: '38%' }} />{' '}
      <QuoteMarks text={quote} a={a} b={b} onChange={(x, y) => onChange(quote.slice(x, y))} onBeyond={onBeyond} />{' '}
      <span className="gbar" style={{ width: '44%' }} /><span className="gbar" style={{ width: '100%' }} /><span className="gbar" style={{ width: '70%' }} />
    </div>
  </div>;
}
