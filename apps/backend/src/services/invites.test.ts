import { describe, expect, it } from 'vitest';
import type { Invite } from '../generated/prisma/client.js';
import { generateInviteCode, isInviteUsable } from './invites.js';

const invite = (over: Partial<Invite> = {}): Invite => ({
  id: 'i',
  code: 'AAAA-BBBB-CCCC',
  note: null,
  createdById: null,
  expiresAt: null,
  usedById: null,
  usedAt: null,
  revokedAt: null,
  createdAt: new Date(),
  ...over,
});

describe('invites', () => {
  it('generates readable codes', () => {
    expect(generateInviteCode()).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it('knows when an invite can be used', () => {
    expect(isInviteUsable(invite())).toBe(true);
    expect(isInviteUsable(invite({ usedAt: new Date() }))).toBe(false);
    expect(isInviteUsable(invite({ revokedAt: new Date() }))).toBe(false);
    expect(isInviteUsable(invite({ expiresAt: new Date(Date.now() - 1000) }))).toBe(false);
    expect(isInviteUsable(invite({ expiresAt: new Date(Date.now() + 60_000) }))).toBe(true);
  });
});
