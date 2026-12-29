// The account corner, bottom left: who you are, export, sign-in methods, sign out, delete account.
import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, Fingerprint, KeyRound, LogOut, Mail, Sheet, Trash2, User } from 'lucide-react';
import { download } from '../lib/exporters';
import { cancelLink, googleReady, linkGoogle } from '../lib/google';
import { label, type Profile } from '../lib/profile';
import { vault } from '../lib/vault';
import { EMAIL, GoogleG, pkMsg } from './Gate';
import { Modal } from './kit';
import { MenuBox } from './menu';
export interface Exports { csv: () => void; cal?: () => void; file: () => void }
export function Account({ profile, testing, exports, onMethods, onSignOut, onDelete }: { profile: Profile; testing?: boolean; exports?: Exports; onMethods: () => void; onSignOut: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false), p = testing ? { title: 'Testing mode', email: 'Sign-in skipped', pic: '', letter: '' } : label(profile);
  const it = (text: string, icon: ReactNode, run: () => void) => <button className="d-mi" role="menuitem" onClick={() => { setOpen(false); run(); }}>{icon}{text}</button>, I = { size: 16, 'aria-hidden': true } as const;
  return <div className="acct"><button className="acct-b" aria-haspopup="menu" aria-expanded={open} title={p.email || undefined} onClick={() => setOpen(!open)}>
    <span className="acct-p" aria-hidden>{p.pic ? <img src={p.pic} alt="" /> : p.letter || <User size={16} />}</span>
    <span className="vh">Account: </span><span className="acct-t"><b>{p.title}</b>{p.email && <small>{p.email}</small>}</span></button>
    {open && <MenuBox label="Account" className="acct-m" onClose={() => setOpen(false)}>
      {exports && <><div className="d-ml">Export</div>{it('Spreadsheet (CSV)', <Sheet {...I} />, exports.csv)}{exports.cal && it('Calendar file (.ics)…', <CalendarDays {...I} />, exports.cal)}{it('Encrypted vault file…', <KeyRound {...I} />, exports.file)}<hr /></>}
      {!testing && it('Sign-in methods…', <Fingerprint {...I} />, onMethods)}
      {it(testing ? 'Exit testing mode' : 'Sign out', <LogOut {...I} />, onSignOut)}
      {!testing && it('Delete account…', <Trash2 {...I} />, onDelete)}
    </MenuBox>}
  </div>;
}

/** Passkey, Google and email, all leading to the same profile and the same vault. */
export function MethodsPanel({ profile, setProfile, onClose }: { profile: Profile; setProfile: (p: Profile) => void; onClose: () => void }) {
  const [pk, setPk] = useState<'' | 'passkey' | 'device'>(''), [rk, setRk] = useState(''), [saved, setSaved] = useState(false), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [edit, setEdit] = useState(false), [mail, setMail] = useState('');
  useEffect(() => { vault.info().then(i => setPk(i.kind), () => {}); return cancelLink; }, []);
  const google = async () => { setErr(''); setBusy('google'); const r = await linkGoogle(); setBusy(''); if (!r) return; if ('error' in r) return setErr(r.error); setProfile({ ...profile, google: { email: r.email, name: r.name, pic: r.pic } }); };
  const passkey = async () => { setErr(''); setBusy('passkey'); try { const r = await vault.rekey(profile.google?.email || profile.email || ''); setPk(r.kind); setRk(r.rk); if (r.kind === 'device') setErr('This device made a passkey, but it can’t lock a vault with it. Your vault still opens on this browser without one.'); } catch (e: any) { setErr(e?.message === 'cancelled' ? 'The passkey wasn’t made. Nothing changed.' : pkMsg(e)); } setBusy(''); };
  const save = (e: React.FormEvent) => { e.preventDefault(); if (!EMAIL.test(mail.trim())) return setErr('Enter a full email address, like you@example.com.'); setProfile({ ...profile, email: mail.trim() }); setEdit(false); setErr(''); };
  const row = (icon: ReactNode, name: string, state: ReactNode, act?: ReactNode) => <li><span className="mth-i" aria-hidden>{icon}</span><span className="x">{name}<small>{state}</small></span>{act}</li>;
  if (rk) return <Modal label="New recovery key" onClose={() => { if (saved) onClose(); }} style={{ width: 520 }}><h2 className="ph">Save your new recovery key</h2>{err && <p className="pp" role="alert">{err}</p>}<p className="pp">{pk === 'passkey' ? 'Your passkey now locks the vault. ' : ''}Your old recovery key has stopped working. This one is shown once. If you lose your passkey and this key, nobody can get your contracts back.</p>
    <div className="keyb num" aria-label="Recovery key">{rk}</div><label className="cbx"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /><span>I have saved this somewhere safe</span></label>
    <div className="acts"><button className="b" onClick={() => download('ContraClear-recovery-key.txt', `ContraClear recovery key\n\n${rk}\n\nKeep this somewhere safe. It opens your vault if you lose your passkey.\n`, 'text/plain')}>Download</button><button className="b pri" disabled={!saved} onClick={() => { setRk(''); setSaved(false); }}>Done</button></div></Modal>;
  const g = profile.google;
  return <Modal label="Sign-in methods" onClose={onClose} style={{ width: 520 }}><h2 className="ph">Sign-in methods</h2>
    <p className="pp">Link them all and you get the same profile whichever one you use. Your passkey is what unlocks your contracts.</p>
    <ul className="lst mth">
      {row(<KeyRound size={18} />, 'Passkey', pk === 'passkey' ? 'Locks your vault on this device' : pk ? 'Not set up. Anyone using this browser could open your vault.' : '…', pk && <button className="b" disabled={!!busy} onClick={passkey}>{busy === 'passkey' ? 'Waiting…' : pk === 'passkey' ? 'Replace' : 'Add'}</button>)}
      {row(<GoogleG />, 'Google', busy === 'google' ? 'Finish in the Google window' : g ? g.email : googleReady() ? 'Not linked' : 'Isn’t set up on this copy of ContraClear', busy === 'google' ? <button className="b" onClick={cancelLink}>Cancel</button> : g ? <button className="b" disabled={!!busy} onClick={() => setProfile({ ...profile, google: undefined })}>Unlink</button> : googleReady() && <button className="b" disabled={!!busy} onClick={google}>Link</button>)}
      {row(<Mail size={18} />, 'Email', edit ? 'Used to show who is signed in' : profile.email || 'Not linked', !edit && <span className="mth-a">{profile.email && <button className="b" onClick={() => setProfile({ ...profile, email: undefined })}>Unlink</button>}<button className="b" onClick={() => { setMail(profile.email || ''); setErr(''); setEdit(true); }}>{profile.email ? 'Change' : 'Add'}</button></span>)}
    </ul>
    {edit && <form onSubmit={save} noValidate className="mth-f"><div className="fld"><label htmlFor="mth-e">Email</label><input id="mth-e" type="email" autoFocus autoComplete="email" placeholder="you@example.com" value={mail} onChange={e => { setMail(e.target.value); setErr(''); }} /></div><button type="button" className="b" onClick={() => { setEdit(false); setErr(''); }}>Cancel</button><button className="b">Save</button></form>}
    {err && <p className="pp" role="alert">{err}</p>}
    <div className="acts"><button className="b pri" onClick={onClose}>Done</button></div></Modal>;
}
