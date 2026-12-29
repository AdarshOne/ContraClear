// One profile, however you sign in. It lives in the vault (encrypted, separate from the contracts, so it never travels
// in a shared vault file). Unlocking the vault proves it's you, so whatever you signed in with is linked then.
import { auth } from '../ui/Gate';
import { vault } from './vault';
export interface Google { email: string; name: string; pic: string }
export interface Profile { google?: Google; email?: string; /** The calendar ContraClear made in Google Calendar. */ gcal?: string }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Fold this sign-in into the profile. A different account never replaces a linked one by itself; `clash` says so. */
export function merge(p: Profile, via: 'google' | 'email' | '', who: Google): { profile: Profile; clash?: string } {
  if (!via || !who.email) return { profile: p };
  if (via === 'google') { if (p.google && !same(p.google.email, who.email)) return { profile: p, clash: p.google.email }; return { profile: { ...p, google: { email: who.email, name: who.name || p.google?.name || '', pic: who.pic || p.google?.pic || '' } } }; }
  if (p.email && !same(p.email, who.email)) return { profile: p, clash: p.email }; return { profile: { ...p, email: who.email } };
}
export const label = (p: Profile) => { const g = p.google, email = g?.email || p.email || ''; return { title: g?.name || email || 'Signed in with a passkey', email: g?.name ? email : '', pic: g?.pic || '', letter: (g?.name || email)[0]?.toUpperCase() ?? '' }; };
export async function openProfile() { const p = await vault.loadProfile<Profile>().catch(() => null) ?? {}, m = merge(p, auth.via(), { email: auth.email(), ...auth.profile() }); await vault.saveProfile(m.profile); return m; }
