import { createHash, randomBytes } from 'node:crypto';

/** A random, unguessable token as 64 hex characters. */
export function newToken(): string {
  return randomBytes(32).toString('hex');
}

/** We only store hashes of access tokens, so a database leak does not leak sessions. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
