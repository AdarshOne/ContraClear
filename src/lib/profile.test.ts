import { describe, expect, test, vi } from 'vitest';
vi.mock('../ui/Gate', () => ({ auth: {} }));
import { label, merge } from './profile';
const G = { email: 'priya@shop.ca', name: 'Priya Raman', pic: 'data:x' };
describe('one profile', () => {
  test('each way of signing in is added to the same profile', () => { const a = merge({}, 'email', { email: 'p@work.ca', name: '', pic: '' }).profile, b = merge(a, 'google', G).profile; expect(b).toEqual({ email: 'p@work.ca', google: G }); expect(merge(b, '', { email: '', name: '', pic: '' }).profile).toBe(b); expect(label(b)).toMatchObject({ title: 'Priya Raman', email: 'priya@shop.ca' }); });
  test('a different account never replaces the linked one', () => { const p = { google: G }, m = merge(p, 'google', { email: 'other@x.ca', name: 'Other', pic: '' }); expect(m.profile).toBe(p); expect(m.clash).toBe('priya@shop.ca'); expect(merge({ email: 'a@b.ca' }, 'email', { email: 'c@d.ca', name: '', pic: '' }).clash).toBe('a@b.ca'); });
  test('signing in again refreshes the name and photo, and keeps them when Google sends none', () => { expect(merge({ google: G }, 'google', { ...G, email: 'PRIYA@shop.ca', name: 'P. Raman' }).profile.google!.name).toBe('P. Raman'); expect(merge({ google: G }, 'google', { ...G, name: '', pic: '' }).profile.google).toEqual(G); });
  test('passkey only', () => { expect(label({}).title).toBe('Signed in with a passkey'); });
});
