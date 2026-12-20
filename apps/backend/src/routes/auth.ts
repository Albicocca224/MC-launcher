import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.js';
import { toUnsigned } from '../lib/uuid.js';
import { registerWithInvite, type RegisterInput } from '../services/accounts.js';

/** Our own account endpoints (login itself goes through the Yggdrasil API). */
export async function authRoutes(app: FastifyInstance, deps: { db: Db }) {
  app.post<{ Body: Partial<RegisterInput> }>(
    '/register',
    { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } },
    async (req, reply) => {
      const body = req.body ?? {};
      const user = await registerWithInvite(deps.db, {
        username: body.username,
        password: body.password,
        inviteCode: body.inviteCode,
      });
      return reply.code(201).send({ id: toUnsigned(user.id), username: user.username });
    },
  );
}
