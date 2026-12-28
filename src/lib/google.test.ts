import { beforeAll, describe, expect, test } from 'vitest';
import { verifyToken } from './google';
const b64 = (x: Uint8Array | object) => btoa(String.fromCharCode(...(x instanceof Uint8Array ? x : new TextEncoder().encode(JSON.stringify(x))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const now = 1_800_000_000_000, good = { iss: 'https://accounts.google.com', aud: 'me', exp: now / 1000 + 3000, nonce: 'n', email: 'a@b.ca', email_verified: true }, want = { clientId: 'me', nonce: 'n', now };
let pair: CryptoKeyPair, keys: (JsonWebKey & { kid: string })[];
const sign = async (claims: object, head: object = { alg: 'RS256', kid: 'k1' }) => { const m = `${b64(head)}.${b64(claims)}`; return `${m}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(m))))}`; };
beforeAll(async () => { pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']); keys = [{ ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' }]; });
describe('Google ID token', () => {
  test('accepts a genuine one', async () => { expect((await verifyToken(await sign(good), want, keys)).email).toBe('a@b.ca'); });
  test.each([['another app', { aud: 'other' }, 'audience'], ['another sign-in', { nonce: 'x' }, 'nonce'], ['no nonce', { nonce: undefined }, 'nonce'], ['another issuer', { iss: 'https://evil.example' }, 'issuer'], ['expired', { exp: now / 1000 - 3600 }, 'expired'], ['an unverified email', { email_verified: false }, 'email']])('rejects %s', async (_n, change, why) => { await expect(verifyToken(await sign({ ...good, ...change }), want, keys)).rejects.toThrow(why); });
  test('rejects changed contents', async () => { const [h, , s] = (await sign(good)).split('.'); await expect(verifyToken(`${h}.${b64({ ...good, email: 'evil@b.ca' })}.${s}`, want, keys)).rejects.toThrow('signature'); });
  test('rejects an unsigned token and an unknown key', async () => { await expect(verifyToken(await sign(good, { alg: 'none', kid: 'k1' }), want, keys)).rejects.toThrow('key'); await expect(verifyToken(await sign(good, { alg: 'RS256', kid: 'k2' }), want, keys)).rejects.toThrow('key'); });
});
