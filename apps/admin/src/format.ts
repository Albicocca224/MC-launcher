/** Formats an ISO date as e.g. "20 Dec 2026, 14:05" in the admin's own time zone. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Human-readable status of an invite code. */
export function inviteStatus(invite: {
  usedBy: string | null;
  usedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
}): string {
  if (invite.usedAt) return invite.usedBy ? `Used by ${invite.usedBy}` : 'Used';
  if (invite.revokedAt) return 'Revoked';
  if (invite.expiresAt && new Date(invite.expiresAt) <= new Date()) return 'Expired';
  return 'Available';
}

/** 1536 -> "1.5 KB", 104857600 -> "100.0 MB" */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
