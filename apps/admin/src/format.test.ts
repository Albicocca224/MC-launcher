import { describe, expect, it } from 'vitest';
import { formatDate, inviteStatus } from './format';

describe('formatDate', () => {
  it('shows a dash for empty values', () => {
    expect(formatDate(null)).toBe('—');
  });
});

describe('inviteStatus', () => {
  const base = { usedBy: null, usedAt: null, revokedAt: null, expiresAt: null };

  it('describes each state', () => {
    expect(inviteStatus(base)).toBe('Available');
    expect(inviteStatus({ ...base, usedAt: '2026-01-01', usedBy: 'Ash' })).toBe('Used by Ash');
    expect(inviteStatus({ ...base, revokedAt: '2026-01-01' })).toBe('Revoked');
    expect(inviteStatus({ ...base, expiresAt: '2000-01-01' })).toBe('Expired');
  });
});
