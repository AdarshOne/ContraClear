// Two main states: the Drop state and the Workspace. Sign-in and the vault gate sit in front of them.
import { useEffect, useRef, useState } from 'react';
import { emptyDb, isNeed, type Contract, type Db } from './lib/types';
import { vault } from './lib/vault';
import { net } from './lib/net';
import { processInput, blankState, type Input } from './lib/pipeline';
import { ReadError } from './lib/read';
import { splitLead, type RawPage } from './lib/rules';
import { sampleContract } from './lib/sample';
import { iso, today } from './lib/dates';
import { auth, Locked, Notice, Setup, Welcome } from './ui/Gate';
import { Drop, Processing, type Job } from './ui/Add';
import { ScanStatus } from './ui/ScanStatus';
import { Account, MethodsPanel, type Exports } from './ui/Account';
import { openProfile, type Profile } from './lib/profile';
import { Dash } from './ui/Dash';
import { Tutorial, TUT_DASH, TUT_LAST } from './ui/Tutorial';
import { DeletePanel } from './ui/Panels';
import { SiteChrome } from './ui/SiteChrome';
import { repairRenewals } from './lib/renew';
import { slimDb } from './lib/slim';
import { anchorContract } from './lib/versions';
import { AnchorStore } from './anchor';
import { finishGoogle, forget } from './lib/google';
import { joinUpdates, leaveUpdates, syncUpdates } from './lib/updates';
// Read once per page load: is this Google sending someone back?
const fromGoogle = finishGoogle();
// Testing mode: skip sign-in and show only the extraction views. Offered when running locally, or with ?dev in the URL.
const DEV_OK = import.meta.env.DEV || new URLSearchParams(location.search).has('dev') || localStorage.getItem('cc.dev') === '1';

type Phase = 'boot' | 'unsupported' | 'blocked' | 'welcome' | 'setup' | 'locked' | 'app' | 'deleted' | 'corrupt' | 'signedout';
const LOCK_MS: Record<string, number> = { '5 minutes': 3e5, '15 minutes': 9e5, '1 hour': 36e5 };
const previewOnly = (name: string, raw: RawPage[], src: string): Contract => ({ id: crypto.randomUUID(), name: name.replace(/\.[a-z0-9]+$/i, ''), cp: 'Unknown counterparty', type: 'Not read (French)', year: String(today().getFullYear()), src, files: [name], items: [], nf: [], added: iso(today()), pages: raw.map(p => ({ n: p.n, file: p.file, h: p.h, paras: p.paras.map(t => { const [lead, body] = splitLead(t); return { lead, segs: [{ x: body, q: 0, qid: '' }] }; }) })), ...blankState() });

export function App() {
  const [phase, setPhase] = useState<Phase>('boot'); const [hasVault, setHasVault] = useState(false);
  const [db, setDbRaw] = useState<Db>(emptyDb()); const dbRef = useRef(db); dbRef.current = db;
  const setDb = (f: (d: Db) => Db) => setDbRaw(f);
  const [active, setActive] = useState(''); const [screen, setScreen] = useState<'drop' | 'run' | 'ws'>('drop'); const [wsKey, setWsKey] = useState({ n: 0, home: false });
  const [jobs, setJobs] = useState<Job[]>([]); const [paused, setPaused] = useState(false); const pausedRef = useRef(false); pausedRef.current = paused; const skip = useRef(false); const abort = useRef<AbortController | null>(null), ocrAbort = useRef<AbortController | null>(null); const raws = useRef<Record<string, RawPage[]>>({});
  const [over, setOver] = useState(false); const [del, setDel] = useState(false); const [count, setCount] = useState(0); const [saveErr, setSaveErr] = useState(false); const last = useRef(Date.now());

  const [focus, setFocus] = useState(false), [googleErr, setGoogleErr] = useState('');
  const [profile, setProfile0] = useState<Profile>({}), [methods, setMethods] = useState(false), [clash, setClash] = useState('');
  const setProfile = (p: Profile) => { setProfile0(p); void vault.saveProfile(p); if (!p.google && !p.email) auth.clear(); };
  // Clause anchors live in their own store, encrypted with the vault's key; open while the vault is open.
  const anchors = useRef<AnchorStore | null>(null);
  // Original files, kept in memory only for this session so Preview can show them. Never saved.
  const files = useRef(new Map<string, File>());
  const [removed, setRemoved] = useState<{ c: Contract; at: number } | null>(null); const rmT = useRef(0);
  const removeContract = (id: string) => { const cs = dbRef.current.contracts, at = cs.findIndex(x => x.id === id); if (at < 0) return; if (cs[at].scanning) { ocrAbort.current?.abort(); return; } setRemoved({ c: cs[at], at }); setDb(d => ({ ...d, contracts: d.contracts.filter(x => x.id !== id) })); clearTimeout(rmT.current); rmT.current = window.setTimeout(() => { setRemoved(null); const gone = cs[at]; if (gone.docId && anchors.current && !dbRef.current.contracts.some(x => x.docId === gone.docId)) anchors.current.deleteDoc(gone.docId).catch(() => {}); }, 6000); };
  const undoRemove = () => { if (!removed) return; const { c, at } = removed; setDb(d => { const l = [...d.contracts]; l.splice(at, 0, c); return { ...d, contracts: l }; }); setActive(c.id); setRemoved(null); setScreen('ws'); };
  const bypass = async () => { localStorage.setItem('cc.dev', '1'); vault.useDb('contraclear-dev'); try { if ((await vault.status()) === 'none') await vault.create('Testing', true); else await vault.unlock(); setFocus(true); await enter(); } catch { setPhase('corrupt'); } };
  const exitDev = () => { localStorage.removeItem('cc.dev'); vault.lock(); location.reload(); };
  useEffect(() => { (async () => { if (!vault.supported()) return setPhase('unsupported'); if (localStorage.getItem('cc.dev') === '1') return bypass(); const st = await vault.status(); if (st === 'blocked') return setPhase('blocked'); setHasVault(st === 'locked'); const g = await fromGoogle; if (g && 'email' in g) { auth.set(g.email, 'google', g.name, g.pic); if (g.updates) void joinUpdates(g.email, 'google'); } else { void syncUpdates(); if (g) setGoogleErr(g.error); } setPhase(!auth.email() || (g && 'error' in g) ? 'welcome' : st === 'none' ? 'setup' : 'locked'); })(); }, []);
  const enter = async () => { try { const d = await vault.load<Db>(); const x = d ? { ...emptyDb(), ...d, settings: { ...emptyDb().settings, ...d.settings } } : emptyDb(); x.contracts = x.contracts.map(c => repairRenewals(c, x.settings.prov)); setDbRaw(x); setActive(x.contracts[0]?.id || ''); setScreen(x.contracts.length ? 'ws' : 'drop'); setWsKey(k => ({ n: k.n + 1, home: x.contracts.length > 0 })); setJobs([]); last.current = Date.now(); setHasVault(true); if (localStorage.getItem('cc.dev') !== '1') { const m = await openProfile(); setProfile0(m.profile); setClash(m.clash || ''); if (m.clash && m.profile.google) auth.set(m.profile.google.email, 'google', m.profile.google.name, m.profile.google.pic); else if (m.clash) auth.set(m.clash, 'email'); } setPhase('app'); anchors.current?.close(); anchors.current = await AnchorStore.open().catch(e => { console.error(e); return null; }); } catch { setPhase('corrupt'); } };
  // Save into the vault after every change.
  useEffect(() => { if (phase !== 'app') return; const t = setTimeout(() => vault.save(slimDb(db)).then(() => setSaveErr(false), () => setSaveErr(true)), 250); return () => clearTimeout(t); }, [db, phase]);
  const lock = async () => { abort.current?.abort(); ocrAbort.current?.abort(); try { await vault.save(slimDb(dbRef.current)); } catch { /* shown by saveErr */ } vault.lock(); forget(); files.current.clear(); anchors.current?.close(); anchors.current = null; setDbRaw(emptyDb()); setJobs([]); setCount(0); setProfile0({}); setMethods(false); setDel(false); setClash(''); setPhase('locked'); };
  // Auto-lock after idle, with a quiet countdown for the last minute.
  useEffect(() => { if (phase !== 'app' || focus) return; const bump = () => { last.current = Date.now(); }; const ev = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const; ev.forEach(e => addEventListener(e, bump, { passive: true })); const t = setInterval(() => { const left = (LOCK_MS[dbRef.current.settings.lock] || 9e5) - (Date.now() - last.current); if (left <= 0) lock(); else setCount(left <= 6e4 ? Math.ceil(left / 1000) : 0); }, 1000); return () => { ev.forEach(e => removeEventListener(e, bump)); clearInterval(t); }; }, [phase, focus]);

  // Shown once, to someone with no contracts yet; afterwards it's behind "Show Tutorial" and ⌘K.
  const [tut, setTut0] = useState<number | null>(null), setTut = (n: number | null) => { setTut0(n); if (n === null) try { localStorage.setItem('cc.tut', 'done'); } catch { /* private mode */ } };
  useEffect(() => { if (phase !== 'app') return setTut0(null); let seen = ''; try { seen = localStorage.getItem('cc.tut') || ''; } catch { /* private mode */ } if (!seen && !dbRef.current.contracts.length) setTut0(0); }, [phase]);
  const add = (inputs: Input[]) => { if (!inputs.length) return; skip.current = false; setPaused(false); setJobs(js => [...js.filter(j => j.input.ocr && (j.state === 'reading' || j.state === 'waiting')), ...inputs.map(input => ({ id: crypto.randomUUID(), input, state: 'waiting' as const }))]); setScreen('run'); };
  const patch = (id: string, p: Partial<Job>) => setJobs(js => js.map(j => j.id === id ? { ...j, ...p } : j));
  // Two lanes: scans (OCR) read in the background while other files keep going and the workspace stays usable.
  useEffect(() => {
    if (phase !== 'app' || paused) return;
    for (const lane of [false, true]) { if (jobs.some(j => j.state === 'reading' && !!j.input.ocr === lane)) continue; const j = jobs.find(x => x.state === 'waiting' && !!x.input.ocr === lane); if (j) run(j); }
  }, [jobs, paused, phase]);
  // Only scans left: open the dashboard as soon as the first one has a (still empty) contract; clauses fill in as pages are read.
  useEffect(() => { if (screen !== 'run' || !jobs.length || !jobs.every(j => j.input.ocr && j.state !== 'failed' && j.state !== 'cancelled')) return; const id = jobs.find(j => j.contractId)?.contractId; if (id) openWs(id); }, [jobs, screen]);
  const run = (j: Job) => {
    const ac = new AbortController(); (j.input.ocr ? ocrAbort : abort).current = ac; let part = '';
    // A scan's clauses appear page by page: a rules-only copy, read-only until the scan finishes. Never saved.
    const onPartial = (pc: Contract) => { if (!part) patch(j.id, { contractId: pc.id }); part = pc.id; if (j.input.file) files.current.set(pc.id, j.input.file); setDb(d => ({ ...d, contracts: d.contracts.some(x => x.id === pc.id) ? d.contracts.map(x => x.id === pc.id ? pc : x) : [...d.contracts, pc] })); };
    const drop = () => { if (part) setDb(d => ({ ...d, contracts: d.contracts.filter(x => !(x.id === part && x.scanning)) })); }; patch(j.id, { state: 'reading', progress: { stage: 0 } });
    const many = jobs.length > 1, slow = matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : 520;
    const pace = () => new Promise<void>(res => { const tick = () => pausedRef.current && !ac.signal.aborted ? setTimeout(tick, 150) : res(); setTimeout(tick, skip.current || many ? 0 : slow); });
    processInput(j.input, dbRef.current.settings, progress => patch(j.id, { progress }), pace, ac.signal, j.input.ocr ? onPartial : undefined).then(async c0 => {
      // Anchor its clauses; if it's a new version of a contract already here, it replaces that one and keeps your review.
      const a: Awaited<ReturnType<typeof anchorContract>> = anchors.current ? await anchorContract(c0, anchors.current, dbRef.current.contracts).catch(e => { console.error(e); return { contract: c0 }; }) : { contract: c0 };
      const c = a.replaces ? { ...a.contract, id: a.replaces.id } : a.contract;
      if (j.input.file) files.current.set(c.id, j.input.file);
      setDb(d => { const l = d.contracts.filter(x => x.id !== c0.id || x.id === c.id); return { ...d, contracts: l.some(x => x.id === c.id) ? l.map(x => x.id === c.id ? c : x) : [...l, c] }; }); if (c.id !== c0.id) setActive(v => v === c0.id ? c.id : v); patch(j.id, { state: 'done', contractId: c.id, items: c.items.length, need: c.items.filter(i => isNeed(c, i.id)).length, ...(a.report ? { update: a.report } : {}) });
    }, (e: any) => { drop(); if (e?.name === 'AbortError') return patch(j.id, { state: 'cancelled' }); if (e instanceof ReadError) { if (e.code === 'scan' && !j.input.ocr && typeof WebAssembly === 'object') return patch(j.id, { state: 'waiting', code: undefined, input: { ...j.input, ocr: true } }); if (e.raw) raws.current[j.id] = e.raw; return patch(j.id, { state: 'failed', code: e.code, detail: e.detail }); } console.error(e); patch(j.id, { state: 'failed', code: 'other' }); });
  };
  const cancel = () => { abort.current?.abort(); ocrAbort.current?.abort(); setPaused(false); setJobs(js => js.map(j => j.state === 'waiting' || j.state === 'reading' ? { ...j, state: 'cancelled' } : j)); };
  const openWs = (id?: string, home = false) => { const cs = dbRef.current.contracts; if (!cs.length) return setScreen('drop'); setActive(id || active || cs[0].id); setWsKey(k => ({ n: k.n + 1, home })); setScreen('ws'); };
  const retry = (j: Job, p: any) => { if (p.preview) { const c = previewOnly(j.input.name, raws.current[j.id] || [], j.input.src); setDb(d => ({ ...d, contracts: [...d.contracts, c] })); setActive(c.id); setWsKey(k => ({ n: k.n + 1, home: false })); setScreen('ws'); return; } patch(j.id, { state: 'waiting', code: undefined, input: { ...j.input, ...p } }); };

  // The whole window is the drop target, in both main states.
  useEffect(() => { if (phase !== 'app') return; let depth = 0; const has = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const enterD = (e: DragEvent) => { if (has(e)) { depth++; setOver(true); } }, leave = () => { depth = Math.max(0, depth - 1); if (!depth) setOver(false); }, overD = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth = 0; setOver(false); add([...e.dataTransfer!.files].map(f => ({ name: f.name, file: f, src: 'Dropped' }))); };
    addEventListener('dragenter', enterD); addEventListener('dragleave', leave); addEventListener('dragover', overD); addEventListener('drop', drop);
    return () => { removeEventListener('dragenter', enterD); removeEventListener('dragleave', leave); removeEventListener('dragover', overD); removeEventListener('drop', drop); }; }, [phase]);

  // Keep signed-in screens out of search results; only the landing page is indexable.
  useEffect(() => { let m = document.querySelector<HTMLMetaElement>('meta[name=robots]'); if (phase === 'welcome') { m?.remove(); return; } if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.appendChild(m); } m.content = 'noindex'; }, [phase]);
  const pub = (() => {
    if (phase === 'boot') return <main className="full" aria-busy="true"><span className="spin" role="status" aria-label="Opening ContraClear" /></main>;
    if (phase === 'unsupported') return <Notice title="This browser can’t run ContraClear." body="It needs secure storage that this browser doesn’t have. Try the latest Chrome, Edge, Firefox or Safari." />;
    if (phase === 'blocked') return <Notice title="This browser is blocking storage." body="Private windows and some settings stop ContraClear from saving your vault. Open a normal window, or allow site data for this page."><button className="b pri" onClick={() => location.reload()}>Try again</button></Notice>;
    if (phase === 'corrupt') return <Notice title="This vault can’t be read." body="Its data on this device is damaged. You can start a new vault, then import a vault file if you exported one."><button className="b pri" onClick={async () => { await vault.destroy(); setHasVault(false); setPhase('setup'); }}>Start a new vault</button></Notice>;
    if (phase === 'deleted') return <Notice title="Your account is deleted." body="Your contracts, your profile and your vault are gone from this device."><button className="b pri" autoFocus onClick={() => setPhase('welcome')}>Start again</button></Notice>;
    if (phase === 'signedout') return <Notice title="You’ve been signed out." body="Your vault is safe and still locked on this device."><button className="b pri" autoFocus onClick={() => setPhase('welcome')}>Sign in again</button></Notice>;
    if (phase === 'welcome') return <Welcome googleErr={googleErr} onBypass={DEV_OK ? bypass : undefined} hasVault={hasVault} onDone={() => setPhase(hasVault ? 'locked' : 'setup')} onPasskey={async () => { if (!hasVault) return setPhase('setup'); try { await vault.unlock(); await enter(); } catch (e: any) { if (e.message === 'legacy') return setPhase('locked'); if (e.message === 'corrupt') return setPhase('corrupt'); return e.message === 'wrong' ? 'That passkey didn’t open this vault. Use the passkey you made for ContraClear.' : 'The passkey check was cancelled. Nothing changed.'; } }} />;
    if (phase === 'setup') return <Setup onReady={enter} />;
    if (phase === 'locked') return <Locked onOpen={enter} onCorrupt={() => setPhase('corrupt')} />;
    return null;
  })();
  if (pub) return phase === 'boot' ? pub : <SiteChrome>{pub}</SiteChrome>;

  const signOut = async () => { await lock(); auth.clear(); setPhase('signedout'); };
  const account = (exports?: Exports) => <Account profile={profile} testing={focus} exports={exports} onMethods={() => setMethods(true)} onSignOut={focus ? exitDev : signOut} onDelete={() => setDel(true)} />;
  const has = db.contracts.length > 0, showWs = screen === 'ws' && has;
  // The tutorial step for the screen you're on. It carries on by itself from adding a file to the dashboard.
  const running = screen === 'run' && jobs.length > 0, tutAt = tut === null ? null : showWs ? Math.max(tut, TUT_DASH) : tut >= TUT_DASH ? null : !running ? 0 : jobs.some(j => j.state === 'failed') ? null : 1;
  const addSample = () => { const c = db.contracts.find(x => x.sample) ?? sampleContract(); setDb(d => d.contracts.some(x => x.id === c.id) ? d : { ...d, contracts: [...d.contracts, c] }); setActive(c.id); setWsKey(k => ({ n: k.n + 1, home: false })); setScreen('ws'); };
  return <>
    {removed && <div className="toast" role="status">Removed {removed.c.files[0] || removed.c.name} and everything found in it.<button className="toast-b" onClick={undoRemove}>Undo</button></div>}
    {screen !== 'run' && <ScanStatus jobs={jobs.filter(j => j.input.ocr && (j.state === 'reading' || j.state === 'waiting' || j.state === 'failed'))} contracts={db.contracts} onStop={j => j.state === 'reading' ? ocrAbort.current?.abort() : patch(j.id, { state: 'cancelled' })} onDismiss={j => patch(j.id, { state: 'cancelled' })} onOpen={id => { setActive(id); }} />}
    {clash && <div className="toast" role="status">This profile is linked to {clash}, so it stays that way.<button className="toast-b" onClick={() => { setClash(''); setMethods(true); }}>Change</button><button className="toast-b" onClick={() => setClash('')}>OK</button></div>}
    {count > 0 && <div className="sbar" role="status" style={{ position: 'fixed', zIndex: 96 }}>Locking in <b className="num">0:{String(count).padStart(2, '0')}</b> because you’ve been away.<button className="b" onClick={() => { last.current = Date.now(); setCount(0); }}>Stay unlocked</button></div>}
    {saveErr && <div className="sbar" role="alert" style={{ position: 'fixed', zIndex: 96 }}>This device is out of space for ContraClear. New changes can’t be saved. Export a vault file, then remove old contracts.</div>}
    {showWs ? <Dash key={'dash' + wsKey.n} db={db} setDb={setDb} active={active} setActive={setActive} fileFor={id => files.current.get(id)} onFile={(id, f) => files.current.set(id, f)} onRemove={removeContract} focus={focus} startHome={wsKey.home && !focus} onAdd={() => setScreen('drop')} onLock={lock} onDelete={() => setDel(true)}
        onSample={addSample} onTutorial={() => setTut(TUT_DASH)}
        onSignOut={signOut} profile={profile} setProfile={setProfile} covered={del || methods} account={x => account(x)} />
      : screen === 'run' && jobs.length ? <Processing jobs={jobs} paused={paused} onSkip={() => { skip.current = true; }} onCancel={cancel} onPause={() => setPaused(p => !p)} onOpen={id => openWs(id, !id)} onRetry={retry} onChoose={() => { setJobs([]); setScreen('drop'); }} />
      : <Drop hint={profile.google?.email} over={over} onTutorial={tutAt === null ? () => setTut(0) : undefined} hasContracts={has} onAdd={add} onBack={() => openWs(undefined, true)} />}
    {tutAt !== null && !over && <Tutorial key={'tut' + tutAt} step={tutAt} onSkip={() => setTut(null)} onBack={() => setTut(tutAt - 1)} onNext={() => setTut(tutAt === TUT_LAST ? null : tutAt + 1)} onSample={addSample} />}
    {!showWs && <div className="acct-fix">{account()}</div>}
    {methods && <MethodsPanel profile={profile} setProfile={setProfile} onClose={() => setMethods(false)} />}
    {over && showWs && <div className="ov" style={{ alignItems: 'center', paddingTop: 16, pointerEvents: 'none' }} aria-hidden><div style={{ borderRadius: 24, padding: '40px 56px', background: '#fff', fontSize: 28, fontWeight: 500, boxShadow: '0 24px 60px rgba(0,0,0,.24)' }}>Let go to add it.</div></div>}
    {del && <DeletePanel n={db.contracts.length} onClose={() => setDel(false)} onDelete={async () => { abort.current?.abort(); ocrAbort.current?.abort(); void leaveUpdates(); await vault.destroy(); auth.clear(); net.reset(); setDel(false); setDbRaw(emptyDb()); setHasVault(false); setPhase('deleted'); }} />}
  </>;
}
