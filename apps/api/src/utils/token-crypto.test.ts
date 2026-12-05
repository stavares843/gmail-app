import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { encryptToken, decryptToken } from './token-crypto.js';

describe('token encryption', () => {
  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');
  });

  it('round-trips a token and does not store it in plain text', () => {
    const stored = encryptToken('ya29.secret-access-token');
    expect(stored.startsWith('enc:v1:')).toBe(true);
    expect(stored).not.toContain('secret-access-token');
    expect(decryptToken(stored)).toBe('ya29.secret-access-token');
  });

  it('uses a new IV each time', () => {
    expect(encryptToken('same')).not.toBe(encryptToken('same'));
  });

  it('reads tokens saved before encryption as they are', () => {
    expect(decryptToken('1//legacy-refresh-token')).toBe('1//legacy-refresh-token');
  });

  it('rejects a tampered value', () => {
    const stored = encryptToken('token');
    const tampered = stored.slice(0, -4) + (stored.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(() => decryptToken(tampered)).toThrow();
  });

  it('rejects a truncated auth tag', () => {
    const [iv, tag, data] = encryptToken('token').slice('enc:v1:'.length).split('.');
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
    expect(() => decryptToken(`enc:v1:${iv}.${short}.${data}`)).toThrow();
  });

  it('keeps empty refresh tokens empty', () => {
    expect(encryptToken('')).toBe('');
  });
});
