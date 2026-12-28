// Joining and leaving the email updates list (server side: functions/contraclear/api/updates.ts). Used only when someone
// ticks the box. Sends the email address and nothing else. If the network is down, it's tried again on the next visit.
export const CONSENT_V = '2026-12-28';
export const CONSENT_TEXT = 'Email me occasional updates about ContraClear and new tools from Adarsh Sharma. I can unsubscribe anytime.';
export type Source = 'google' | 'passkey' | 'email';
interface Saved { token: string; email: string; source: Source; consent: string; state: 'joining' | 'joined' | 'leaving' }
const KEY = 'cc.upd', URL_ = import.meta.env.BASE_URL + 'api/updates';
const get = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const put = (s: Saved | null) => { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* storage off */ } };
const send = async (method: string, body: object) => { const r = await fetch(URL_, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); return r?.status ?? 0; };

export const onList = () => { const s = get(); return !!s && s.state !== 'leaving'; };
/** Finish whatever is still waiting: a sign-up, or a request to leave. */
export async function syncUpdates(): Promise<boolean> {
  const s = get(); if (!s || s.state === 'joined') return true;
  const st = s.state === 'joining' ? await send('POST', { token: s.token, email: s.email, source: s.source, consent: s.consent }) : await send('DELETE', { token: s.token });
  if (get()?.token !== s.token || get()?.state !== s.state) return syncUpdates(); // changed their mind meanwhile
  if (st === 200) { put(s.state === 'joining' ? { ...s, state: 'joined' } : null); return true; }
  if (st === 400) put(null); return false;
}
export function joinUpdates(email: string, source: Source): Promise<boolean> {
  const was = get(); if (was && was.state !== 'leaving' && was.email === email) return syncUpdates();
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  put({ token, email, source, consent: CONSENT_V, state: 'joining' }); return syncUpdates();
}
/** Leave the list; the address is deleted there. True when that's done, false when it will be tried again next time. */
export function leaveUpdates(): Promise<boolean> { const s = get(); if (!s) return Promise.resolve(true); put({ ...s, state: 'leaving' }); return syncUpdates(); }
