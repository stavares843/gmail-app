import dns from 'node:dns/promises';
import net from 'node:net';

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

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    return PRIVATE_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return (
      lower === '::' ||
      lower === '::1' ||
      /^f[cd][0-9a-f]{2}:/.test(lower) || // fc00::/7 unique local
      /^fe[89ab][0-9a-f]:/.test(lower) // fe80::/10 link local
    );
  }
  return true; // not an IP at all: treat as unsafe
}

const lookupCache = new Map<string, Promise<boolean>>();

/** True when the URL is http(s) and every address its host resolves to is public. */
export async function isPublicHttpUrl(raw: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) return false;
  if (net.isIP(host)) return !isPrivateIp(host);

  if (!lookupCache.has(host)) {
    lookupCache.set(
      host,
      dns
        .lookup(host, { all: true })
        .then((addrs) => addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address)))
        .catch(() => false)
    );
  }
  return lookupCache.get(host)!;
}

/** A mailto: recipient that is a single plain address, with no header injection. */
export function isSafeMailHeaderValue(value: string): boolean {
  return !/[\r\n]/.test(value);
}

export function isPlainEmailAddress(value: string): boolean {
  return /^[^\s@<>,;:"\r\n]+@[^\s@<>,;:"\r\n]+\.[^\s@<>,;:"\r\n]+$/.test(value);
}
