import { describe, it, expect } from 'vitest';
import { fetchPinned, isPrivateIp, isPublicHttpUrl, isPlainEmailAddress, isSafeMailHeaderValue } from './safe-url.js';

describe('isPrivateIp', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fd00::1', 'fdaa::3', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::127.0.0.1',
    '64:ff9b::a9fe:a9fe', '2002:7f00:1::', 'ff02::1',
  ])(
    'blocks %s',
    (ip) => expect(isPrivateIp(ip)).toBe(true)
  );
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700::1111'])('allows %s', (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe('isPublicHttpUrl', () => {
  it('rejects non-http schemes and local hosts', async () => {
    expect(await isPublicHttpUrl('file:///etc/passwd')).toBe(false);
    expect(await isPublicHttpUrl('javascript:alert(1)')).toBe(false);
    expect(await isPublicHttpUrl('http://localhost:4000/health')).toBe(false);
    expect(await isPublicHttpUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(await isPublicHttpUrl('http://[::1]/')).toBe(false);
    expect(await isPublicHttpUrl('http://[::ffff:127.0.0.1]:4000/')).toBe(false);
    expect(await isPublicHttpUrl('http://[::ffff:169.254.169.254]/')).toBe(false);
    expect(await isPublicHttpUrl('http://[64:ff9b::a9fe:a9fe]/')).toBe(false);
    expect(await isPublicHttpUrl('not a url')).toBe(false);
  });
  it('allows a public IP', async () => {
    expect(await isPublicHttpUrl('https://8.8.8.8/unsubscribe')).toBe(true);
  });
});

describe('mailto checks', () => {
  it('rejects header injection and lists of addresses', () => {
    expect(isSafeMailHeaderValue('unsubscribe\r\nBcc: victim@example.com')).toBe(false);
    expect(isPlainEmailAddress('a@example.com, b@example.com')).toBe(false);
    expect(isPlainEmailAddress('unsub@list.example.com')).toBe(true);
  });
});

describe('fetchPinned', () => {
  it.each(['http://169.254.169.254/latest/meta-data', 'http://[::ffff:127.0.0.1]:4000/', 'http://localhost:4000/health', 'file:///etc/passwd'])(
    'refuses %s without connecting',
    async (url) => {
      await expect(fetchPinned(url, { method: 'GET', headers: {} })).rejects.toThrow();
    }
  );
});
