import { beforeEach, describe, expect, test, vi } from 'vitest';
import { CONSENT, onRequestDelete, onRequestPost } from '../../functions/contraclear/api/updates';
import { CONSENT_TEXT, CONSENT_V, joinUpdates, leaveUpdates, onList, syncUpdates } from './updates';
// A stand-in for D1 that understands the four statements the function uses.
let rows: { h: string; email: string; source: string; consent: string; at: string }[] = [];
const DB = { prepare: (sql: string) => { let v: any[] = []; const s: any = { bind: (...x: any[]) => { v = x; return s; }, first: async () => ({ n: rows.filter(r => r.at >= v[0]).length }), run: async () => { if (sql.startsWith('INSERT')) { if (!rows.some(r => r.h === v[0])) rows.push({ h: v[0], email: v[1], source: v[2], consent: v[3], at: v[4] }); } else rows = rows.filter(r => r.h !== v[0]); } }; return s; } };
const T = 'a'.repeat(64), ok = { token: T, email: ' Me@Example.ca ', source: 'email', consent: CONSENT_V };
const req = (method: string, body: unknown, h: Record<string, string> = {}) => ({ request: new Request('https://adarshsharma.ca/contraclear/api/updates', { method, headers: { origin: 'https://adarshsharma.ca', 'content-type': 'application/json', ...h }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env: { DB } });
const store = new Map<string, string>(); let up = true;
beforeEach(() => { rows = []; store.clear(); up = true; vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, x: string) => store.set(k, x), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('fetch', async (_u: string, o: any) => { if (!up) throw new Error('offline'); const r = req(o.method, o.body); return o.method === 'POST' ? onRequestPost(r) : onRequestDelete(r); }); });
describe('the updates list', () => {
  test('the words on screen are the words recorded', () => { expect(CONSENT[CONSENT_V]).toBe(CONSENT_TEXT); });
  test('joining keeps the address, the words agreed to and the time, and not the token itself', async () => { expect((await onRequestPost(req('POST', ok))).status).toBe(200); expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ email: 'me@example.ca', source: 'email', consent: CONSENT_TEXT }); expect(rows[0].h).not.toBe(T); expect(Date.parse(rows[0].at)).toBeGreaterThan(0); });
  test.each([['a bad address', { ...ok, email: 'nope' }], ['no consent wording', { ...ok, consent: 'x' }], ['a bad token', { ...ok, token: 'x' }], ['no source', { ...ok, source: 'bot' }], ['junk', '{']])('refuses %s', async (_n, b) => { expect((await onRequestPost(req('POST', b))).status).toBe(400); expect(rows).toHaveLength(0); });
  test('refuses other websites, and stops a flood', async () => { expect((await onRequestPost(req('POST', ok, { origin: 'https://evil.example' }))).status).toBe(400); rows = Array.from({ length: 500 }, (_, i) => ({ h: 'h' + i, email: '', source: '', consent: '', at: new Date().toISOString() })); expect((await onRequestPost(req('POST', ok))).status).toBe(429); });
  test('in the browser: join once, leave, and the address is gone', async () => { expect(await joinUpdates('a@b.ca', 'passkey')).toBe(true); await joinUpdates('a@b.ca', 'passkey'); expect(rows).toHaveLength(1); expect(onList()).toBe(true); expect(await leaveUpdates()).toBe(true); expect(rows).toHaveLength(0); expect(onList()).toBe(false); expect(store.size).toBe(0); });
  test('offline: both joining and leaving are finished on the next visit', async () => { up = false; expect(await joinUpdates('a@b.ca', 'google')).toBe(false); up = true; expect(await syncUpdates()).toBe(true); expect(rows).toHaveLength(1); up = false; expect(await leaveUpdates()).toBe(false); expect(onList()).toBe(false); up = true; await syncUpdates(); expect(rows).toHaveLength(0); });
});
