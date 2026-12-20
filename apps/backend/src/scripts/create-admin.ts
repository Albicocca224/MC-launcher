/**
 * Creates the first admin account (or promotes an existing user to admin) and prints
 * a random password. Change it after your first login.
 *
 *   pnpm --filter @mc/backend create-admin <username>
 *   docker compose exec backend node dist/scripts/create-admin.js <username>   (on the VPS)
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { isValidUsername } from '@mc/shared';
import { createDb } from '../db.js';
import { hashPassword } from '../lib/password.js';

const username = process.argv[2];
if (!username || !isValidUsername(username)) {
  console.error('Usage: create-admin <username>  (3-16 chars, letters, numbers, _)');
  process.exit(1);
}
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const db = createDb(databaseUrl);
const password = randomBytes(12).toString('base64url');
const passwordHash = await hashPassword(password);
const usernameKey = username.toLowerCase();

const user = await db.user.upsert({
  where: { usernameKey },
  update: { role: 'ADMIN', passwordHash },
  create: { id: randomUUID(), username, usernameKey, passwordHash, role: 'ADMIN' },
});
await db.auditLog.create({
  data: { action: 'admin.create', targetType: 'user', targetId: user.id },
});
await db.$disconnect();

console.log(`Admin "${user.username}" is ready.`);
console.log(`Password: ${password}`);
