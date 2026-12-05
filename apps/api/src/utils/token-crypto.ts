import crypto from 'node:crypto';

// Gmail OAuth tokens are stored encrypted with AES-256-GCM.
// TOKEN_ENCRYPTION_KEY is 32 random bytes in base64: `openssl rand -base64 32`.
// Values saved before encryption was added have no prefix and are read as-is;
// they get encrypted the next time the token is saved (sign-in or refresh).

const PREFIX = 'enc:v1:';

function getKey(): Buffer | null {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
  return key;
}

/** Fails at startup in production when the key is missing or malformed. */
export function assertTokenKeyConfigured(): void {
  const key = getKey();
  if (!key && process.env.NODE_ENV === 'production') {
    throw new Error('TOKEN_ENCRYPTION_KEY must be set in production');
  }
}

export function encryptToken(plain: string): string {
  if (!plain) return plain;
  const key = getKey();
  if (!key) return plain; // development without a key
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + [iv, tag, encrypted].map((b) => b.toString('base64')).join('.');
}

export function decryptToken(stored: string): string {
  if (!stored || !stored.startsWith(PREFIX)) return stored;
  const key = getKey();
  if (!key) throw new Error('TOKEN_ENCRYPTION_KEY is needed to read stored tokens');
  const [iv, tag, encrypted] = stored.slice(PREFIX.length).split('.').map((p) => Buffer.from(p, 'base64'));
  if (iv?.length !== 12 || tag?.length !== 16) throw new Error('Malformed encrypted token');
  // authTagLength stops a truncated tag from being accepted
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
