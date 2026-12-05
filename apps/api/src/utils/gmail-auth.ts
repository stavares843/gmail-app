import { google } from 'googleapis';
import { prisma } from '@pkg/db';
import { decryptToken, encryptToken } from './token-crypto.js';

export async function getGmailClient(accountId: string) {
  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account) throw new Error('Account not found');

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  oauth2Client.setCredentials({
    access_token: decryptToken(account.accessToken),
    refresh_token: decryptToken(account.refreshToken),
    expiry_date: account.tokenExpiresAt?.getTime() || undefined
  });

  // Auto-refresh token if expired
  oauth2Client.on('tokens', async (tokens) => {
    if (tokens.access_token) {
      await prisma.account.update({
        where: { id: accountId },
        data: {
          accessToken: encryptToken(tokens.access_token),
          // Keep the stored (already encrypted) refresh token when Google doesn't send a new one
          refreshToken: tokens.refresh_token ? encryptToken(tokens.refresh_token) : account.refreshToken,
          tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null
        }
      });
    }
  });

  return google.gmail({ version: 'v1', auth: oauth2Client });
}
