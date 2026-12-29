// Google Calendar, straight from the browser. ContraClear makes its own calendar ("ContraClear") and can only see and
// change that one (scope calendar.app.created), never the person's other calendars. Each date has a fixed ID worked out
// from its contract and clause, so sending again updates the event instead of adding a second one.
import type { CalEvent } from './exporters';
import { reminderDays, rrule } from './exporters';
import { addDays, fromIso, iso } from './dates';
export const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const API = 'https://www.googleapis.com/calendar/v3/calendars';
export class CalError extends Error { constructor(public code: 'expired' | 'off' | 'denied' | 'network' | 'other') { super(code); } }
/** Google allows only 0-9 and a-v in an event ID; hex fits. */
export async function eventId(uid: string) { return 'cc' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
export const eventBody = (id: string, e: CalEvent, rem: string, timeZone: string) => ({ id, status: 'confirmed', summary: e.title, description: e.desc, start: { date: e.date, timeZone }, end: { date: iso(addDays(fromIso(e.date), 1)), timeZone }, recurrence: e.recur ? [rrule(e)] : [], transparency: 'transparent', reminders: { useDefault: false, overrides: reminderDays(rem).map(d => ({ method: 'popup', minutes: d * 1440 })) } });
async function call(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  let r: Response; try { r = await fetch(API + path, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); } catch { throw new CalError('network'); }
  const json = await r.json().catch(() => null), why = JSON.stringify(json?.error ?? '');
  if (r.status === 401) throw new CalError('expired'); if (r.status === 403) throw new CalError(/accessNotConfigured|SERVICE_DISABLED|has not been used/.test(why) ? 'off' : /rateLimit|quota/i.test(why) ? 'other' : 'denied'); if (r.status >= 500 || r.status === 429) throw new CalError('other');
  return { status: r.status, json };
}
const gone = (s: number) => s === 404 || s === 410;
/** Put `on` into the calendar and take `off` out. Returns the calendar's ID (a new one if the old one was deleted). */
export async function sync(token: string, calId: string | undefined, on: CalEvent[], off: CalEvent[], rem: string, step: (n: number) => void): Promise<string> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (calId && gone((await call(token, 'GET', '/' + encodeURIComponent(calId))).status)) calId = undefined;
  const fresh = !calId; if (!calId) { const r = await call(token, 'POST', '', { summary: 'ContraClear', description: 'Dates from your contracts, added by ContraClear. Not legal advice.', timeZone }); if (!r.json?.id) throw new CalError('other'); calId = r.json.id as string; }
  const cal = '/' + encodeURIComponent(calId) + '/events';
  try {
    for (const [i, e] of on.entries()) {
      step(i + 1); const id = await eventId(e.uid), b = eventBody(id, e, rem, timeZone), put = () => call(token, 'PUT', `${cal}/${id}`, b), post = () => call(token, 'POST', cal, b);
      let r = fresh ? await post() : await put(); if (!fresh && gone(r.status)) r = await post(); if (r.status === 409) r = await put(); if (r.status >= 400) throw new CalError('other');
    }
    if (!fresh) for (const e of off) await call(token, 'DELETE', `${cal}/${await eventId(e.uid)}`);
  } catch (e) { if (e instanceof CalError) (e as CalError & { cal?: string }).cal = calId; throw e; } // keep the calendar that was made, so trying again doesn't make another
  return calId;
}
