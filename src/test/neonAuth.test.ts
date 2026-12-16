import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  isUuid,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../../api/_lib/neon';

describe('Neon auth & session security helpers', () => {
  it('hashes passwords with random scrypt salts and verifies securely', async () => {
    const hashA = await hashPassword('MiClaveSegura123');
    const hashB = await hashPassword('MiClaveSegura123');

    expect(hashA).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword('MiClaveSegura123', hashA)).toBe(true);
    expect(await verifyPassword('otraClave', hashA)).toBe(false);
    expect(await verifyPassword('MiClaveSegura123', 'formato-invalido')).toBe(false);
  });

  it('signs and verifies HMAC session tokens and rejects tampering', () => {
    const secret = crypto.createHash('sha256').update('test-secret-key').digest();
    const token = signSessionToken(
      { sub: '11111111-1111-4111-8111-111111111111', email: 'ana@demo.com', name: 'Ana' },
      secret,
    );

    const parsed = verifySessionToken(token, secret);
    expect(parsed?.email).toBe('ana@demo.com');
    expect(parsed?.name).toBe('Ana');

    const wrongSecret = crypto.createHash('sha256').update('wrong-secret').digest();
    expect(verifySessionToken(token, wrongSecret)).toBeNull();

    const [body, sig] = token.split('.');
    const tamperedBody = Buffer.from(
      JSON.stringify({ sub: 'admin', email: 'evil@demo.com', name: 'Evil', exp: 9999999999 }),
    ).toString('base64url');
    expect(verifySessionToken(`${tamperedBody}.${sig}`, secret)).toBeNull();
    expect(verifySessionToken(`${body}.bad_sig`, secret)).toBeNull();
  });

  it('validates UUIDv4 strings', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid('reel_abc123')).toBe(false);
  });
});
