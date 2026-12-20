import { randomUUID } from 'node:crypto';
import { isValidUsername } from '@mc/shared';
import type { Db } from '../db.js';
import type { User } from '../generated/prisma/client.js';
import { Errors } from '../lib/errors.js';
import { checkPassword, hashPassword, verifyPassword } from '../lib/password.js';
import { isInviteUsable } from './invites.js';

export interface RegisterInput {
  username: unknown;
  password: unknown;
  inviteCode: unknown;
}

/**
 * Creates a player account using a single-use invite code.
 * Everything happens in one transaction so an invite can never be used twice.
 */
export async function registerWithInvite(db: Db, input: RegisterInput): Promise<User> {
  const { username, password, inviteCode } = input;
  if (typeof username !== 'string' || !isValidUsername(username)) {
    throw Errors.badRequest('Username must be 3-16 characters: letters, numbers and _ only.');
  }
  const passwordError = checkPassword(password);
  if (passwordError) throw Errors.badRequest(passwordError);
  if (typeof inviteCode !== 'string' || inviteCode.trim() === '') {
    throw Errors.badRequest('An invite code is required.');
  }

  // Hash before the transaction: hashing is slow and should not hold database locks.
  const passwordHash = await hashPassword(password as string);
  const code = inviteCode.trim().toUpperCase();

  return db.$transaction(async (tx) => {
    const invite = await tx.invite.findUnique({ where: { code } });
    if (!invite || !isInviteUsable(invite)) {
      throw Errors.badRequest('This invite code is invalid, expired or already used.');
    }

    const usernameKey = username.toLowerCase();
    if (await tx.user.findUnique({ where: { usernameKey } })) {
      throw Errors.conflict('That username is already taken.');
    }

    const user = await tx.user.create({
      data: { id: randomUUID(), username, usernameKey, passwordHash },
    });

    // Claim the invite only if nobody else claimed it in the meantime.
    const claimed = await tx.invite.updateMany({
      where: { id: invite.id, usedById: null },
      data: { usedById: user.id, usedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw Errors.badRequest('This invite code is invalid, expired or already used.');
    }
    return user;
  });
}

/** Checks a username + password. Throws the standard Minecraft error on failure. */
export async function verifyCredentials(
  db: Db,
  username: unknown,
  password: unknown,
): Promise<User> {
  if (typeof username !== 'string' || typeof password !== 'string') {
    throw Errors.invalidCredentials();
  }
  const user = await db.user.findUnique({ where: { usernameKey: username.toLowerCase() } });
  if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, password))) {
    throw Errors.invalidCredentials();
  }
  if (user.bannedAt) throw Errors.banned(user.banReason);
  return user;
}
