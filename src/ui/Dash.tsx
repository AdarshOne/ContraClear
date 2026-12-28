// The main screen, per CONTRACLEAR-HANDOFF.md: sidebar (views + files), clause list / timeline / triggers, inspector.
// Derivations live in src/lib/clauses.ts; this file is layout and wiring.
import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, ChevronUp, Files, Download, FileText, Info, Pencil, Plus, Repeat, Trash2, TriangleAlert, Upload, X, Zap, Check, Search, Calendar, KeyRound, RotateCcw } from 'lucide-react';
import type { Contract, Db, Edits } from '../lib/types';
import { isNeed } from '../lib/types';
import { KIND, TYPES, TYPEDEF, everyOf, base, bySegment, counts, dueOf, dayDiff, full, groupList, hay, inView, nextReview, rel, short, sorted, timeline, toClauses, trigDue, trigDueText, triggerGroups, addIso, type Clause, type CType, type View } from '../lib/clauses';
import { addPicked, clauseOf, quoteOf } from '../lib/itemview';
import { iso as isoOf, today as todayD } from '../lib/dates';
import { download, toCsv, calEvents } from '../lib/exporters';
import { clearSecond, secondCheck } from '../lib/second';
import { Account } from './Account';
import { DocViewer } from './DocViewer';
import { GlinerPanel } from './GlinerPanel';
import { LlmPanel } from './LlmPanel';
import { Logo } from './Logo';
import { leaveUpdates, onList } from '../lib/updates';
import { Modal } from './kit';
import { Divider, FileName, MenuBox } from './menu';
import { CalendarPanel, EnginePanel, FilesPanel, SharePanel } from './Panels';
import '../styles/dash.css';

interface Props { db: Db; setDb: (f: (d: Db) => Db) => void; active: string; setActive: (id: string) => void; fileFor: (id: string) => File | undefined; onFile: (id: string, f: File) => void; onRemove: (id: string) => void; focus?: boolean; startHome?: boolean; onAdd: () => void; onLock: () => void; onSample: () => void; onDelete: () => void; onSignOut: () => void; onTutorial: () => void }
const store = { get: <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set: (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const MAC = /Mac|iPhone|iPad/.test(navigator.platform), MOD = MAC ? '⌘' : 'Ctrl ';
const Warn = () => <TriangleAlert className="d-warn" size={16} strokeWidth={2} role="img" aria-label="Needs review" />;
const INK = { pdf: '#c62828', docx: '#1f5fbf', txt: '#5b5b57' }, TAG = { pdf: 'PDF', docx: 'W', txt: 'TXT' };
function FileGlyph({ ext }: { ext: Clause['ext'] }) {
  return <span className="d-fg" aria-hidden><svg width="26" height="32" viewBox="0 0 26 32" fill="none" stroke={INK[ext]} strokeWidth="1.5" strokeLinejoin="round"><path d="M4 1.5h12L23.5 9v19.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-25a2 2 0 0 1 2-2z" fill="#fff" /><path d="M16 1.5V9h7.5" /></svg><span style={{ color: INK[ext], fontSize: ext === 'docx' ? 12 : 8 }}>{TAG[ext]}</span></span>;
}
const Row = memo(function Row({ c, idx, sel, showFile, nick, onPick, onOpen, onMenu }: { c: Clause; idx: number; sel: boolean; showFile: boolean; nick: string; onPick: (k: string) => void; onOpen: (k: string) => void; onMenu: (k: string, x: number, y: number) => void }) {
  return <tr className={'d-row' + (sel ? ' sel' : '')} id={'cl-' + c.key} aria-rowindex={idx} aria-selected={sel} onClick={() => onPick(c.key)} onDoubleClick={() => onOpen(c.key)} onContextMenu={e => { e.preventDefault(); onMenu(c.key, e.clientX, e.clientY); }}>
    <td>{c.review && <Warn />}</td>
    <td><button className="d-rt" tabIndex={sel ? 0 : -1} onClick={e => { e.stopPropagation(); onPick(c.key); }}>{c.title}</button></td>
    <td className="d-m">{c.type}</td><td className="d-m" title={c.term}>{c.term}</td><td className="d-l">{(showFile ? nick + ' ' : '') + (c.sec || (c.lines ? 'line ' : 'p. ') + c.page)}</td>
  </tr>;
});

export function Dash({ db, setDb, active, setActive, fileFor, onFile, onRemove, focus = false, startHome, onAdd, onLock, onSample, onDelete, onSignOut, onTutorial }: Props) {
  const cs = db.contracts, TODAY = isoOf(todayD());
  const [v, setV0] = useState<View>(() => ({ view: store.get('cc.view', 'list' as View['view']), file: !startHome && active && cs.some(x => x.id === active) && cs.length > 1 ? active : 'all', q: '', types: [], status: 'all', sort: store.get('cc.sort', { key: '', dir: 'asc' } as View['sort']), groupBy: store.get('cc.group', 'file'), bin: false }));
  const set = (p: Partial<View>) => setV0(o => ({ ...o, ...p }));
  useEffect(() => { store.set('cc.view', v.view); store.set('cc.sort', v.sort); }, [v.view, v.sort]);
  const [lw, setLw0] = useState(() => store.get('cc.lw2', 244)), [rw, setRw0] = useState(() => store.get('cc.rw2', 360)); const setLw = (n: number) => { setLw0(n); store.set('cc.lw2', n); }, setRw = (n: number) => { setRw0(n); store.set('cc.rw2', n); };
  useEffect(() => { document.documentElement.style.setProperty('--rw', rw + 'px'); }, [rw]); // the scan status card sits beside this pane
  const [ctx, setCtx] = useState<{ clause?: string; file?: string; x: number; y: number } | null>(null), finder = useRef<HTMLInputElement>(null), back = useRef<HTMLElement | null>(null);
  const [pick, setPick] = useState(''), [menu, setMenu] = useState(false), [exp, setExp] = useState(false);
  const [fold, setFold0] = useState<Record<string, boolean>>(() => store.get('cc.fold', {})); const setFold = (f: Record<string, boolean>) => { setFold0(f); store.set('cc.fold', f); };
  const [dlg, setDlg] = useState<{ key: string; i: number; date: string } | null>(null);
  const [pv, setPv] = useState<{ cid: string; page: number; quote: string; edit?: number; all?: boolean } | null>(null), [, bump] = useState(0);
  const [panel, setPanel] = useState(''), [askDel, setAskDel] = useState('');
  const [cmd, setCmd] = useState<{ q: string; i: number } | null>(null);
  const [toast, setToast] = useState<{ m: string; undo?: () => void } | null>(null); const tt = useRef(0);
  const say = (m: string, undo?: () => void) => { clearTimeout(tt.current); setToast({ m, undo }); tt.current = window.setTimeout(() => setToast(null), undo ? 9000 : 5200); };
  // Every review action can be undone, from its message or with ⌘Z.
  const undos = useRef<(() => void)[]>([]);
  const undoLast = () => { const f = undos.current.pop(); if (f) { f(); say('Undone.'); } else say('Nothing to undo.'); };
  const undoable = (ids: string[]) => { const was = cs.filter(x => ids.includes(x.id)), key = pick; undos.current.push(() => { setDb(d => ({ ...d, contracts: d.contracts.map(x => { const o = was.find(y => y.id === x.id); return o && o.versionId === x.versionId && !x.scanning === !o.scanning ? o : x; }) })); setPick(key); }); return undoLast; };
  const upd = (cid: string, f: (c: Contract) => Contract) => setDb(d => ({ ...d, contracts: d.contracts.map(x => x.id === cid ? f(x) : x) }));
  const CT = (cid: string) => cs.find(x => x.id === cid);
  const canPreview = (x?: Contract) => !!x && !x.lines && !x.sample;
  useEffect(() => { if (v.file !== 'all' && !cs.some(x => x.id === v.file)) set({ file: 'all' }); }, [cs, v.file]);

  // ---- derived lists ----
  const all = useMemo(() => toClauses(cs), [cs]);
  const hays = useMemo(() => new Map(all.map(c => [c.key, hay(c)])), [all]);
  const byKey = useMemo(() => new Map(all.map(c => [c.key, c])), [all]);
  const b = useMemo(() => base(all, v, hays), [all, v.file, v.types, v.q, v.bin, hays]);
  const isTL = v.view === 'timeline', isTR = v.view === 'triggers', isList = !isTL && !isTR;
  const inv = useMemo(() => inView(b, v.view), [b, v.view]);
  const n = counts(inv), stat = v.status === 'renew' && !isTL ? 'all' : v.status;
  const list = useMemo(() => sorted(bySegment(inv, v.status, v.view), v.sort), [inv, v.status, v.view, v.sort]);
  const fileOrder = useMemo(() => cs.map(x => ({ id: x.id, name: x.name || x.files[0] })), [cs]);
  const nick = (cid: string) => { const x = CT(cid); return (x?.name || x?.files[0] || '').split(/\s+/).slice(0, 2).join(' '); };
  const searching = !!v.q.trim() || v.types.length > 0;
  const groups = useMemo(() => isList ? groupList(list, v.bin ? 'none' : v.groupBy, fileOrder, v.file !== 'all') : [], [list, v.groupBy, fileOrder, v.file, isList, v.bin]);
  const tl = useMemo(() => isTL ? timeline(list, TODAY) : [], [list, isTL, TODAY]);
  const tg = useMemo(() => isTR ? triggerGroups(list) : [], [list, isTR]);
  const flat = useMemo(() => isTL ? tl.flatMap(g => g.items) : isTR ? [...new Set(tg.flatMap(g => g.rows.map(r => r.c)))] : groups.flatMap(g => searching || !fold[g.id] ? g.items : []), [isTL, isTR, tl, tg, groups, fold, searching]);
  const p = flat.find(c => c.key === pick) ?? flat[0]; // the details always match a row you can see
  const px = p ? CT(p.cid) : undefined, pit = p && px ? px.items.find(i => i.id === p.id) : undefined;
  const bulkIds = list.filter(c => c.review && c.bulk);
  const binN = all.filter(c => c.dismissed).length;
  const grouped = isList && !v.bin && (v.groupBy === 'type' || (v.groupBy === 'file' && v.file === 'all'));
  const openCount = groups.filter(g => searching || !fold[g.id]).length;
  // List rows are windowed: only rows near the viewport are rendered (fixed 40px rows, 36px headers).
  const sc = useRef<HTMLDivElement>(null), [win, setWin] = useState({ top: 0, h: 900 }), raf = useRef(0);
  const onScroll = () => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => { const el = sc.current; if (el) setWin({ top: el.scrollTop, h: el.clientHeight }); }); };
  useEffect(() => { onScroll(); addEventListener('resize', onScroll); return () => removeEventListener('resize', onScroll); }, []);
  const layout = useMemo(() => { let y = 36; const pos = new Map<string, number>(); const gs = groups.map(g => { const open = searching || !fold[g.id]; if (grouped) y += 36; const start = y; if (open) { g.items.forEach((c, i) => pos.set(c.key, start + i * 40)); y += g.items.length * 40; } return { g, open, start }; }); return { gs, pos }; }, [groups, fold, searching, grouped]);
  const span = (start: number, n: number) => { const lo = win.top - 600, hi = win.top + win.h + 600; return [Math.max(0, Math.min(n, Math.floor((lo - start) / 40))), Math.max(0, Math.min(n, Math.ceil((hi - start) / 40)))]; };

  // ---- actions ----
  const log = (x: Contract, id: number, t: string) => ({ ...x.hist, [id]: [...(x.hist[id] || []), `${short(TODAY)} · ${t}`] });
  const pickKey = (k: string) => { setPick(k); const c = byKey.get(k); if (c) setActive(c.cid); const y = isList ? layout.pos.get(k) : undefined, el = sc.current; if (y !== undefined && el && (y < el.scrollTop + 72 || y + 40 > el.scrollTop + el.clientHeight)) el.scrollTop = y - el.clientHeight / 2; else requestAnimationFrame(() => document.getElementById('cl-' + k)?.scrollIntoView({ block: 'nearest' })); };
  const confirm = (c: Clause) => {
    const x = CT(c.cid); if (!x || x.scanning) return; const undo = undoable([c.cid]);
    upd(c.cid, y => ({ ...y, conf: { ...y.conf, [c.id]: { v: c.term, how: y.edits?.[c.id] ? 'edited' : 'confirmed' } }, hist: log(y, c.id, 'You confirmed it') }));
    const nx = nextReview(flat, c.key); setPick(nx === c.key ? '' : nx);
    const left = all.filter(y => y.review && !y.dismissed && y.key !== c.key).length; say(left ? `Confirmed. ${left} left to review.` : 'All reviewed. You can add your dates to a calendar now.', undo);
  };
  const bulk = () => { const by = new Map<string, Clause[]>(); for (const c of bulkIds) { if (CT(c.cid)?.scanning) continue; by.set(c.cid, [...(by.get(c.cid) || []), c]); }
    if (!by.size) return; const undo = undoable([...by.keys()]);
    setDb(d => ({ ...d, contracts: d.contracts.map(x => { const l = by.get(x.id); if (!l) return x; const conf = { ...x.conf }; for (const c of l) conf[c.id] = { v: c.term, how: 'confirmed' }; return { ...x, conf }; }) }));
    say(`Confirmed ${bulkIds.length} that looked right.`, undo); };
  const dismiss = (c: Clause) => { const undo = undoable([c.cid]), nx = nextReview(flat, c.key); upd(c.cid, y => ({ ...y, dis: { ...y.dis, [c.id]: true }, hist: log(y, c.id, 'You moved it to the recycle bin') })); setPick(nx === c.key ? '' : nx); say('Moved to the recycle bin.', undo); };
  const restore = (c: Clause) => { const undo = undoable([c.cid]); upd(c.cid, y => { const dis = { ...y.dis }; delete dis[c.id]; return { ...y, dis, hist: log(y, c.id, 'You restored it') }; }); say('Restored.', undo); };
  const setFired = (c: Clause, i: number, date: string | null) => { const undo = undoable([c.cid]); say(date ? 'Marked as happened. It’s on the Timeline now.' : 'It’s no longer marked as happened.', undo); upd(c.cid, y => { const f = { ...(y.fired?.[c.id] ?? {}) }; if (date) f[i] = date; else delete f[i]; return { ...y, fired: { ...y.fired, [c.id]: f }, hist: log(y, c.id, date ? `You marked it as happened on ${full(date)}` : 'You undid “happened”') }; }); };
  const pickSide = (c: Clause, j: number) => { undoable([c.cid]); upd(c.cid, y => ({ ...y, pick: { ...y.pick, [c.id]: j } })); };
  const openEdit = (c: Clause) => { const x = CT(c.cid), it = x?.items.find(i => i.id === c.id); if (!x || !it || x.scanning) return; if (!canPreview(x)) return say('This was pasted text, so there is no original to edit against.'); setPv({ cid: c.cid, page: it.page, quote: quoteOf(x, it), edit: c.id }); };
  const openDoc = (c: Clause) => { const x = CT(c.cid); if (canPreview(x)) setPv({ cid: c.cid, page: c.page, quote: c.hl }); else say('This was pasted text, so there is no document to open.'); };
  const viewAll = (c?: Clause) => { const x = c ? CT(c.cid) : px; if (x) setPv({ cid: x.id, page: c?.page ?? 1, quote: '', all: true }); };
  const openCal = () => { setExp(false); if (focus) return say('Calendar is hidden in testing mode.'); const left = cs.reduce((k, x) => k + x.items.filter(i => isNeed(x, i.id)).length, 0); if (left) return say(`Review ${left} more first. Dates go to a calendar only after review.`); if (!calEvents(cs).length) return say('No confirmed dates to add yet.'); setPanel('cal'); };
  const exportCsv = () => { setExp(false); download('ContraClear.csv', toCsv(cs), 'text/csv'); say(`CSV saved: ${all.filter(c => !c.dismissed).length} clauses with their quotes and pages.`); };
  const pickEngine = (e: 'rules' | 'device' | 'gliner' | 'llm') => {
    if (e === 'llm' || e === 'gliner') return setPanel(e); if (e === db.settings.eng) return;
    const next = cs.map(x0 => { const x = clearSecond(x0); return e === 'rules' ? x : secondCheck(x).contract; });
    setDb(d => ({ ...d, contracts: next, settings: { ...d.settings, eng: e } })); say(e === 'rules' ? 'Reading with the rules only.' : 'Reading with the quick on-device model. Nothing leaves this device.');
  };
  const openCmd = () => { back.current = document.activeElement as HTMLElement; setCmd({ q: '', i: 0 }); }, closeCmd = () => { setCmd(null); requestAnimationFrame(() => { if (!document.querySelector('[role=dialog]')) back.current?.focus?.(); }); };
  const clearAll = () => set({ q: '', types: [], status: 'all' });
  const pickFile = (id: string) => { set({ file: v.file === id ? 'all' : id, bin: false }); if (v.file !== id) setActive(id); };

  // ---- keyboard ----
  const key = useRef<(e: KeyboardEvent) => void>(() => { });
  key.current = e => {
    const k = e.key, mod = e.metaKey || e.ctrlKey, tag = (e.target as HTMLElement)?.tagName || '';
    if (mod && (k === 'k' || k === 'K')) { e.preventDefault(); cmd ? closeCmd() : !(dlg || pv || panel || askDel) && openCmd(); return; }
    if (k === 'Escape') { if (menu || exp || cmd) { e.preventDefault(); setMenu(false); setExp(false); if (cmd) closeCmd(); } else if ((e.target as HTMLElement) === finder.current && v.q) { e.preventDefault(); set({ q: '' }); } return; }
    if (cmd || dlg || pv || panel || askDel || menu || exp || ctx) return;
    if (mod && !e.shiftKey && (k === 'f' || k === 'F')) { e.preventDefault(); finder.current?.focus(); finder.current?.select(); return; }
    if (mod && !e.shiftKey && (k === 'z' || k === 'Z') && tag !== 'INPUT' && tag !== 'TEXTAREA') { e.preventDefault(); undoLast(); return; }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || mod || e.altKey) return;
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); const i = flat.findIndex(c => c.key === p?.key), j = k === 'ArrowDown' ? Math.min(flat.length - 1, i + 1) : Math.max(0, i - 1); if (flat[j]) { pickKey(flat[j].key); setTimeout(() => (document.querySelector('#cl-' + CSS.escape(flat[j].key) + ' button') as HTMLElement | null)?.focus(), 60); } return; }
    if (k === 'Enter' && e.shiftKey) { e.preventDefault(); if (bulkIds.length) bulk(); return; }
    if (k === 'Enter' && p && (tag === 'TR' || tag === 'BODY' || (e.target as HTMLElement).classList.contains('d-rt'))) { e.preventDefault(); document.getElementById('d-insp-h')?.focus(); return; }
    if ((k === 'e' || k === 'E') && p) { e.preventDefault(); openEdit(p); return; }
    if ((k === 'Backspace' || k === 'Delete') && p && !p.dismissed && (tag === 'BODY' || (e.target as HTMLElement).closest('.d-scroll'))) { e.preventDefault(); dismiss(p); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => key.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  // ---- ⌘K: search clauses and run commands ----
  const cmds: [string, () => void][] = [['Add files', onAdd], ['Export: CSV', exportCsv], ['Export: calendar file (.ics)…', openCal], ['Export: encrypted vault file, or import one…', () => setPanel('share')],
    ['Read with: rules only', () => pickEngine('rules')], ['Read with: quick on-device model (no download)', () => pickEngine('device')], ['Read with: GLiNER on-device reader (192 MB once, fast)…', () => pickEngine('gliner')], ['Read with: on-device AI model, Qwen3.5 4B (2.4 GB once)…', () => pickEngine('llm')],
    ['What happens to my files?', () => setPanel('files')], ['Show the tutorial', onTutorial], ...(onList() ? [['Stop email updates', async () => say(await leaveUpdates() ? 'You’re off the list and your address is deleted.' : 'You’ll come off the list as soon as you’re back online.')] as [string, () => void]] : []), ...(binN ? [['Open the recycle bin', () => set({ bin: true, file: 'all', view: 'list' })] as [string, () => void]] : []),
    ...(cs.some(x => x.sample) ? [] : [['Open the sample contract', onSample] as [string, () => void]]), ...(focus ? [] : [['Lock vault', onLock], ['Sign out', onSignOut], ['Delete everything on this device…', onDelete]] as [string, () => void][])];
  const cq = cmd?.q.trim().toLowerCase() || '';
  const cRes = cq.length > 1 ? all.filter(c => !c.dismissed && hays.get(c.key)!.includes(cq)).slice(0, 6) : [];
  const cRows: { t: string; sub?: string; run: () => void; g: string }[] = [...cRes.map(c => ({ g: 'Clauses', t: c.title, sub: `${c.type} · ${nick(c.cid)} ${c.sec}`, run: () => { set({ file: 'all', view: 'list', bin: false, q: '', types: [], status: 'all' }); setTimeout(() => pickKey(c.key), 0); } })), ...cmds.filter(([t]) => !cq || t.toLowerCase().includes(cq)).map(([t, run]) => ({ g: 'Commands', t, run }))];
  const ci = Math.min(cmd?.i ?? 0, Math.max(0, cRows.length - 1));

  // ---- inspector ----
  const insp = (c: Clause) => {
    const x = CT(c.cid)!, src = [c.art, c.sec, (c.lines ? 'line ' : 'p. ') + c.page].filter(Boolean).join(' · '), d = dueOf(c);
    const fields: [string, React.ReactNode, boolean?][] = [['Type', c.type, true]];
    if (d) fields.push(['Date', full(d)]);
    fields.push(['Key term', c.term || <span className="d-mute">Not set</span>]);
    c.trigs.forEach((t, i) => { if (t.kind === 'repeats') { if (c.term !== t.win) fields.push(['Repeats', t.win]); return; } fields.push(['If', t.if], ['Then', t.then], ['Within', t.win]); if (t.miss) fields.push(['If missed', t.miss]); if (c.happened[i]) fields.push(['Happened', full(c.happened[i])]); });
    if (c.who) fields.push(['Who', c.who]);
    const manual = c.trigs.map((t, i) => ({ t, i })).filter(({ t }) => !KIND[t.kind].auto);
    return <><div className="d-isc" key={c.key}>
      {canPreview(x) && <div className="d-top">{fileFor(x.id) ? <button className="d-pill" onClick={() => viewAll(c)}><FileText size={16} aria-hidden />View all text</button>
        : <label className="d-pill"><Upload size={16} aria-hidden />Upload the document to view all text<input type="file" hidden accept=".pdf,.docx,.txt" onChange={e => { const f = e.target.files?.[0]; if (f) { onFile(x.id, f); bump(k => k + 1); viewAll(c); } e.target.value = ''; }} /></label>}</div>}
      {x.scanning ? <div className="d-banner" role="status"><b>Still reading this file</b><span>Page {x.scanning.done} of {x.scanning.of}. You can confirm once it finishes.</span></div>
        : c.review && !c.dismissed && <div className="d-banner"><b>Needs review</b><span>Check this against the original wording, then confirm.</span>
          {c.sides && <span className="d-sides">The wording can be read two ways: {c.sides.map((s, j) => <button key={j} className="d-read" onClick={() => pickSide(c, j)}>{s}</button>)}</span>}</div>}
      {c.dismissed && <div className="d-banner d-grey"><b>In the recycle bin</b><span>It isn’t counted or exported. Restore it to bring it back.</span></div>}
      <h2 id="d-insp-h" tabIndex={-1}>{c.title}</h2>
      <button className="d-src" onClick={() => canPreview(x) ? setPv({ cid: x.id, page: c.page, quote: c.hl }) : undefined} disabled={!canPreview(x)}>{src}</button>
      <blockquote className="d-q">“{c.pre}<mark>{c.hl}</mark>{c.post}”</blockquote>
      <dl className="d-dl">{fields.map(([k, val, def], i) => <Fragment key={i}><dt>{k}{def && <span className="d-tip"><button className="d-tipb" aria-label={`What does ${c.type} mean?`}><Info size={14} aria-hidden /></button><span className="d-tipbox" role="tooltip"><b>{c.type}</b><br />{TYPEDEF[c.type]}</span></span>}</dt><dd>{val}</dd></Fragment>)}</dl>
      </div>
      <div className="d-foot">
        {c.dismissed ? <button className="d-pri" onClick={() => restore(c)}><RotateCcw size={16} aria-hidden />Restore</button> : <>
          {c.review && !x.scanning && <button className="d-pri" onClick={() => confirm(c)}>Confirm and next</button>}
          {manual.map(({ t, i }) => <button key={i} className="d-trg" title={t.if} onClick={() => c.happened[i] ? setFired(c, i, null) : setDlg({ key: c.key, i, date: TODAY })}><Zap size={16} aria-hidden /><span>{c.happened[i] ? 'Undo happened' : 'Mark as happened'}{manual.length > 1 ? `: ${t.if}` : ''}</span></button>)}
          <div className="d-2up"><button className="d-sec" title="Edit (E)" onClick={() => openEdit(c)}><Pencil size={16} aria-hidden />Edit</button>
          <button className="d-sec" title="Dismiss (Delete)" onClick={() => dismiss(c)}><Trash2 size={16} aria-hidden />Dismiss</button></div></>}
      </div>
    </>;
  };

  const dc = dlg ? byKey.get(dlg.key) : undefined, dt = dc?.trigs[dlg!.i], okDate = !!dlg && /^\d{4}-\d{2}-\d{2}$/.test(dlg.date) && dlg.date <= TODAY;
  const empty = (what: string) => !searching && stat === 'review' ? <div className="d-empty"><div>Nothing left to review</div><p>{v.file === 'all' ? 'You’re up to date on every contract.' : 'You’re up to date on this contract.'}</p><button className="d-sec" onClick={() => set({ status: 'all' })}>Show all clauses</button></div> : <div className="d-empty"><div>{what}</div><p>Try a different word, or remove a filter.</p><button className="d-sec" onClick={clearAll}>Clear search and filters</button></div>;
  const title = v.bin ? 'Recycle bin' : v.file === 'all' ? 'All contracts' : CT(v.file)?.name || 'All contracts';
  const pvc = pv ? CT(pv.cid) : undefined, pvIt = pv?.edit && pvc ? pvc.items.find(i => i.id === pv.edit) : undefined;

  const busy = !!(pv || panel || dlg || cmd || askDel);
  useEffect(() => { document.title = `${title} – ContraClear`; return () => { document.title = 'ContraClear'; }; }, [title]);
  const onMenu = (k: string, x: number, y: number) => { setPick(k); setCtx({ clause: k, x, y }); };
  const openKey = (k: string) => { const c = byKey.get(k); if (c) openDoc(c); };
  const th = (key: 'title' | 'type' | 'term' | 'loc', label: string) => { const on = v.sort.key === key; return <th scope="col" aria-sort={on ? (v.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}><button onClick={() => set({ sort: !on ? { key, dir: 'asc' } : v.sort.dir === 'asc' ? { key, dir: 'desc' } : { key: '', dir: 'asc' } })}>{label}{on && (v.sort.dir === 'asc' ? <ChevronUp size={12} strokeWidth={2.4} aria-hidden /> : <ChevronDown size={12} strokeWidth={2.4} aria-hidden />)}</button></th>; };
  const mi = (label: string, run: () => void, icon: React.ReactNode, hint?: string) => <button className="d-mi" role="menuitem" onClick={() => { setCtx(null); run(); }}>{icon}{label}{hint && <span className="d-hint">{hint}</span>}</button>;
  const I16 = { size: 16, 'aria-hidden': true } as const;

  return <div className={'dash' + (focus ? ' d-test' : '')} style={{ '--lw': lw + 'px', '--rw': rw + 'px' } as React.CSSProperties}>
    <header className="d-head" inert={busy}>
      <span className="d-wm"><Logo height={24} /></span>
      <h1>{title}</h1>
      <div className="d-rel"><button className="d-pill" onClick={() => setExp(!exp)} aria-haspopup="menu" aria-expanded={exp}><Download size={16} aria-hidden />Export</button>
        {exp && <MenuBox label="Export" className="d-exp" onClose={() => setExp(false)}>
          <button className="d-mi" role="menuitem" onClick={exportCsv}><FileText size={18} aria-hidden /><span><b>CSV</b><small>Every clause with its quote and page.</small></span></button>
          {!focus && <button className="d-mi" role="menuitem" onClick={openCal}><Calendar size={18} aria-hidden /><span><b>Calendar file (.ics)</b><small>Dates you’ve reviewed, with a preview first.</small></span></button>}
          <button className="d-mi" role="menuitem" onClick={() => { setExp(false); setPanel('share'); }}><KeyRound size={18} aria-hidden /><span><b>Encrypted vault file</b><small>A backup, or to share with a teammate. Import one here too.</small></span></button>
        </MenuBox>}
      </div>
    </header>
    <div className="d-body" inert={busy}>
      <nav className="d-side" aria-label="Files">
        <div role="group" aria-label="View" className="d-tabs">{(['list', 'timeline', 'triggers'] as const).map(w => <button key={w} className={'d-seg' + (v.view === w && !v.bin ? ' on' : '')} aria-pressed={v.view === w && !v.bin} onClick={() => set({ view: w, bin: false, status: v.status === 'renew' && w !== 'timeline' ? 'all' : v.status })}>{w[0].toUpperCase() + w.slice(1)}</button>)}</div>
        <div className="d-lab">Files</div>
        {v.file !== 'all' && !v.bin && <button className="d-showall" onClick={() => set({ file: 'all' })}>Show all files</button>}
        {cs.map(x => { const own = all.filter(c => c.cid === x.id && !c.dismissed), r = own.filter(c => c.review).length, ext = own[0]?.ext ?? (x.files[0] || '').split('.').pop()!.toLowerCase() as Clause['ext'];
          return <div key={x.id} onContextMenu={e => { e.preventDefault(); setCtx({ file: x.id, x: e.clientX, y: e.clientY }); }} className={'d-frow' + (v.file === x.id && !v.bin ? ' on' : '')}><button className="d-nav" aria-pressed={v.file === x.id && !v.bin} onClick={() => pickFile(x.id)}><FileGlyph ext={ext === 'pdf' || ext === 'docx' ? ext : 'txt'} /><span className="d-fn"><FileName name={x.files[0] || x.name} />
            {x.scanning ? <small className="d-amber"><i />Reading scan: page {x.scanning.done} of {x.scanning.of}</small> : r > 0 && <small className="d-amber"><i />{r} {r === 1 ? 'needs' : 'need'} review</small>}</span></button>
            <button className="d-del" aria-label={`Remove ${x.files[0] || x.name}`} title="Remove" onClick={() => setAskDel(x.id)}><Trash2 size={16} aria-hidden /></button></div>; })}
        <button className="d-nav d-add" onClick={onAdd}><Plus size={18} aria-hidden />Add files</button>
        {binN > 0 && <button className={'d-nav d-add' + (v.bin ? ' on' : '')} aria-pressed={v.bin} onClick={() => set({ bin: !v.bin, file: 'all', view: 'list', status: 'all' })}><Trash2 size={18} aria-hidden />Recycle bin<span className="d-mute" style={{ marginLeft: 'auto' }}>{binN}</span></button>}
        <div className="d-priv">Files stay on this device. <button onClick={() => setPanel('files')}>How it works</button></div>
        {!focus && <Account onSignOut={onSignOut} />}
      </nav>
      <Divider label="Resize the files list" side="left" w={lw} set={setLw} def={244} min={208} max={360} />

      <main className="d-main">
        <div className="d-tool">
          <div className="d-search"><Search size={16} aria-hidden color="#5b5b57" />
            {v.types.map(t => <span key={t} className="d-tok">Type: {t}<button aria-label={`Remove filter Type: ${t}`} onClick={() => set({ types: v.types.filter(x => x !== t) })}><X size={12} strokeWidth={2.4} aria-hidden /></button></span>)}
            <input ref={finder} type="text" aria-label="Search clauses" placeholder="Search wording, type or file" value={v.q} onChange={e => set({ q: e.target.value })} />
            {v.q && <button className="d-clr" aria-label="Clear search" onClick={() => set({ q: '' })}><X size={12} strokeWidth={2.4} aria-hidden /></button>}
            {!v.q && !v.types.length && <button className="d-kbd" title={`Search and commands (${MOD}K)`} aria-label={`${MOD}K: search and commands`} onClick={openCmd}>{MOD}K</button>}
          </div>
          <div className="d-rel"><button className="d-sort" title="Sort, group and filter" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 6h16M7 12h10M10 18h4" /></svg>Sort</button>
            {menu && <MenuBox label="Sort and filter" className="d-menu" onClose={() => setMenu(false)}>
              <div className="d-ml">Sort by</div>
              {([['Document order', ''], ['Clause, A to Z', 'title'], ['Type', 'type'], ['Needs review first', 'status']] as const).map(([t, k]) => <button key={t} role="menuitemradio" aria-checked={v.sort.key === k} className="d-mi" onClick={() => set({ sort: { key: k, dir: 'asc' } })}><span className="d-ck">{v.sort.key === k && <Check size={16} strokeWidth={2.4} aria-hidden />}</span>{t}</button>)}
              {isList && <><hr /><div className="d-ml">Group by</div>{([['File', 'file'], ['Type', 'type'], ['Nothing', 'none']] as const).map(([t, k]) => <button key={t} role="menuitemradio" aria-checked={v.groupBy === k} className="d-mi" onClick={() => { set({ groupBy: k }); store.set('cc.group', k); }}><span className="d-ck">{v.groupBy === k && <Check size={16} strokeWidth={2.4} aria-hidden />}</span>{t}</button>)}</>}
              <hr /><div className="d-ml">Filter by type</div>
              {TYPES.map(t => { const on = v.types.includes(t); return <button key={t} role="menuitemcheckbox" aria-checked={on} className="d-mi d-mt" onClick={() => set({ types: on ? v.types.filter(x => x !== t) : [...v.types, t] })}><span className="d-ck">{on && <Check size={16} strokeWidth={2.4} aria-hidden />}</span><span><span>{t}</span><small>{TYPEDEF[t]}</small></span></button>; })}
            </MenuBox>}
          </div>
        </div>
        <div className="d-segrow">
          {!v.bin ? <div role="group" aria-label="Show" className="d-segs">
            <button className={'d-seg' + (stat === 'all' ? ' on' : '')} aria-pressed={stat === 'all'} onClick={() => set({ status: 'all' })}>All {n.all}</button>
            <button className={'d-seg' + (stat === 'review' ? ' on' : '')} aria-pressed={stat === 'review'} onClick={() => set({ status: 'review' })}>Needs review {n.review}</button>
            {isTL && <button className={'d-seg' + (stat === 'renew' ? ' on' : '')} aria-pressed={stat === 'renew'} onClick={() => set({ status: 'renew' })}>Renewals {n.renew}</button>}
          </div> : <span className="d-mute">{list.length} {list.length === 1 ? 'clause' : 'clauses'} you dismissed. Restore any of them from the panel on the right.</span>}
          <div className="d-segr">
            {stat === 'review' && bulkIds.length > 0 && <button className="d-sec d-sm" onClick={bulk}>Confirm {bulkIds.length} that look right</button>}
            {grouped && groups.length > 0 && <button className="d-link" onClick={() => setFold(openCount > 0 ? Object.fromEntries(groups.map(g => [g.id, true])) : {})}>{openCount > 0 ? 'Collapse all' : 'Expand all'}</button>}
          </div>
        </div>
        <div className="d-scroll" ref={sc} onScroll={onScroll}>
          {isList && <div className="d-tw">
            <table className="d-t d-th"><thead><tr><th scope="col"><span className="vh">Status</span></th>{th('title', 'Clause')}{th('type', 'Type')}{th('term', 'Key term')}{th('loc', 'Location')}</tr></thead></table>
            {layout.gs.map(({ g, open, start }) => { const [a, z] = span(start, g.items.length); return <section key={g.id}>
              {grouped && <div className="d-gh"><button onClick={() => setFold({ ...fold, [g.id]: !fold[g.id] })} aria-expanded={open}><ChevronRight size={14} aria-hidden style={{ transform: open ? 'rotate(90deg)' : 'none' }} />{g.name}</button><span className="d-mute">{g.items.length} {g.items.length === 1 ? 'clause' : 'clauses'}</span>{g.pending > 0 && <span className="d-amber">{g.pending} {g.pending === 1 ? 'needs' : 'need'} review</span>}</div>}
              {open && <table className="d-t" aria-label={g.name || title} aria-rowcount={g.items.length}><tbody>{a > 0 && <tr aria-hidden style={{ height: a * 40 }} />}{g.items.slice(a, z).map((c, i) => <Row key={c.key} c={c} idx={a + i + 1} sel={c.key === p?.key} showFile={v.file === 'all' && v.groupBy !== 'file'} nick={nick(c.cid)} onPick={pickKey} onOpen={openKey} onMenu={onMenu} />)}{z < g.items.length && <tr aria-hidden style={{ height: (g.items.length - z) * 40 }} />}</tbody></table>}
            </section>; })}
            {!list.length && (v.bin ? <div className="d-empty"><div>The recycle bin is empty</div></div> : searching || stat !== 'all' ? empty('No clauses match') : <div className="d-empty"><div>No clauses yet</div><p>Add a signed contract to see what you owe, to whom and when.</p><button className="d-sec" onClick={onAdd}>Add files</button></div>)}
          </div>}
          {isTL && <div className="d-tlw">
            {tl.map(g => <section key={g.id}><div className="d-gh d-tlh"><h3>{g.name}</h3><span className="d-mute">{g.items.length} {g.id === 'schedule' ? (g.items.length === 1 ? 'clause' : 'clauses') : g.items.length === 1 ? 'date' : 'dates'}</span>{g.pending > 0 && <span className="d-amber">{g.pending} {g.pending === 1 ? 'needs' : 'need'} review</span>}</div>
              <ul>{g.items.map(c => { const d = dueOf(c), ev = everyOf(c), hi = c.trigs.findIndex((_, i) => c.happened[i]); return <li key={c.key} id={'cl-' + c.key} className={'d-tl' + (c.key === p?.key ? ' sel' : '')} onClick={() => pickKey(c.key)} onDoubleClick={() => openKey(c.key)} onContextMenu={e => { e.preventDefault(); onMenu(c.key, e.clientX, e.clientY); }}>
                <div className="d-day">{d ? <><b>{short(d)}</b><span>{rel(dayDiff(d, TODAY), true)}</span></> : <b>{ev}</b>}</div><span className="d-spine" aria-hidden /><span className="d-dot" aria-hidden />
                <div className="d-tlt"><button className="d-rt" onClick={e => { e.stopPropagation(); pickKey(c.key); }}>{c.title}</button><span>{d && ev && <><Repeat size={12} strokeWidth={2.2} aria-hidden /> {ev} · </>}{c.type} · {nick(c.cid)} {c.sec}{hi >= 0 ? ' · triggered ' + short(c.happened[hi]) : ''}</span></div>{c.review && <Warn />}</li>; })}</ul></section>)}
            {!tl.length && empty('No dated clauses match')}
            {(() => { const nd = b.filter(c => !dueOf(c) && !everyOf(c)).length; return nd > 0 && <p className="d-note">{nd} {nd === 1 ? 'clause has' : 'clauses have'} no date yet and {nd === 1 ? 'isn’t' : 'aren’t'} shown here. Switch to List to see {nd === 1 ? 'it' : 'them'}.</p>; })()}
          </div>}
          {isTR && <div className="d-trw">
            <div className="d-trg-h d-grid"><span /><span>If this happens</span><span /><span>Then</span><span /><span>Within</span></div>
            {tg.map(g => <Fragment key={g.kind}><div className="d-kh"><b>{KIND[g.kind].n}</b><span className="d-mute">{g.rows.length}</span></div>
              {g.rows.map(({ c, i, t }) => { const auto = !!KIND[t.kind].auto, f = c.happened[i], due = trigDue(t, f), arm = dlg?.key === c.key && dlg.i === i;
                return <div key={c.key + i} id={i === 0 ? 'cl-' + c.key : undefined} className={'d-tl d-grid' + (c.key === p?.key ? ' sel' : '') + (arm ? ' arm' : '')} onClick={() => pickKey(c.key)} onDoubleClick={() => openKey(c.key)} onContextMenu={e => { e.preventDefault(); onMenu(c.key, e.clientX, e.clientY); }}>
                  <span>{c.review && <Warn />}</span>
                  <div className="d-ifc">
                    {auto ? <span className="d-cal" aria-hidden><CalendarDays size={16} /></span>
                      : f ? <span className="d-bw"><button className="d-bz done" aria-label={'Happened ' + short(f)} onClick={e => { e.stopPropagation(); pickKey(c.key); }}><Zap size={14} aria-hidden /></button><span className="d-btip" role="tooltip">Happened {short(f)}</span></span>
                        : <span className="d-bw"><button className="d-bz" aria-label={'Mark as happened: ' + t.if} onClick={e => { e.stopPropagation(); pickKey(c.key); setDlg({ key: c.key, i, date: TODAY }); }}><Zap size={14} aria-hidden /></button><span className="d-btip" role="tooltip">Mark as happened</span></span>}
                    <button className="d-if" onClick={e => { e.stopPropagation(); pickKey(c.key); }}>{t.if}</button></div>
                  <span className="d-arr" aria-hidden>→</span><button className="d-then" onClick={e => { e.stopPropagation(); pickKey(c.key); }}>{t.then}</button><span className="d-arr" aria-hidden>→</span>
                  <div><b>{t.win}</b>{due && !auto && <div className="d-mute d-sm2">{t.until ? 'until ' : 'due '}{short(due)}</div>}{due && auto && <div className="d-mute d-sm2">{trigDueText(t, f, TODAY)}</div>}</div>
                </div>; })}</Fragment>)}
            {!tg.length && empty('No if-then clauses match')}
          </div>}
        </div>
      </main>

      <Divider label="Resize the clause details" side="right" w={rw} set={setRw} def={360} min={320} max={520} />
      <aside className="d-insp" aria-label="Clause details">{p ? insp(p) : <p className="d-mute d-isc">{flat.length ? 'Select a clause to see its wording.' : 'No clause selected.'}</p>}</aside>
    </div>

    {dlg && dc && dt && <Modal label="Confirm this happened" onClose={() => setDlg(null)} cls="d-dlg" style={{ width: 440, maxWidth: 'calc(100vw - 32px)' }}>
      <h2 className="d-dlgh">Confirm this happened</h2>
      <p className="d-dlgp">You’re confirming that this has happened: <strong>{dt.if}</strong></p>
      <div><label htmlFor="dlgDate" className="d-dlgl">When did it happen?</label>
        <input id="dlgDate" type="date" max={TODAY} value={dlg.date} onChange={e => setDlg({ ...dlg, date: e.target.value })} className="d-date" />
        <div className="d-mute d-sm2" style={{ marginTop: 6 }}>Today is selected. Pick an earlier date if it already happened.</div></div>
      <div className="d-prev"><b>Then:</b> {dt.then} {dt.phrase}.<div>{okDate && dt.days !== undefined ? `${dt.until ? 'Until' : 'Due'} ${full(addIso(dlg.date, dt.days))} · ${rel(dayDiff(addIso(dlg.date, dt.days), TODAY))}` : 'Pick a date to see the due date.'}</div></div>
      <div className="d-dlga"><button className="d-sec" onClick={() => setDlg(null)}>Cancel</button><button className="d-pri" aria-disabled={!okDate} style={{ opacity: okDate ? 1 : 0.4 }} onClick={() => { if (!okDate) return; setFired(dc, dlg.i, dlg.date); setDlg(null); }}>Confirm</button></div>
    </Modal>}

    {cmd && <div className="ov" onMouseDown={e => { if (e.target === e.currentTarget) closeCmd(); }}><div className="modal d-cmd" role="dialog" aria-modal="true" aria-label="Search and commands">
      <div className="d-cin"><Search size={18} aria-hidden /><input autoFocus aria-label="Search clauses or type a command" placeholder="Search clauses, or type a command" value={cmd.q} role="combobox" aria-expanded aria-controls="cmdl" aria-activedescendant={cRows.length ? 'cr' + ci : undefined}
        onChange={e => setCmd({ q: e.target.value, i: 0 })} onKeyDown={e => { const to = (i: number) => { e.preventDefault(); setCmd({ ...cmd, i }); requestAnimationFrame(() => document.getElementById('cr' + i)?.scrollIntoView({ block: 'nearest' })); }; if (e.key === 'Tab') e.preventDefault(); else if (e.key === 'ArrowDown') to(Math.min(cRows.length - 1, ci + 1)); else if (e.key === 'ArrowUp') to(Math.max(0, ci - 1)); else if (e.key === 'Enter') { e.preventDefault(); const r = cRows[ci]; if (r) { closeCmd(); r.run(); } } }} /></div>
      <ul className="d-cl" id="cmdl" role="listbox" aria-label="Results and commands">{cRows.map((r, i) => <Fragment key={i}>{r.g !== cRows[i - 1]?.g && <li role="presentation" className="d-ml">{r.g}</li>}<li role="option" id={'cr' + i} aria-selected={i === ci} className="d-cr" onMouseMove={() => i !== ci && setCmd({ ...cmd, i })} onClick={() => { closeCmd(); r.run(); }}><span>{r.t}</span>{r.sub && <small>{r.sub}</small>}</li></Fragment>)}</ul>
      {!cRows.length && <p className="d-none" role="status">No clauses or commands match “{cmd.q}”. Try fewer words.</p>}
      <div className="d-cf">↑ ↓ to move, ↵ to open, Esc to close</div>
    </div></div>}
    {ctx && (() => { const c = ctx.clause ? byKey.get(ctx.clause) : undefined, x = CT(ctx.file || c?.cid || ''); if (!x) return null; const man = c?.trigs.findIndex(t => !KIND[t.kind].auto) ?? -1;
      return <MenuBox label={c ? 'Clause actions' : 'File actions'} at={ctx} onClose={() => setCtx(null)}>{c ? (c.dismissed ? mi('Restore', () => restore(c), <RotateCcw {...I16} />) : <>
        {c.review && !x.scanning && mi('Confirm', () => confirm(c), <Check {...I16} />)}
        {man >= 0 && (c.happened[man] ? mi('Undo happened', () => setFired(c, man, null), <Zap {...I16} />) : mi('Mark as happened…', () => setDlg({ key: c.key, i: man, date: TODAY }), <Zap {...I16} />))}
        {canPreview(x) && mi('Show in document', () => openDoc(c), <FileText {...I16} />)}
        {!x.scanning && canPreview(x) && mi('Edit', () => openEdit(c), <Pencil {...I16} />, 'E')}
        <hr />{mi('Dismiss', () => dismiss(c), <Trash2 {...I16} />, MAC ? '⌫' : 'Del')}</>)
        : <>{v.file === x.id ? mi('Show all files', () => set({ file: 'all' }), <Files {...I16} />) : mi('Show only this file', () => pickFile(x.id), <Files {...I16} />)}
        {canPreview(x) && mi('View all text', () => setPv({ cid: x.id, page: 1, quote: '', all: true }), <FileText {...I16} />)}
        <hr />{mi('Remove…', () => setAskDel(x.id), <Trash2 {...I16} />)}</>}</MenuBox>; })()}

    {panel === 'cal' && <CalendarPanel cs={cs} rem={db.settings.rem} onClose={() => setPanel('')} say={say} />}
    {panel === 'files' && <FilesPanel onClose={() => setPanel('')} />}
    {panel === 'cloud' && <EnginePanel onClose={() => setPanel('')} />}
    {panel === 'gliner' && <GlinerPanel cs={cs} onClose={() => setPanel('')} onDone={(next, msg) => { setDb(d => ({ ...d, contracts: d.contracts.map(x => next.find(y => y.id === x.id) || x), settings: { ...d.settings, eng: 'gliner' } })); setPanel(''); say(msg); }} />}
    {panel === 'llm' && <LlmPanel cs={cs} prov={db.settings.prov} onClose={() => setPanel('')} onDone={(next, msg) => { setDb(d => ({ ...d, contracts: d.contracts.map(x => next.find(y => y.id === x.id) || x), settings: { ...d.settings, eng: 'llm' } })); setPanel(''); say(msg); }} />}
    {panel === 'share' && <SharePanel onClose={() => setPanel('')} say={say} onImport={(d, mode) => { setDb(o => mode === 'replace' ? d : { ...o, contracts: [...o.contracts, ...d.contracts.filter(x => !o.contracts.some(y => y.id === x.id))] }); say(mode === 'replace' ? 'Vault replaced with the file.' : 'Merged. Contracts already here were kept as they are.'); }} />}
    {pv && pvc && <DocViewer key={pvc.id + ':' + (fileFor(pvc.id)?.name ?? '')} c={pvc} file={fileFor(pvc.id)} page={pv.page} quote={pv.quote}
      edit={pvIt ? { it: pvIt, init: (() => { const cl = byKey.get(pvc.id + ':' + pvIt.id)!; return { title: cl.title, type: cl.type, term: cl.term, iso: cl.date || '', who: cl.who }; })(), clause: clauseOf(pvc, pvIt).text, onSave: (e: Edits) => { const id = pvIt.id, undo = undoable([pvc.id]); upd(pvc.id, x => ({ ...x, edits: { ...x.edits, [id]: { ...x.edits?.[id], ...e } }, hist: log(x, id, 'You edited it') })); setPv(pv.all ? { cid: pvc.id, page: pv.page, quote: '', all: true } : null); say(byKey.get(pvc.id + ':' + id)?.review ? 'Saved. Confirm it when it’s right.' : 'Saved.', undo); } } : undefined}
      all={pv.all ? pvc.items.filter(i => !pvc.dis[i.id]).map(i => ({ id: i.id, quote: quoteOf(pvc, i), page: i.page })) : undefined}
      onOpenItem={id => { const it = pvc.items.find(i => i.id === id); if (it) { setPick(pvc.id + ':' + id); setPv({ cid: pvc.id, page: it.page, quote: quoteOf(pvc, it), edit: id, all: true }); } }}
      onCancelEdit={pv.all ? () => setPv({ cid: pvc.id, page: pv.page, quote: '', all: true }) : undefined}
      onClose={() => setPv(null)} onFile={f => { onFile(pvc.id, f); bump(k => k + 1); }}
      onAdd={a => { const { contract, id } = addPicked(pvc, a.kind, a.text, a.page); upd(pvc.id, () => contract); setPick(pvc.id + ':' + id); say('Added. It needs your review.'); }} />}
    {askDel && (() => { const x = CT(askDel); if (!x) return null; const nm = x.files[0] || x.name; return <Modal label={`Remove ${nm}?`} onClose={() => setAskDel('')} style={{ maxWidth: 460 }}><h2 className="d-dlgh" style={{ overflowWrap: 'anywhere' }}>Remove “{nm}”?</h2><p className="d-dlgp">Its {x.items.length} {x.items.length === 1 ? 'clause' : 'clauses'} and your review will be removed from this device. You can undo for a few seconds.</p><div className="d-dlga"><button className="d-sec" onClick={() => setAskDel('')}>Cancel</button><button className="d-pri" onClick={() => { setAskDel(''); if (v.file === x.id) set({ file: 'all' }); onRemove(x.id); }}>Remove</button></div></Modal>; })()}
    {toast && <div className="toast" role="status">{toast.m}{toast.undo && <button className="toast-b" onClick={toast.undo}>Undo</button>}</div>}
  </div>;
}
