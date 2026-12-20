/**
 * Creates an invite code from the command line (the admin panel can do this too).
 *
 *   pnpm --filter @mc/backend create-invite [days-valid]
 */
import { createDb } from '../db.js';
import { createInvite } from '../services/invites.js';

const days = process.argv[2] ? Number(process.argv[2]) : null;
if (days !== null && (!Number.isFinite(days) || days <= 0)) {
  console.error('Usage: create-invite [days-valid]');
  process.exit(1);
}
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const db = createDb(databaseUrl);
const invite = await createInvite(db, {
  expiresAt: days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null,
});
await db.auditLog.create({
  data: { action: 'invite.create', targetType: 'invite', targetId: invite.id },
});
await db.$disconnect();

console.log(invite.code + (invite.expiresAt ? ` (expires ${invite.expiresAt.toISOString()})` : ''));
