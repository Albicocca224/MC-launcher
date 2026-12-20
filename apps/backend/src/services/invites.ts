import { randomInt } from 'node:crypto';
import type { Db } from '../db.js';
import type { Invite } from '../generated/prisma/client.js';

// No 0/O or 1/I/L so codes are easy to read out loud or type from a screenshot.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Generates a code like "K7QM-X2PA-9RTF". */
export function generateInviteCode(): string {
  const groups = Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  );
  return groups.join('-');
}

export function isInviteUsable(invite: Invite, now = new Date()): boolean {
  if (invite.usedById || invite.usedAt || invite.revokedAt) return false;
  if (invite.expiresAt && invite.expiresAt <= now) return false;
  return true;
}

export interface CreateInviteOptions {
  createdById?: string | null;
  expiresAt?: Date | null;
  note?: string | null;
}

export function createInvite(db: Db, options: CreateInviteOptions = {}): Promise<Invite> {
  return db.invite.create({
    data: {
      code: generateInviteCode(),
      createdById: options.createdById ?? null,
      expiresAt: options.expiresAt ?? null,
      note: options.note ?? null,
    },
  });
}
