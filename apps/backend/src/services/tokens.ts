import type { Db } from '../db.js';
import type { User } from '../generated/prisma/client.js';
import { hashToken, newToken } from '../lib/tokens.js';

/** A login stays valid for 30 days. The launcher refreshes it on every start. */
export const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Each user can be logged in on at most this many devices; the oldest session is dropped. */
export const MAX_TOKENS_PER_USER = 10;

export interface IssuedToken {
  accessToken: string;
  clientToken: string;
}

export async function issueToken(
  db: Db,
  userId: string,
  clientToken?: string,
): Promise<IssuedToken> {
  const accessToken = newToken();
  const finalClientToken = clientToken || newToken();
  await db.authToken.create({
    data: { tokenHash: hashToken(accessToken), clientToken: finalClientToken, userId },
  });

  // Remove the oldest sessions above the limit.
  const extra = await db.authToken.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    skip: MAX_TOKENS_PER_USER,
    select: { tokenHash: true },
  });
  if (extra.length > 0) {
    await db.authToken.deleteMany({ where: { tokenHash: { in: extra.map((t) => t.tokenHash) } } });
  }
  return { accessToken, clientToken: finalClientToken };
}

/**
 * Looks up the user for an access token. Returns null if the token is unknown, expired,
 * belongs to a banned user, or (when given) does not match the client token.
 */
export async function findTokenUser(
  db: Db,
  accessToken: unknown,
  clientToken?: unknown,
): Promise<{ user: User; clientToken: string } | null> {
  if (typeof accessToken !== 'string' || accessToken === '') return null;
  const token = await db.authToken.findUnique({
    where: { tokenHash: hashToken(accessToken) },
    include: { user: true },
  });
  if (!token) return null;
  if (Date.now() - token.createdAt.getTime() > TOKEN_TTL_MS) return null;
  if (typeof clientToken === 'string' && clientToken !== '' && clientToken !== token.clientToken) {
    return null;
  }
  if (token.user.bannedAt) return null;
  return { user: token.user, clientToken: token.clientToken };
}

export async function revokeToken(db: Db, accessToken: string): Promise<void> {
  await db.authToken.deleteMany({ where: { tokenHash: hashToken(accessToken) } });
}

/** Logs a user out everywhere (used on sign-out, ban and password reset). */
export async function revokeAllTokens(db: Db, userId: string): Promise<void> {
  await db.authToken.deleteMany({ where: { userId } });
}
