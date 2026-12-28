// The only server code in ContraClear: joining and leaving the email updates list. A Cloudflare Pages Function at
// /contraclear/api/updates, storing in the D1 database bound as DB (wrangler.toml, db/updates.sql).
// It never receives anything about a contract. No IP address is stored.
interface Stmt { bind(...v: unknown[]): Stmt; run(): Promise<unknown>; first<T>(): Promise<T | null> }
interface Ctx { request: Request; env: { DB: { prepare(sql: string): Stmt } } }
/** The words next to the box, by version. Add a new version when they change; never edit an old one. */
export const CONSENT: Record<string, string> = { '2026-12-28': 'Email me occasional updates about ContraClear and new tools from Adarsh Sharma. I can unsubscribe anytime.' };
const ORIGIN = 'https://adarshsharma.ca', PER_DAY = 500; // a flood of fake sign-ups stops here
const say = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status, headers: { 'cache-control': 'no-store' } });
const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function read(req: Request): Promise<Record<string, unknown> | null> {
  if (req.headers.get('origin') !== ORIGIN || !req.headers.get('content-type')?.startsWith('application/json')) return null;
  const t = await req.text(); if (t.length > 1000) return null; try { const b = JSON.parse(t); return b && typeof b === 'object' ? b : null; } catch { return null; }
}
const token = (b: Record<string, unknown>) => typeof b.token === 'string' && /^[0-9a-f]{64}$/.test(b.token) ? b.token : '';

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  const b = await read(request), t = b && token(b), email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!b || !t || email.length > 254 || !/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z0-9-]{2,}$/.test(email)) return say(400, 'invalid');
  const words = CONSENT[String(b.consent)], source = ['google', 'passkey', 'email'].includes(String(b.source)) ? String(b.source) : ''; if (!words || !source) return say(400, 'invalid');
  const now = new Date(), day = await env.DB.prepare('SELECT COUNT(*) AS n FROM subscribers WHERE joined_at >= ?').bind(new Date(now.getTime() - 864e5).toISOString()).first<{ n: number }>();
  if ((day?.n ?? 0) >= PER_DAY) return say(429, 'busy');
  await env.DB.prepare('INSERT INTO subscribers (token_hash, email, source, consent, joined_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (token_hash) DO NOTHING').bind(await hash(t), email, source, words, now.toISOString()).run();
  return say(200);
}
/** Leave the list. The address is deleted, not just marked. The answer is the same whether or not it was there. */
export async function onRequestDelete({ request, env }: Ctx): Promise<Response> {
  const b = await read(request), t = b && token(b); if (!t) return say(400, 'invalid');
  await env.DB.prepare('DELETE FROM subscribers WHERE token_hash = ?').bind(await hash(t)).run(); return say(200);
}
