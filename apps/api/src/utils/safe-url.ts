import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';

// Unsubscribe links come from emails, so anyone can send one. Before the server
// opens a link, check that it only goes to the public internet and not to
// localhost, the cloud metadata service or other private addresses (SSRF).

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

const PRIVATE_V4: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // includes the cloud metadata address 169.254.169.254
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
];

/** Parses an IPv6 address (including :: and an embedded dotted IPv4 tail) into 16 bytes. */
function ipv6Bytes(ip: string): number[] | null {
  let text = ip.toLowerCase().split('%')[0];
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const n = ipv4ToInt(dotted[1]);
    text = text.slice(0, -dotted[1].length) + ((n >>> 16) & 0xffff).toString(16) + ':' + (n & 0xffff).toString(16);
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const v = parseInt(g, 16);
    bytes.push(v >> 8, v & 0xff);
  }
  return bytes.length === 16 ? bytes : null;
}

const v4FromBytes = (b: number[]) => b.join('.');

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    return PRIVATE_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (net.isIPv6(ip)) {
    const b = ipv6Bytes(ip);
    if (!b) return true;
    const zeros = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
    // Forms that carry an IPv4 address: check that address instead
    if (zeros(0, 10) && b[10] === 0xff && b[11] === 0xff) return isPrivateIp(v4FromBytes(b.slice(12))); // ::ffff:a.b.c.d
    if (zeros(0, 12)) return true; // ::, ::1 and the deprecated ::a.b.c.d
    if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && zeros(4, 12)) return isPrivateIp(v4FromBytes(b.slice(12))); // 64:ff9b::/96 NAT64
    if (b[0] === 0x20 && b[1] === 0x02) return isPrivateIp(v4FromBytes(b.slice(2, 6))); // 2002::/16 6to4
    // Otherwise only global unicast (2000::/3) is public
    return (b[0] & 0xe0) !== 0x20;
  }
  return true; // not an IP at all: treat as unsafe
}

/** Resolves a host and returns its addresses only if every one of them is public. */
export async function resolvePublic(host: string): Promise<{ address: string; family: number }[] | null> {
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) return null;
  if (net.isIP(host)) return isPrivateIp(host) ? null : [{ address: host, family: net.isIP(host) }];
  try {
    const addrs = await dns.lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address)) ? addrs : null;
  } catch {
    return null;
  }
}

/** True when the URL is http(s) and every address its host resolves to is public. */
export async function isPublicHttpUrl(raw: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  return (await resolvePublic(url.hostname.replace(/^\[|\]$/g, ''))) !== null;
}

/**
 * Makes one HTTP(S) request, connecting only to an address that was checked
 * in the same step. The browser's own DNS lookup is never used, so a host
 * can't answer with a public address for the check and a private one for the
 * connection (DNS rebinding). Redirects are returned, not followed: the
 * browser requests the new URL, which goes through this check again.
 */
export function fetchPinned(
  raw: string,
  init: { method: string; headers: Record<string, string>; body?: Buffer | null }
): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return reject(new Error('blocked scheme'));
    // Node doesn't call lookup for IP literals, so check those here
    const literal = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(literal) && isPrivateIp(literal)) return reject(new Error(`blocked address ${literal}`));
    const lib = url.protocol === 'https:' ? https : http;
    const headers = { ...init.headers };
    delete headers['host'];
    const req = lib.request(
      url,
      {
        method: init.method,
        headers,
        timeout: 15000,
        lookup: ((hostname: string, opts: { all?: boolean }, cb: (...args: any[]) => void) => {
          resolvePublic(hostname).then((addrs) => {
            if (!addrs) return cb(new Error(`blocked address for ${hostname}`));
            // Node asks for all addresses when it tries IPv4 and IPv6 in parallel
            if (opts?.all) cb(null, addrs);
            else cb(null, addrs[0].address, addrs[0].family);
          });
        }) as any,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > 5 * 1024 * 1024) req.destroy(new Error('response too large'));
          else chunks.push(c);
        });
        res.on('end', () => {
          const out: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) out[k] = Array.isArray(v) ? v.join(', ') : v;
          resolve({ status: res.statusCode || 502, headers: out, body: Buffer.concat(chunks) });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (init.body) req.write(init.body);
    req.end();
  });
}

/** A mailto: recipient that is a single plain address, with no header injection. */
export function isSafeMailHeaderValue(value: string): boolean {
  return !/[\r\n]/.test(value);
}

export function isPlainEmailAddress(value: string): boolean {
  return /^[^\s@<>,;:"\r\n]+@[^\s@<>,;:"\r\n]+\.[^\s@<>,;:"\r\n]+$/.test(value);
}
