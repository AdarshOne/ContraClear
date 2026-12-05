// The Workspace: library (left), document preview (centre), "What needs you" (right), 90-day strip (top).
// Ported from design/boards/Workspace1440.dc.html. Everything else is a panel layered on top.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { DocViewer } from './DocViewer';
import { CondPopup } from './CondPopup';
import { QuoteMarks } from './QuoteMarks';
import { addPicked, articleOf, clauseOf, dateKindOf, defaultsOf, quoteOf, refOf, sectionOf, splitCondition, typeOf, TYPE_OPTIONS } from '../lib/itemview';
import { File as FileIcon, Trash2, Sparkles, Eye } from 'lucide-react';
import { Search, ChevronDown, Download, Lock, Settings as Cog, SearchX, CalendarPlus, CalendarDays, Plus, Calendar, Copy, TextSelect, FileSpreadsheet, FileText, KeyRound, TriangleAlert } from 'lucide-react';
import type { Contract, DateKind, Db, Edits } from '../lib/types';
import { COL, eff, isNeed } from '../lib/types';
import { download, toCsv, calEvents } from '../lib/exporters';
import { fmtShort, today } from '../lib/dates';
import { next30, status, strip } from '../lib/timeline';
import { Chip, KIcon, Modal, Nla } from './kit';
import { clearSecond, secondCheck } from '../lib/second';
import { MODEL_GB } from '../lib/llm';
import { LlmPanel } from './LlmPanel';
import { CalendarPanel, EnginePanel, FilesPanel, PortfolioPanel, SettingsPanel, SharePanel } from './Panels';

interface Props { db: Db; setDb: (f: (d: Db) => Db) => void; active: string; setActive: (id: string) => void; startHome: boolean; focus?: boolean; onRemove: (id: string) => void; fileFor: (id: string) => File | undefined; onFile: (id: string, f: File) => void; onAdd: () => void; onLock: () => void; onSample: () => void; onDelete: () => void; onSignOut: () => void }
type Track = { step: 'menu' | 'form'; txt: string; x: number; y: number; page: number; kind?: string; title?: string; who?: string; rem?: string };
const stamp = () => fmtShort(today());
const paraText = (pa: { lead: string; segs: { x: string }[] }) => (pa.lead + ' ' + pa.segs.map(x => x.x).join('')).trim();

export function Workspace({ fileFor, onFile, onRemove, focus = false, db, setDb, active, setActive, startHome, onAdd, onLock, onSample, onDelete, onSignOut }: Props) {
  const cs = db.contracts, c = cs.find(x => x.id === active) || cs[0];
  const [s, setS] = useState({ sel: 0, hov: 0, hq: '', edit: null as null | { id: number; kind: 'edit' | 'wrong' }, editVal: '', cmd: false, q: '', ci: 0, fl: { c: false, d: false }, pop: '' as '' | 'eng' | 'exp', left: true, page: 1, view: (startHome ? 'home' : 'doc') as 'doc' | 'list' | 'home', node: 'all', panel: '' as '' | 'portfolio' | 'settings' | 'cal' | 'files' | 'share' | 'cloud' | 'llm', formula: 0, track: null as Track | null, hint: false, find: false, fq: '', thumbs: false, zoom: 100, sheet: false, showAgreed: false, showNF: false, drag: '', merged: {} as Record<string, boolean> });
  const set = (p: Partial<typeof s>) => setS(o => ({ ...o, ...p }));
  // The built-in viewer for the original document, and the clause-card filter.
  const [pv, setPv] = useState<{ page: number; quote: string } | null>(null), [, bump] = useState(0);
  const canPreview = (x: Contract) => !x.lines && !x.sample;
  const [toast, setToast] = useState<{ m: string; undo?: () => void } | null>(null); const tt = useRef(0);
  const say = (m: string, undo?: () => void) => { clearTimeout(tt.current); setToast({ m, undo }); tt.current = window.setTimeout(() => setToast(null), 5200); };
  const upd = (f: (c: Contract) => Contract, id = c.id) => setDb(d => ({ ...d, contracts: d.contracts.map(x => x.id === id ? f(x) : x) }));
  const IT = (id: number) => c.items.find(i => i.id === id);
  const order = c.items.map(i => i.id);
  const need = (id: number, x: Contract = c) => isNeed(x, id);
  const needIds = order.filter(id => need(id)), doneIds = order.filter(id => !need(id) && !c.dis[id]), disIds = order.filter(id => c.dis[id]);
  const sel = order.includes(s.sel) ? s.sel : (needIds[0] ?? order[0] ?? 0);
  const nav = () => needIds.concat(doneIds);
  const hk = useRef('');
  // Review panel: the selected item's editable fields, the item search, and the For Review group.
  // Resizable side columns: the files list (left) and the selected item (right). Remembered on this device.
  const saved = (k: string, d: number) => { try { return +(localStorage.getItem(k) || d) || d; } catch { return d; } };
  const [lw, setLw] = useState(() => saved('cc.lw', 272)), [rw, setRw] = useState(() => saved('cc.rw', 460));
  const LIM = { l: [200, 480], r: [320, 760] } as const;
  const sizeTo = (w: 'l' | 'r', px: number) => { const [lo, hi] = LIM[w], v = Math.round(Math.max(lo, Math.min(hi, px))); (w === 'l' ? setLw : setRw)(v); try { localStorage.setItem(w === 'l' ? 'cc.lw' : 'cc.rw', String(v)); } catch { /* storage off */ } };
  const sizer = (w: 'l' | 'r') => ({ role: 'separator', tabIndex: 0, 'aria-orientation': 'vertical' as const, 'aria-label': w === 'l' ? 'Resize the files list' : 'Resize the item panel', 'aria-valuemin': LIM[w][0], 'aria-valuemax': LIM[w][1], 'aria-valuenow': w === 'l' ? lw : rw,
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); const x0 = e.clientX, w0 = w === 'l' ? lw : rw, el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); el.classList.add('on');
      const mv = (m: PointerEvent) => sizeTo(w, w === 'l' ? w0 + m.clientX - x0 : w0 - (m.clientX - x0)); const up = () => { el.classList.remove('on'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); },
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); const d = (e.key === 'ArrowRight' ? 16 : -16) * (w === 'l' ? 1 : -1); sizeTo(w, (w === 'l' ? lw : rw) + d); },
    onDoubleClick: () => sizeTo(w, w === 'l' ? 272 : 460) });
  const [rq, setRq] = useState(''), [openReview, setOpenReview] = useState(true), [cond, setCond] = useState(false), [askDel, setAskDel] = useState('');
  type Form = ReturnType<typeof defaultsOf>;
  // The panel's fields belong to one item (`key`), so switching items never shows the last item's values.
  const [form, setForm] = useState<{ key: string; v: Form } | null>(null), curId = (IT(sel) && !c.dis[sel] ? sel : (needIds[0] ?? order.find(id => !c.dis[id]))) ?? 0;
  useEffect(() => { const it = IT(curId); setForm(it ? { key: c.id + ':' + curId, v: defaultsOf(c, it) } : null); setCond(false); }, [curId, c.id, c.conf[curId], c.edits?.[curId]]);
  const fallback = IT(curId) ? defaultsOf(c, IT(curId)!) : null, formV = form?.key === c.id + ':' + curId ? form.v : fallback;
  const setF = (p: Partial<Form>) => { const key = c.id + ':' + curId; setForm(o => ({ key, v: { ...(o?.key === key ? o.v : fallback)!, ...p } })); };
  const enter = (id: number) => (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); finish(id); } };
  const pickSide = (id: number, j: number) => { const it = IT(id); if (!it?.conf) return; upd(x => ({ ...x, pick: { ...x.pick, [id]: j } })); set({ sel: id }); setF({ value: it.conf[j].v }); };
  // Done: save what's in the panel and move the item to the lower group.
  const finish = (id: number) => {
    const it = IT(id), f = id === curId ? formV : (it ? defaultsOf(c, it) : null); if (!it || !f || c.dis[id]) return;
    if (it.conf && it.ai !== undefined && c.conf[id] === undefined && c.pick[id] === undefined && f.value === it.value) return say('Pick the right reading first: press 1 or 2.');
    const v = f.value.trim(); if (!v && eff(it) === 'r') { document.getElementById('f-value')?.focus(); return say('Enter what the contract says first.'); }
    const base = { type: typeOf(it), dateKind: dateKindOf(it), date: it.due, who: it.who }, ed: Edits = { type: f.type, dateKind: f.dateKind, date: f.date, who: f.who, trigger: f.trigger, condition: f.condition, action: f.action, quote: f.quote && f.quote !== it.quote ? f.quote : undefined };
    const picked = it.conf && c.pick[id] !== undefined ? it.conf[c.pick[id]].v : it.value;
    const changed = v !== picked || (ed.quote ?? '') !== (c.edits?.[id]?.quote ?? '') || (Object.keys(base) as (keyof typeof base)[]).some(k => base[k] !== ed[k]) || !!(f.trigger || f.condition || f.action) && JSON.stringify([f.trigger, f.condition, f.action]) !== JSON.stringify([c.edits?.[id]?.trigger, c.edits?.[id]?.condition, c.edits?.[id]?.action]);
    const nc = { ...c, conf: { ...c.conf, [id]: { v: v || it.value, how: (changed ? 'edited' : 'confirmed') as 'edited' | 'confirmed' } } }, left = order.filter(x => need(x, nc)), next = left[0] ?? id;
    upd(x => ({ ...x, conf: nc.conf, edits: { ...x.edits, [id]: ed }, hist: log(x, id, changed ? `You changed it (${v || it.value})` : 'You confirmed ' + v) }));
    set({ sel: next }); say(left.length ? `Done. ${left.length} left to review.` : 'All reviewed. You can add your dates to a calendar now.');
  };

  const trace = (id: number, _q?: string) => requestAnimationFrame(() => document.getElementById('row' + id)?.scrollIntoView({ block: 'nearest' }));
  const select = (id: number, cid?: string) => { if (cid && cid !== c.id) setActive(cid); set({ sel: id, edit: null, view: 'doc' }); setTimeout(() => trace(id), 30); };
  const hover = (id: number, qid = '') => { const k = id + ':' + qid; if (hk.current !== k) { hk.current = k; set({ hov: id, hq: qid }); trace(id, qid || undefined); } };
  const log = (x: Contract, id: number, t: string) => ({ ...x.hist, [id]: [...(x.hist[id] || []), `${stamp()} · ${t}`] });

  const startEdit = (id: number) => { set({ sel: id }); setTimeout(() => document.getElementById('f-value')?.focus(), 40); };
  const confirm = (id: number) => finish(id);
  const dismiss = (id: number) => { upd(x => ({ ...x, dis: { ...x.dis, [id]: true }, hist: log(x, id, 'You dismissed it') })); set({ sel: order.find(x => x !== id && need(x)) ?? order.find(x => x !== id && !c.dis[x]) ?? 0 }); say('Dismissed. It stays out of your calendar.', () => { upd(x => { const d = { ...x.dis }; delete d[id]; return { ...x, dis: d }; }); setToast(null); }); };
  const acceptAll = () => { const n = order.filter(id => eff(IT(id)!) === 'g' && !c.dis[id]).length; if (n) upd(x => ({ ...x, accepted: true })); say(n ? `Confirmed the ${n} items both checks agree on.` : 'No items have two agreeing checks yet. Confirm each one yourself, or turn on On-device AI.'); };
  const allLeft = cs.reduce((n, x) => n + x.items.filter(i => isNeed(x, i.id)).length, 0);
  const openCal = () => { if (focus) return say('Calendar is hidden in testing mode.'); if (needIds.length) return say(`Check ${needIds.length} more first. Dates go to your calendar after review.`); if (!calEvents([c]).length) return say('This contract has no dated items to add.'); set({ panel: 'cal', pop: '' }); };
  const openCmd = (q = '') => { set({ cmd: true, q, ci: 0, pop: '' }); setTimeout(() => document.getElementById('cmdin')?.focus(), 30); };
  const exportCsv = () => { set({ pop: '' }); download('ContraClear.csv', toCsv(cs), 'text/csv'); say(`CSV saved: ${cs.reduce((n, x) => n + x.items.length, 0)} items with quotes and pages.`); };
  const eng = db.settings.eng;
  // Switching engines re-checks what hasn't been reviewed yet, across every contract. It is instant and local.
  const pickEngine = (e: 'rules' | 'device' | 'llm' | 'cloud') => {
    if (e === 'cloud') return set({ pop: '', panel: 'cloud' });
    if (e === 'llm') return set({ pop: '', panel: 'llm' });
    set({ pop: '', sel: 0 }); if (e === eng) return;
    let agreed = 0, differ = 0; const next = cs.map(x0 => { const x = clearSecond(x0); if (e === 'rules') return x; const o = secondCheck(x); agreed += o.agreed; differ += o.differ; return o.contract; });
    setDb(d => ({ ...d, contracts: next, settings: { ...d.settings, eng: e } }));
    say(e === 'rules' ? 'Rules only. Every unreviewed item now waits for your check.' : agreed + differ ? `On-device AI checked ${agreed + differ} items here. Both checks agree on ${agreed}; ${differ} ${differ === 1 ? 'needs' : 'need'} you. Nothing left this device.` : 'On-device AI is on. Nothing leaves this device.');
  };

  // Search: keyword across every contract's wording and items.
  const results = useMemo(() => {
    const q = s.q.trim().toLowerCase(); if (q.length < 2 || !s.cmd) return [];
    const out: { cid: string; cn: string; page: number; x: string; sum: string; id: number; soon: boolean }[] = [];
    for (const x of cs) { if (s.fl.c && x.id !== c.id) continue; for (const p of x.pages) for (const pa of p.paras) { const full = paraText(pa); const it = x.items.find(i => pa.segs.some(sg => sg.q === i.id && (sg.x.toLowerCase().includes(q) || i.sentence.toLowerCase().includes(q)))) || (full.toLowerCase().includes(q) ? x.items.find(i => pa.segs.some(sg => sg.q === i.id)) : undefined); if (!full.toLowerCase().includes(q) && !it) continue; out.push({ cid: x.id, cn: x.name, page: p.n, x: full.length > 220 ? full.slice(0, 220) + '…' : full, sum: it ? it.sentence : `Wording on ${x.lines ? 'line' : 'page'} ${p.n} of ${p.file}`, id: it ? it.id : 0, soon: !!it?.cal }); } }
    return out.filter(r => !s.fl.d || r.soon).slice(0, 6);
  }, [s.q, s.cmd, s.fl, cs, c.id]);
  const cmdList = () => {
    const q = s.q.trim().toLowerCase();
    const A: [string, string, () => void][] = [['Add files', '', onAdd], ['Confirm the selected item', '↵', () => confirm(sel)], ['Edit the selected item', 'E', () => startEdit(sel)], ['Confirm all items both checks agree on', '⇧↵', acceptAll], ['Add dates to my calendar', 'C', openCal], ['Export: CSV', '', exportCsv], ['Export: calendar file (.ics)', '', openCal], ['Export: encrypted vault file, or import one', '', () => set({ panel: 'share' })], ['Engine: Rules only (free)', '', () => pickEngine('rules')], ['Engine: On-device AI model, Qwen3.5 4B (free)', '', () => pickEngine('llm')], ['Engine: Quick check, no download (free)', '', () => pickEngine('device')], ['Engine: Cloud AI with your own key (pennies)', '', () => pickEngine('cloud')], ['Next 30 days', '', () => set({ view: 'home' })], ['Portfolio at a glance', '', () => set({ panel: 'portfolio' })], ['Settings', '', () => set({ panel: 'settings' })], ['What happens to my files?', '', () => set({ panel: 'files' })], ['Lock vault', '', onLock]];
    if (!cs.some(x => x.sample)) A.push(['Open the sample contract', '', onSample]);
    if (focus) for (const t of ['Add dates to my calendar', 'Export: calendar file (.ics)', 'Next 30 days', 'Portfolio at a glance', 'Settings', 'Lock vault']) { const i = A.findIndex(a => a[0] === t); if (i >= 0) A.splice(i, 1); }
    const L = (q ? A.filter(a => a[0].toLowerCase().includes(q)) : A).map(a => ({ t: a[0], k: a[1], run: a[2] }));
    const m = q.match(/^(?:p|page)?\s*\.?\s*(\d{1,3})$/); if (m && canPreview(c) && +m[1] >= 1 && +m[1] <= c.pages.length) L.unshift({ t: 'Open the file at page ' + m[1], k: '', run: () => setPv({ page: +m[1], quote: '' }) });
    return L;
  };
  const L = s.cmd ? cmdList() : [];
  const rows = [...results.map(r => ({ run: () => { rememberQ(); if (r.cid !== c.id) setActive(r.cid); if (r.id) select(r.id, r.cid); else { set({ view: 'doc' }); const x = cs.find(y => y.id === r.cid); if (x && canPreview(x)) setPv({ page: r.page, quote: '' }); } } })), ...L];
  const rememberQ = () => { const q = s.q.trim(); if (q.length > 1) setDb(d => ({ ...d, recent: [q, ...d.recent.filter(x => x !== q)].slice(0, 3) })); };
  const ci = Math.min(s.ci, Math.max(0, rows.length - 1));
  const runRow = (i: number) => { const a = rows[i]; set({ cmd: false }); a?.run(); };

  const key = useRef<(e: KeyboardEvent) => void>(() => { });
  key.current = e => {
    const k = e.key, mod = e.metaKey || e.ctrlKey, t = e.target as HTMLElement, tag = t?.tagName || '';
    if (mod && (k === 'k' || k === 'K')) { e.preventDefault(); s.cmd ? set({ cmd: false }) : openCmd(); return; }
    if (k === 'Escape') { if (s.cmd || s.pop || s.panel || s.edit || s.track || s.sheet || s.find) { e.preventDefault(); set({ cmd: false, pop: '', panel: '', edit: null, track: null, sheet: false, find: false }); } return; }
    if (s.cmd) { if (k === 'ArrowDown') { e.preventDefault(); set({ ci: Math.min(rows.length - 1, ci + 1) }); } else if (k === 'ArrowUp') { e.preventDefault(); set({ ci: Math.max(0, ci - 1) }); } else if (k === 'Enter') { e.preventDefault(); runRow(ci); } return; }
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || s.panel || s.track || mod || e.altKey || s.view !== 'doc') return;
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); const o = nav(); let i = o.indexOf(sel); i = k === 'ArrowDown' ? Math.min(o.length - 1, i + 1) : Math.max(0, i - 1); if (o.length) select(o[Math.max(0, i)]); return; }
    if ((tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') && (k === 'Enter' || k === ' ')) return;
    if (k === 'Enter' && e.shiftKey) { e.preventDefault(); acceptAll(); return; }
    if (k === 'Enter') { e.preventDefault(); confirm(sel); return; }
    if (k === 'e' || k === 'E') { e.preventDefault(); startEdit(sel); return; }
    if (k === 'c' || k === 'C') { e.preventDefault(); openCal(); return; }
    const it = IT(sel); if ((k === '1' || k === '2') && it?.conf && it.ai !== undefined && c.conf[sel] === undefined) { pickSide(sel, +k - 1); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => key.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  useEffect(() => { if (s.view === 'doc' && sel) trace(sel); }, [c.id, s.view]);

  const cur = curId;
  const agreedN = doneIds.filter(id => c.conf[id] === undefined).length, ready = needIds.length === 0;
  const st = useMemo(() => strip(s.view === 'doc' ? [c] : cs), [cs, c, s.view]);
  const act = s.hov || sel;
  const ql = rq.trim().toLowerCase(), hit = (id: number) => { if (ql.length < 2) return true; const it = IT(id)!; return [it.sentence, it.quote, it.ref, it.value, refOf(c, it)].some(t => t.toLowerCase().includes(ql)); };
  const row = (id: number) => { const it = IT(id)!, on = cur === id, sec = sectionOf(it, c), art = articleOf(c, sec), k = c.conf[id] ? 'g' : eff(it);
    return <button key={id} id={'row' + id} className={on ? 'rvr on' : 'rvr'} aria-current={on || undefined} onClick={() => select(id)}>
      <span className={on ? 'dot on' : 'dot'} aria-hidden /><span className="rvt"><b>{it.sentence}</b>{(art || sec) && <span className="faint num"> ({[art, sec ? '§' + sec : ''].filter(Boolean).join(' · ')})</span>}</span>
      <span className="rvk"><KIcon k={k} size={16} /><span className="vh">{c.conf[id] ? (c.conf[id].how === 'edited' ? 'Edited by you' : 'Confirmed by you') : COL[k][2]}</span></span></button>; };
  const detail = (id: number) => {
    const it = IT(id)!, cf = c.conf[id], user = cf !== undefined, pk = c.pick[id], isConf = !!it.conf && it.ai !== undefined && !user, hist = c.hist[id] || [], cl = clauseOf(c, it), f = formV!;
    const qq = f.quote || it.quote, qa = cl.text.indexOf(qq);
    return <article className="rvx" aria-labelledby={'h' + id}>
      <Chip k={eff(it)} user={user ? (cf.how === 'edited' ? 'Edited by you' : 'Confirmed by you') : undefined} />
      <h2 id={'h' + id}>{it.sentence}</h2>
      {canPreview(c) ? <button className="ref num" onClick={() => setPv({ page: it.page, quote: qq })} title="Open the file at this clause">{refOf(c, it)}</button> : <span className="faint num">{refOf(c, it)}</span>}
      <blockquote className="qt">“{qa >= 0 ? <QuoteMarks text={cl.text} a={qa} b={qa + qq.length} onChange={(a, b) => setF({ quote: cl.text.slice(a, b) })} /> : cl.text}”</blockquote>
      {f.quote && f.quote !== it.quote && <button className="lk" style={{ alignSelf: 'flex-start', marginTop: -8 }} onClick={() => setF({ quote: it.quote })}>Reset the quote</button>}
      {isConf && <div className="side" role="radiogroup" aria-label="The two checks disagree. Pick one.">{it.conf!.map((d, j) => <button key={j} className="sd" role="radio" aria-checked={pk === j} style={{ borderColor: pk === j ? '#111' : '#E3E3E3' }} onClick={() => pickSide(id, j)}><span className="faint" style={{ fontSize: 14 }}><kbd>{j + 1}</kbd> {d.by}</span><span className="v num">{d.v}</span><q>{d.quote}</q><span className="num" style={{ fontSize: 14, fontWeight: 600 }}>{d.ref} · {d.note}</span><span style={{ fontSize: 14, fontWeight: 600, textDecoration: 'underline' }}>{pk === j ? 'Chosen' : 'Use this'}</span></button>)}</div>}
      <div className="rvf">
        <label htmlFor="f-type">Type</label><select id="f-type" value={f.type} onChange={e => setF({ type: e.target.value })}>{[...new Set([f.type, ...TYPE_OPTIONS])].map(t => <option key={t}>{t}</option>)}</select>
        <label htmlFor="f-date">Date</label><div className="rvdate"><select aria-label="Kind of date" value={f.dateKind} onChange={e => { const dk = e.target.value as DateKind, it = IT(id)!; setF(dk === 'Conditional' && !f.trigger && !f.condition && !f.action ? { dateKind: dk, ...splitCondition(it.quote) } : { dateKind: dk }); }}><option value="Due">Due</option><option value="Renewal">Renewal</option><option value="Conditional">Conditional</option></select><input id="f-date" value={f.date} onChange={e => setF({ date: e.target.value })} placeholder="For example, March 31, 2027" onKeyDown={enter(id)} /></div>
        {f.dateKind === 'Conditional' && <><span className="faint" style={{ fontSize: 14 }}>Breakdown</span><div className="rvcond"><dl>{(['trigger', 'condition', 'action'] as const).map(k => <Fragment key={k}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd className={f[k] ? '' : 'faint'}>{f[k] || 'Not stated'}</dd></Fragment>)}</dl><button className="b" onClick={() => setCond(true)}>Trigger, condition, action</button></div></>}
        <label htmlFor="f-value">{it.kind === 'money' ? 'Amount' : 'What'}</label><input id="f-value" value={f.value} onChange={e => setF({ value: e.target.value })} placeholder={eff(it) === 'r' ? 'Enter what the contract says' : ''} onKeyDown={enter(id)} />
        <label htmlFor="f-who">Who</label><input id="f-who" value={f.who} onChange={e => setF({ who: e.target.value })} onKeyDown={enter(id)} />
      </div>
      {it.formula && <><button className="ref" aria-expanded={s.formula === id} onClick={() => set({ formula: s.formula === id ? 0 : id })} style={{ alignSelf: 'flex-start', minHeight: 32 }}>{s.formula === id ? 'Hide how' : 'How was this worked out?'}</button>{s.formula === id && <><ol className="fx num">{it.formula.map((t, j) => <li key={j}>{t}</li>)}</ol><Nla>Computed date. Not legal advice. Check the clause before you rely on it.</Nla></>}</>}
      <div className="acts"><button className="b pri" onClick={() => finish(id)}>Done</button><button className="lk" onClick={() => dismiss(id)}>Dismiss</button></div>
      {hist.length > 0 && <details><summary className="faint" style={{ cursor: 'pointer', minHeight: 32, fontSize: 14 }}>History ({hist.length})</summary><ul className="hist">{hist.map((h, j) => <li key={j}>{h}</li>)}</ul></details>}
      {cond && <CondPopup clause={cl.text} init={{ trigger: f.trigger ?? '', condition: f.condition ?? '', action: f.action ?? '' }} onCancel={() => setCond(false)} onSave={p => { setF(p); setCond(false); }} />}
    </article>;
  };
  // Library
  const lib = cs.map(x => ({ ...x, cp: db.cpo[x.id] || x.cp })), uniq = (k: 'cp' | 'type' | 'year' | 'src') => [...new Set(lib.map(x => x[k]))];
  const nk = s.node, flt = (x: Contract) => nk === 'all' || (nk.startsWith('cp:') && x.cp === nk.slice(3)) || (nk.startsWith('type:') && x.type === nk.slice(5)) || (nk.startsWith('year:') && x.year === nk.slice(5)) || (nk.startsWith('src:') && x.src === nk.slice(4));
  const node = (key: string, label: string, n: number | string, ind = false, icon?: React.ReactNode) => <button key={key} className={(s.view === 'list' && nk === key) || (key === 'home' && s.view === 'home') ? 'tn on' : 'tn'} style={{ paddingLeft: ind ? 28 : 8 }} aria-current={(s.view === 'list' && nk === key) || (key === 'home' && s.view === 'home') ? 'page' : undefined}
    onClick={() => key === 'home' ? set({ view: 'home', sheet: false }) : key === 'portfolio' ? set({ panel: 'portfolio' }) : set({ view: 'list', node: key, sheet: false })}
    onDragOver={e => { if (key.startsWith('cp:')) e.preventDefault(); }} onDrop={e => { e.preventDefault(); const id = s.drag, x = cs.find(y => y.id === id); if (!x || !key.startsWith('cp:')) return; const prev = db.cpo[id]; setDb(d => ({ ...d, cpo: { ...d.cpo, [id]: key.slice(3) } })); set({ drag: '' }); say(`Remembered. ${x.name} now shows under ${key.slice(3)}.`, () => { setDb(d => { const o = { ...d.cpo }; if (prev) o[id] = prev; else delete o[id]; return { ...d, cpo: o }; }); setToast(null); }); }}><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>{icon}{label}</span><span className="num">{n}</span></button>;
  const dupOf = lib.find((x, i) => !s.merged[x.id] && lib.findIndex(y => y.name === x.name && y.cp === x.cp && y.pages.length === x.pages.length) < i);
  const n30 = useMemo(() => next30(cs), [cs]);
  // Remove a file: its items and kept clauses go. The app shows Undo, which survives even when this was the last file.
  const removeContract = (id: string) => { const rest = cs.filter(y => y.id !== id); if (id === c.id && rest[0]) setActive(rest[0].id); onRemove(id); };
  const open = (id: string) => { setActive(id); set({ view: 'doc', sel: 0, panel: '' }); };

  return <div className="ws">
    <header className="top">
      <span className="wm">ContraClear</span><span className="ttl">{s.view === 'doc' ? c.name : s.view === 'home' ? 'Next 30 days' : 'Library'}</span>
      <div className="tr">
        <button className="ib" onClick={() => openCmd()} aria-label="Search all contracts or run a command (Control or Command K)" title="Search (⌘K)"><Search size={20} aria-hidden /></button>
        <button className="b" onClick={() => set({ pop: s.pop === 'exp' ? '' : 'exp' })} aria-haspopup="true" aria-expanded={s.pop === 'exp'}><Download size={18} aria-hidden />Export</button>
        {s.pop === 'exp' && <div className="pop" role="menu" aria-label="Export">
          <button className="opt" role="menuitem" onClick={exportCsv}><FileText size={20} aria-hidden /><div><b>CSV</b><span>Every item with its quote and page. Opens in Excel or Sheets.</span></div></button>
          <button className="opt" role="menuitem" onClick={openCal}><Calendar size={20} aria-hidden /><div><b>Calendar file (.ics)</b><span>Confirmed dates only, with a preview first.</span></div></button>
          <button className="opt" role="menuitem" onClick={() => set({ pop: '', panel: 'share' })}><KeyRound size={20} aria-hidden /><div><b>Encrypted vault file</b><span>To share with a teammate, or to import one. Send the share code separately.</span></div></button>
          <button className="opt" role="menuitem" onClick={() => { set({ pop: '' }); say('Google Sheets and the handover pack need Google, which isn’t connected on this copy yet. CSV has the same rows.'); }}><FileSpreadsheet size={20} aria-hidden /><div><b>Google Sheets and handover pack</b><span>Not connected on this copy yet. Use CSV for now.</span></div></button>
        </div>}
        {!focus && <button className="ib" onClick={onLock} aria-label="Lock vault" title="Lock vault"><Lock size={20} aria-hidden /></button>}
        {!focus && <button className="ib" onClick={() => set({ panel: 'settings', pop: '' })} aria-label="Settings" title="Settings"><Cog size={20} aria-hidden /></button>}
      </div>
    </header>
    {!focus && <>
    <section className="tls" aria-label="Next 90 days">
      <div className="tsum"><span className="faint">Next 90 days{s.view === 'doc' ? '' : ' · all contracts'}</span><br /><b className="num">{st.total} due</b><br /><span className="num">{st.payDays} {st.payDays === 1 ? 'payment day' : 'payment days'}{st.cancel ? ` · cancel by ${st.cancel}` : ''}</span></div>
      <div className="track"><div className="ln" /><span className="today">Today</span>
        {st.marks.map(m => <button key={m.key} className={`mk ${m.up ? 'up' : 'dn'}${act === m.id && c.id === m.cid ? ' on' : ''}`} style={{ left: m.l }} onClick={() => select(m.id, m.cid)} onMouseEnter={() => m.cid === c.id && s.view === 'doc' && hover(m.id)} aria-label={`${m.d}, ${m.a}. ${m.tip}`}><span className="tk" /><span className="num">{m.d}</span><b className="num">{m.a}{m.warn && <TriangleAlert size={14} color={COL.y[0]} aria-hidden />}</b><span className="tip">{m.tip}</span></button>)}
      </div>
    </section>
    </>}
    <div className="main" style={{ ['--lw' as any]: lw + 'px', ['--rw' as any]: rw + 'px' }}>
      <div className="rsz" style={{ left: lw - 5 }} {...sizer('l')} />
      {s.view === 'doc' && <section className="rv" aria-label="Review">
        <div className="rvl">
          <div className="rvsearch"><Search size={18} aria-hidden /><label htmlFor="rvq" className="vh">Search items</label><input id="rvq" value={rq} onChange={e => setRq(e.target.value)} placeholder="Search" autoComplete="off" /></div>
          {needIds.length > 0 && <section aria-labelledby="frh"><button className="rvgh" id="frh" aria-expanded={openReview} onClick={() => setOpenReview(!openReview)}><span>For Review</span><span className="num faint">{needIds.length}</span><ChevronDown size={18} aria-hidden style={{ transform: openReview ? 'none' : 'rotate(-90deg)' }} /></button>
            {openReview && <div className="rvrows">{needIds.filter(hit).map(row)}</div>}</section>}
          {needIds.length === 0 && <p className="mute" style={{ margin: '4px 12px' }}>{c.items.length ? 'Nothing left to review.' : 'No amounts, dates or deadlines found. Open the file and select wording to add it.'}</p>}
          {doneIds.length > 0 && <div className="rvrows rvdone" aria-label="Done">{doneIds.filter(hit).map(row)}</div>}
          {!c.accepted && agreedN > 0 && <button className="b" style={{ justifySelf: 'start' }} onClick={acceptAll}>Confirm all both checks agree on <kbd>⇧↵</kbd></button>}
          {c.tracked.length > 0 && <section className="sec"><div className="sech"><h2>Tracked by you</h2></div>{c.tracked.map(t => <div className="it" key={t.id} style={{ borderStyle: 'dashed', cursor: 'default' }}><span className="chip" style={{ borderColor: '#111', borderStyle: 'dashed', alignSelf: 'flex-start' }}><TextSelect size={16} aria-hidden />{t.kind} · tracked by you</span><b>{t.title}</b><span className="mute num">{t.who} · reminder {t.rem} · p. {t.page}</span></div>)}</section>}
          <section className="sec" aria-label="Not found in this contract">
            {c.nf.length > 0 && <button className="line" onClick={() => set({ showNF: !s.showNF })} aria-expanded={s.showNF}><SearchX size={20} aria-hidden /><span style={{ flex: 1 }}>Not found in this contract: {c.nf.length}</span><span className="faint">{s.showNF ? 'Hide' : 'Show'}</span></button>}
            {s.showNF && <div style={{ display: 'grid', gap: 12 }}>{c.nf.map(n => <div key={n.t} style={{ padding: '4px 12px', display: 'grid', gap: 6 }}><b style={{ fontWeight: 600 }}>{n.t}</b><span className="mute">{n.d}</span><div className="acts">{canPreview(c) && <button className="b" onClick={() => { setPv({ page: 1, quote: '' }); say('Select the wording, then choose Date, $ or Other.'); }}><Plus size={18} aria-hidden />Add it from the file</button>}<button className="b q" onClick={() => openCmd(n.s)}>Search “{n.s}”</button></div></div>)}</div>}
          </section>
          {disIds.length > 0 && <section className="sec"><div className="sech"><h2>Dismissed</h2></div>{disIds.map(id => <div key={id} className="row" style={{ gridTemplateColumns: '1fr auto', cursor: 'default' }}><s className="mute">{IT(id)!.sentence}</s><button className="b q" onClick={() => upd(x => { const d = { ...x.dis }; delete d[id]; return { ...x, dis: d }; })}>Restore</button></div>)}</section>}
          {eng !== 'llm' && <div style={{ display: 'grid', gap: 6 }}><button className="b" onClick={() => pickEngine('llm')} style={{ justifySelf: 'start', borderRadius: 999 }}><Sparkles size={18} aria-hidden />Check with the on-device AI</button><span className="faint" style={{ fontSize: 14 }}>Reads renewals, conditions and tricky dates. Free, {MODEL_GB} GB once, nothing sent.</span></div>}
          {!focus && (ready && calEvents([c]).length > 0 ? <div style={{ display: 'grid', gap: 8 }}><button className="b" onClick={openCal}><CalendarPlus size={20} aria-hidden />Add dates to my calendar <kbd>C</kbd></button><Nla /></div> : !ready ? <span className="faint num" style={{ fontSize: 14 }}>Review {needIds.length} more to add your dates to a calendar.</span> : null)}
          <span className="faint" style={{ fontSize: 14 }}>↑ ↓ move · ↵ done · E edit · ⌘K search</span>
        </div>
        <div className="rsz" style={{ right: rw - 5 }} {...sizer('r')} />
        <div className="rvd" aria-live="polite">{cur ? detail(cur) : <p className="mute">Select an item to review it.</p>}</div>
      </section>}
      {s.view === 'list' && <section className="docw lvw" style={{ overflow: 'auto', gridColumn: '2 / 4' }} aria-label="Library list"><div className="lv">
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 500 }}>{nk === 'all' ? 'All contracts' : nk.split(':')[1]}</h1>
        {dupOf && <div className="bn"><Copy size={20} aria-hidden /><span style={{ flex: 1 }}>Same contract found in two places: <b>{dupOf.name}</b>.</span><button className="b" onClick={() => { setDb(d => ({ ...d, contracts: d.contracts.filter(x => x.id !== dupOf.id) })); if (active === dupOf.id) setActive(cs.find(x => x.id !== dupOf.id)!.id); say('Merged. One copy kept.'); }}>Merge</button><button className="b q" onClick={() => set({ merged: { ...s.merged, [dupOf.id]: true } })}>Keep both</button></div>}
        <table className="lt"><thead><tr><th>Name</th><th>Counterparty</th><th>Type</th><th>Next deadline</th><th>Status</th></tr></thead><tbody>
          {lib.filter(flt).map(x => { const z = status(x); return <tr className="r" key={x.id} draggable onDragStart={() => set({ drag: x.id })} onClick={() => open(x.id)} onKeyDown={e => e.key === 'Enter' && open(x.id)} tabIndex={0}><td><b style={{ fontWeight: 600 }}>{x.name}</b>{x.sample && <span className="faint" style={{ display: 'block', fontSize: 14 }}>Sample contract</span>}</td><td>{x.cp}</td><td>{x.type}</td><td className="num">{z.next}</td><td><Chip k={z.k} label={z.label} /></td></tr>; })}
        </tbody></table>
        {lib.filter(flt).length === 1 && <div className="faint">One contract here. Drop more anywhere to add them.</div>}{lib.filter(flt).length === 0 && <div className="faint">Nothing here yet.</div>}
        <div className="faint" style={{ fontSize: 14 }}>Sorted automatically. Drag a row onto a counterparty on the left to move it.</div>
      </div></section>}
      {s.view === 'home' && <section className="docw lvw" style={{ overflow: 'auto', gridColumn: '2 / 4' }} aria-label="Next 30 days"><div className="hv">
        <button className="cbar" style={{ background: '#fff', cursor: 'pointer', font: 'inherit', textAlign: 'left' }} onClick={onAdd}><Plus size={20} aria-hidden />Drop contracts here, or choose files</button>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 500, letterSpacing: '-0.02em' }}>Next 30 days</h1>
        {n30.length ? <div>{n30.map(n => <button className="n30" key={n.key} onClick={() => select(n.id, n.cid)}><b className="num" style={{ fontSize: 20 }}>{n.d}</b><span><b style={{ fontWeight: 600 }}>{n.t}</b><span className="mute" style={{ display: 'block' }}>{n.c}{n.act && ` · ${n.act}`}</span></span><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><KIcon k={n.k} /><span className="vh">{n.k === 'g' ? 'Checked' : COL[n.k][2]}</span><b className="num" style={{ fontSize: 20 }}>{n.a}</b></span></button>)}</div>
          : <div style={{ padding: '48px 0', fontSize: 20 }}>Nothing needs you in the next 30 days.{allLeft > 0 && <div className="mute" style={{ fontSize: 16, marginTop: 8 }}>{allLeft} {allLeft === 1 ? 'item is' : 'items are'} still waiting for your check.</div>}</div>}
        {db.calPrompt && allLeft === 0 && calEvents(cs).length > 0 && <div className="bn" style={{ borderColor: '#E3E3E3' }}><CalendarDays size={20} aria-hidden /><span style={{ flex: 1 }}>Your dates aren’t in a calendar yet.</span><button className="b" onClick={() => set({ panel: 'cal' })}>Add them</button><button className="b q" onClick={() => setDb(d => ({ ...d, calPrompt: false }))}>Not now</button></div>}
      </div></section>}
      <nav className="list" aria-label="Library">
        <div className="lh"><span>Files</span><span className="num">{cs.length}</span></div>
        <div style={{ display: 'grid', gap: 4 }}>{lib.map(x => { const z = status(x), ext = (x.files[0] || '').split('.').pop()!.toLowerCase(), on = s.view === 'doc' && x.id === c.id; return <div key={x.id} className={on ? 'flrow on' : 'flrow'}><button className="fl" aria-current={on || undefined} onClick={() => open(x.id)}><span className="fi" aria-hidden><FileIcon size={30} strokeWidth={1.3} /><i>{ext === 'pdf' ? 'PDF' : ext === 'docx' ? 'W' : 'TXT'}</i></span><span className="fn2"><span className="nm" title={x.files[0] || x.name}>{x.files[0] || x.name}</span><small><s style={{ background: COL[z.k][0] }} />{z.label.replace('to check', 'to review')}{x.version && x.version > 1 ? ` · version ${x.version}` : ''}</small></span></button><span className="fact">{canPreview(x) && <button className="ib fbtn" aria-label={`Open ${x.files[0] || x.name}`} title="Open the file" onClick={() => { const it = x.id === c.id ? IT(curId) : undefined; open(x.id); setPv({ page: it?.page ?? 1, quote: it ? quoteOf(c, it) : '' }); }}><Eye size={18} aria-hidden /></button>}<button className="ib fbtn" aria-label={`Remove ${x.files[0] || x.name}`} title="Remove" onClick={() => setAskDel(x.id)}><Trash2 size={18} aria-hidden /></button></span></div>; })}</div>
        <button className="fl" style={{ marginTop: 8 }} onClick={onAdd}><span className="fi" aria-hidden><Plus size={22} /></span><span className="fn2">Add files</span></button>
        <div className="fnote"><Lock size={16} aria-hidden /><span>Files stay on this device. <button className="ref" onClick={() => set({ panel: 'files' })}>How it works</button></span></div>
      </nav>
    </div>
    {s.cmd && <div className="ov" onClick={() => set({ cmd: false })}><div className="modal" role="dialog" aria-modal="true" aria-label="Search and commands" onClick={e => e.stopPropagation()}>
      <label htmlFor="cmdin" className="vh">Search all contracts or type a command</label><input id="cmdin" className="cin" value={s.q} onChange={e => set({ q: e.target.value, ci: 0 })} placeholder="Search all contracts, or type a command" autoComplete="off" role="combobox" aria-expanded aria-controls="cmdl" aria-activedescendant={rows.length ? 'cr' + ci : undefined} />
      <div style={{ display: 'flex', gap: 8, padding: '8px 16px', flexWrap: 'wrap' }}>{([['c', `${c.name} only`], ['d', 'Dated items only']] as const).map(([k, t]) => <button key={k} className="chip" style={{ borderColor: s.fl[k] ? '#111' : '#E3E3E3', fontWeight: s.fl[k] ? 600 : 400, background: '#fff', cursor: 'pointer', minHeight: 32, paddingLeft: 10 }} aria-pressed={s.fl[k]} onClick={() => set({ fl: { ...s.fl, [k]: !s.fl[k] }, ci: 0 })}>{t}</button>)}</div>
      {s.q.trim().length < 2 && <div style={{ padding: '4px 20px' }} className="faint">{db.recent.length ? <>Recent: {db.recent.map(r => <button key={r} className="ref" style={{ marginRight: 12, fontWeight: 500 }} onClick={() => set({ q: r, ci: 0 })}>{r}</button>)}</> : 'No recent searches.'}</div>}
      <ul className="cl" id="cmdl" role="listbox" aria-label="Results and commands">
        {results.map((x, i) => <li key={'r' + i} role="option" id={'cr' + i} aria-selected={i === ci}><button className="cr" tabIndex={-1} style={{ background: i === ci ? '#F4F4F4' : '#fff', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }} onClick={() => runRow(i)}><b style={{ fontWeight: 600 }}>{x.sum}</b><span style={{ font: "400 15px/1.5 'Source Serif 4 Variable','Source Serif 4',Georgia,serif", color: '#333' }}>“{x.x}”</span><span className="faint num" style={{ fontSize: 14 }}>{x.cn} · {cs.find(y => y.id === x.cid)?.lines ? 'line' : 'p.'} {x.page}</span></button></li>)}
        {L.map((a, i) => <li key={a.t} role="option" id={'cr' + (i + results.length)} aria-selected={i + results.length === ci}><button className="cr" tabIndex={-1} style={{ background: i + results.length === ci ? '#F4F4F4' : '#fff' }} onClick={() => runRow(i + results.length)}><span>{a.t}</span>{a.k && <kbd>{a.k}</kbd>}</button></li>)}
      </ul>
      {s.q.trim().length >= 2 && results.length === 0 && <div style={{ padding: '12px 20px', display: 'grid', gap: 8 }} role="status"><span>No wording matches “{s.q.trim()}” in {cs.length} {cs.length === 1 ? 'contract' : 'contracts'}.</span><div className="acts"><button className="b" onClick={() => set({ cmd: false, hint: true, view: 'doc' })}>Track this yourself</button>{(s.fl.c || s.fl.d) && <button className="b q" onClick={() => set({ fl: { c: false, d: false } })}>Search more broadly</button>}</div></div>}
      <div style={{ padding: '10px 20px', borderTop: '1px solid #E3E3E3' }} className="faint">↑ ↓ move · ↵ open · Esc close · keyword search, on this device</div>
    </div></div>}
    {s.panel === 'cal' && <CalendarPanel cs={s.view === 'doc' ? [c] : cs} rem={db.settings.rem} onClose={() => set({ panel: '' })} say={say} />}
    {s.panel === 'portfolio' && <PortfolioPanel cs={lib} onClose={() => set({ panel: '' })} onOpen={open} />}
    {s.panel === 'settings' && <SettingsPanel s={db.settings} set={p => setDb(d => ({ ...d, settings: { ...d.settings, ...p } }))} onClose={() => set({ panel: '' })} onEngine={() => set({ panel: '', pop: 'eng' })} onSignOut={onSignOut} onDelete={() => { set({ panel: '' }); onDelete(); }} />}
    {s.panel === 'files' && <FilesPanel onClose={() => set({ panel: '' })} />}
    {s.panel === 'cloud' && <EnginePanel onClose={() => set({ panel: '' })} />}
    {s.panel === 'llm' && <LlmPanel cs={cs} prov={db.settings.prov} onClose={() => set({ panel: '' })} onDone={(next, msg) => { setDb(d => ({ ...d, contracts: d.contracts.map(x => next.find(y => y.id === x.id) || x), settings: { ...d.settings, eng: 'llm' } })); set({ panel: '', sel: 0 }); say(msg); }} />}
    {s.panel === 'share' && <SharePanel onClose={() => set({ panel: '' })} say={say} onImport={(d, mode) => { setDb(o => mode === 'replace' ? d : { ...o, contracts: [...o.contracts, ...d.contracts.filter(x => !o.contracts.some(y => y.id === x.id))] }); if (mode === 'replace' && d.contracts[0]) setActive(d.contracts[0].id); say(mode === 'replace' ? 'Vault replaced with the file.' : 'Merged. Contracts already here were kept as they are.'); }} />}
    {pv && <DocViewer c={c} file={fileFor(c.id)} page={pv.page} quote={pv.quote} onClose={() => setPv(null)} onFile={f => { onFile(c.id, f); bump(n => n + 1); }} onAdd={p => { const { contract, id } = addPicked(c, p.kind, p.text, p.page); upd(() => contract); set({ sel: id }); setOpenReview(true); say('Added to For Review.'); }} />}
    {askDel && (() => { const x = cs.find(y => y.id === askDel); if (!x) return null; const nm = x.files[0] || x.name; return <Modal label={`Remove ${nm}?`} onClose={() => setAskDel('')} style={{ maxWidth: 460 }}><h2 className="ph" style={{ margin: 0, fontSize: 22 }}>Remove this file?</h2><p className="pp" style={{ margin: 0, overflowWrap: 'anywhere' }}><b>{nm}</b> and its {x.items.length} {x.items.length === 1 ? 'item' : 'items'} will be removed from this device. You can undo for a few seconds.</p><div className="acts"><button className="b pri" onClick={() => { setAskDel(''); removeContract(x.id); }}>Remove</button><button className="b q" onClick={() => setAskDel('')}>Cancel</button></div></Modal>; })()}
    {toast && <div className="toast" role="status">{toast.m}{toast.undo && <button onClick={toast.undo} style={{ marginLeft: 12, background: 'none', border: 0, color: '#fff', textDecoration: 'underline', cursor: 'pointer', fontWeight: 600, minHeight: 32 }}>Undo</button>}</div>}
  </div>;
}
