import type { Db } from '../db.js';
import type { Prisma } from '../generated/prisma/client.js';

/** Writes one line to the admin audit log. */
export async function audit(
  db: Db,
  actorId: string | null,
  action: string,
  target?: { type: string; id: string },
  details?: Prisma.InputJsonValue,
): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId,
      action,
      targetType: target?.type ?? null,
      targetId: target?.id ?? null,
      details,
    },
  });
}
