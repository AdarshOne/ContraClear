// "Continue with Google", with no server and no Google script on the page. The browser goes to Google, Google sends it
// back with a signed ID token in the part of the address after "#" (which is never sent to any server), and the token
// is verified here. Only the email address, name and photo are asked for, and they're kept only on this device.
// The token is thrown away. Google sign-in says who you are; the vault is still locked by the passkey.

/** The OAuth client ID from Google Cloud. It is public by design; there is no secret. Empty = not set up yet. */
export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || '230962302769-j96n4arouhgiidnje8o6j1i8el24qr7n.apps.googleusercontent.com';
/** Google only sends people back to addresses registered with the client ID. */
const ORIGINS = ['https://adarshsharma.ca'];
export const googleReady = () => !!CLIENT_ID && (ORIGINS.includes(location.origin) || location.hostname === 'localhost');
const REDIRECT = () => location.origin + import.meta.env.BASE_URL;
const KEY = 'cc.google', CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const rand = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');

interface Saved { state: string; nonce: string; updates: boolean; at: number }
const ask = (s: Saved, hint?: string) => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT(), response_type: 'id_token', scope: 'openid email profile', prompt: 'select_account', state: s.state, nonce: s.nonce, ...(hint ? { login_hint: hint } : {}) });
const fresh = (updates = false, tag = ''): Saved => ({ state: tag + rand(), nonce: rand(), updates, at: Date.now() });
export function startGoogle(updates: boolean) { const s = fresh(updates); sessionStorage.setItem(KEY, JSON.stringify(s)); location.assign(ask(s)); }

export type GoogleResult = { email: string; name: string; pic: string; updates: boolean } | { error: string };
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(bytes(s)));
interface Claims { iss: string; aud: string; exp: number; nonce?: string; email?: string; email_verified?: boolean; name?: string; picture?: string }
/** Check that Google signed this token, for this app, for this sign-in, and that it hasn't expired. Throws if not. */
export async function verifyToken(token: string, want: { clientId: string; nonce: string; now?: number }, keys: (JsonWebKey & { kid?: string })[]): Promise<Claims> {
  const [h, p, sig, more] = token.split('.'); if (!sig || more !== undefined) throw new Error('shape');
  const head = json(h) as { alg?: string; kid?: string }, jwk = keys.find(k => k.kid === head.kid); if (head.alg !== 'RS256' || !jwk) throw new Error('key');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(`${h}.${p}`))) throw new Error('signature');
  const c = json(p) as Claims, now = (want.now ?? Date.now()) / 1000;
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss)) throw new Error('issuer');
  if (c.aud !== want.clientId) throw new Error('audience'); if (!c.nonce || c.nonce !== want.nonce) throw new Error('nonce');
  if (!(c.exp > now - 60)) throw new Error('expired'); if (!c.email || c.email_verified !== true) throw new Error('email');
  return c;
}

/** Copy the profile photo once, so it can be shown later without contacting Google. '' if it can't be had. */
async function photo(url?: string): Promise<string> {
  try { if (!url || new URL(url).origin !== 'https://lh3.googleusercontent.com') return ''; const r = await fetch(url, { signal: AbortSignal.timeout(4000), referrerPolicy: 'no-referrer' }), b = await r.blob(); if (!r.ok || !/^image\/(png|jpeg|webp|gif)$/.test(b.type) || b.size > 100_000) return '';
    return await new Promise(res => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.onerror = () => res(''); f.readAsDataURL(b); }); } catch { return ''; }
}

/** Google's answer (the part of the address after "#") checked against the sign-in it should belong to. */
async function accept(q: URLSearchParams, saved: Saved | null): Promise<GoogleResult> {
  const token = q.get('id_token'), err = q.get('error');
  if (!saved || q.get('state') !== saved.state || Date.now() - saved.at > 15 * 60e3) return { error: 'That Google sign-in didn’t start here, or it took too long. Nothing was saved. Try again.' };
  if (err || !token) return { error: err === 'access_denied' ? 'Google sign-in was cancelled. Nothing was saved.' : 'Google couldn’t sign you in. Nothing was saved. Try again, or use a passkey or your email.' };
  let keys; try { const r = await fetch(CERTS); if (!r.ok) throw 0; keys = (await r.json()).keys; } catch { return { error: 'Couldn’t reach Google to confirm the sign-in. Nothing was saved. Check your connection and try again.' }; }
  try { const c = await verifyToken(token, { clientId: CLIENT_ID, nonce: saved.nonce }, keys); return { email: c.email!, name: c.name ?? '', pic: await photo(c.picture), updates: saved.updates }; }
  catch (e) { console.error('Google sign-in rejected:', (e as Error).message); return { error: 'That sign-in couldn’t be confirmed as coming from Google. Nothing was saved. Try again.' }; }
}
const POPUP = 'link.', back = () => new URLSearchParams(location.hash.slice(1)), clean = () => history.replaceState(null, '', location.pathname + location.search);
/** If this page load is Google sending someone back, finish the sign-in. The address bar is cleaned either way. */
export async function finishGoogle(): Promise<GoogleResult | null> {
  const q = back(); if ((!q.get('id_token') && !q.get('error')) || /^(?:link|drive)\./.test(q.get('state') || '')) return null; clean();
  let saved: Saved | null = null; try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { /* unreadable */ } sessionStorage.removeItem(KEY); return accept(q, saved);
}

// Linking from inside the app uses a small window, so the vault stays open and open files stay open. That window hands
// Google's answer to this one over a same-site channel, and it's this window that checks it.
let stop: (() => void) | null = null;
export const cancelLink = () => stop?.();
const BLOCKED = { error: 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.' }, SLOW = { error: 'That took too long. Nothing was saved. Try again.' };
/** Open Google in a small window and wait for one message on `channel` that `read` accepts. */
function popup<T>(url: string, channel: string, size: [number, number], read: (data: any) => Promise<T> | undefined): Promise<T | { error: string } | null> {
  stop?.(); const [w, h] = size, win = open(url, '_blank', `popup,width=${w},height=${h},left=${Math.round(screenX + (outerWidth - w) / 2)},top=${Math.round(screenY + 60)}`);
  if (!win) return Promise.resolve(BLOCKED);
  return new Promise(res => {
    const ch = new BroadcastChannel(channel), end = (r: T | { error: string } | null) => { stop = null; clearTimeout(t); ch.close(); res(r); }, t = setTimeout(() => end(SLOW), 10 * 60e3);
    stop = () => { try { win.close(); } catch { /* already gone */ } end(null); };
    ch.onmessage = async e => { const got = read(e.data); if (!got) return; ch.onmessage = null; end(await got); };
  });
}
export function linkGoogle(): Promise<GoogleResult | null> {
  const s = fresh(false, POPUP); return popup(ask(s), KEY, [480, 680], d => { const q = new URLSearchParams(String(d)); return q.get('state') === s.state ? accept(q, s) : undefined; });
}

// ---- Permission for one Google service, asked only when it's used. The key lasts an hour, in memory only. ----
const permit = (state: string, scope: string, hint?: string) => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT(), response_type: 'token', scope, state, include_granted_scopes: 'false', ...(hint ? { login_hint: hint } : {}) });
const kept = new Map<string, { token: string; until: number }>();
export const forget = (scope?: string) => { if (scope) kept.delete(scope); else kept.clear(); };
export async function getToken(scope: string, hint?: string): Promise<{ token: string } | { error: string } | null> {
  const k = kept.get(scope); if (k && k.until > Date.now() + 60e3) return { token: k.token };
  const state = POPUP + rand();
  return popup<{ token: string } | { error: string }>(permit(state, scope, hint), KEY, [480, 680], d => { const q = new URLSearchParams(String(d)); if (q.get('state') !== state) return; const token = q.get('access_token');
    return Promise.resolve(!token || !(q.get('scope') || '').split(' ').includes(scope) ? { error: 'Google didn’t give permission, so nothing was added. Try again and allow access when Google asks.' } : (kept.set(scope, { token, until: Date.now() + (+(q.get('expires_in') || 0)) * 1000 }), { token })); });
}

/** Google Drive's file picker needs an API key too (public by design, not a secret: in Google Cloud it's limited to this site and to the Picker). Empty = not set up. */
const PICKER_KEY: string = 'AIzaSyDGPPgOLzeSuxZrJPhqBRc_Z-6ZxBmVVyI', DRIVE = 'drive.';
export const driveReady = () => googleReady() && !!PICKER_KEY;
/** Let the person pick files in Drive. Only the files they pick are visible to ContraClear (scope drive.file). */
export function pickFromDrive(hint?: string): Promise<{ files: File[]; failed: string[] } | { error: string } | null> {
  const state = DRIVE + rand();
  return popup<{ files: File[]; failed: string[] } | { error: string } | null>(permit(state, 'https://www.googleapis.com/auth/drive.file', hint), 'cc.drive', [1000, 720], d => d?.state !== state ? undefined : Promise.resolve(d.files ? { files: d.files, failed: d.failed } : d.error ? { error: d.error === 'denied' ? 'Google didn’t give permission, so no files were added.' : 'Google Drive didn’t open. Check your connection and try again.' } : null));
}

/** In one of those small windows: pass the answer on and close, or go on to the Drive picker. True when this page load was one. */
export function handBack(): boolean {
  const q = back(), state = q.get('state') || '';
  if (state.startsWith(DRIVE)) { clean(); if (!q.get('access_token')) { const ch = new BroadcastChannel('cc.drive'); ch.postMessage({ state, error: 'denied' }); setTimeout(() => close(), 50); return true; }
    location.replace(import.meta.env.BASE_URL + 'picker/#' + new URLSearchParams({ state, access_token: q.get('access_token')!, key: PICKER_KEY, app: CLIENT_ID.split('-')[0] })); return true; }
  if (!state.startsWith(POPUP)) return false; clean(); const ch = new BroadcastChannel(KEY); ch.postMessage(q.toString()); setTimeout(() => { ch.close(); close(); }, 50); return true;
}
