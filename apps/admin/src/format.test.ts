import { describe, expect, it } from 'vitest';
import { formatBytes, formatDate, inviteStatus } from './format';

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

describe('formatBytes', () => {
  it('picks a readable unit', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(100 * 1024 * 1024)).toBe('100.0 MB');
  });
});
