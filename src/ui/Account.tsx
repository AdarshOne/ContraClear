// Who is signed in, bottom left, with one choice: sign out. Name and photo come from Google sign-in and are kept on this device.
import { useState } from 'react';
import { LogOut, User } from 'lucide-react';
import { auth } from './Gate';
import { MenuBox } from './menu';
export function Account({ onSignOut }: { onSignOut: () => void }) {
  const [open, setOpen] = useState(false), email = auth.email(), { name, pic } = auth.profile(), title = name || email || 'Signed in with a passkey';
  return <div className="acct"><button className="acct-b" aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${title}`} title={email || undefined} onClick={() => setOpen(!open)}>
    <span className="acct-p" aria-hidden>{pic ? <img src={pic} alt="" /> : name || email ? (name || email)[0].toUpperCase() : <User size={16} />}</span>
    <span className="acct-t"><b>{title}</b>{name && email && <small>{email}</small>}</span></button>
    {open && <MenuBox label="Account" className="acct-m" onClose={() => setOpen(false)}><button className="d-mi" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }}><LogOut size={16} aria-hidden />Sign out</button></MenuBox>}
  </div>;
}
