/**
 * Admin API used by the admin panel. Every route except login requires an admin session.
 *
 * The session token lives in an httpOnly cookie, so JavaScript on the page (and any injected
 * script) cannot read it. SameSite=Strict stops other websites from using it.
 */
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db.js';
import type { User } from '../generated/prisma/client.js';
import { Errors } from '../lib/errors.js';
import { hashPassword } from '../lib/password.js';
import { toDashed, toUnsigned } from '../lib/uuid.js';
import { verifyCredentials } from '../services/accounts.js';
import { audit } from '../services/audit.js';
import { createInvite, isInviteUsable } from '../services/invites.js';
import type { ModpackStore } from '../services/modpack.js';
import { findTokenUser, issueToken, revokeAllTokens, revokeToken } from '../services/tokens.js';

export const ADMIN_COOKIE = 'admin_session';
const ADMIN_CLIENT_TOKEN = 'admin-panel';

declare module 'fastify' {
  interface FastifyRequest {
    admin?: User;
  }
}

export async function adminRoutes(
  app: FastifyInstance,
  deps: { db: Db; secureCookies: boolean; modpack: ModpackStore },
) {
  const { db } = deps;
  const cookieOptions = {
    path: '/api/admin',
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: deps.secureCookies,
    maxAge: 7 * 24 * 60 * 60, // seconds
  };

  /** Loads the logged-in admin from the cookie, or throws 401/403. */
  async function requireAdmin(req: FastifyRequest): Promise<User> {
    const token = req.cookies[ADMIN_COOKIE];
    const found = await findTokenUser(db, token, ADMIN_CLIENT_TOKEN);
    if (!found) throw Errors.unauthorized();
    if (found.user.role !== 'ADMIN') throw Errors.forbidden();
    req.admin = found.user;
    return found.user;
  }

  /** Finds a user by the unsigned UUID used in URLs. */
  async function findUser(id: string): Promise<User> {
    const dashed = toDashed(id);
    const user = dashed ? await db.user.findUnique({ where: { id: dashed } }) : null;
    if (!user) throw Errors.notFound('User not found.');
    return user;
  }

  const publicUser = (u: User) => ({
    id: toUnsigned(u.id),
    username: u.username,
    role: u.role,
    bannedAt: u.bannedAt,
    banReason: u.banReason,
    createdAt: u.createdAt,
  });

  // ---- Session ----

  app.post<{ Body: { username?: unknown; password?: unknown } }>(
    '/session',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const user = await verifyCredentials(db, req.body?.username, req.body?.password);
      if (user.role !== 'ADMIN') throw Errors.forbidden();
      const { accessToken } = await issueToken(db, user.id, ADMIN_CLIENT_TOKEN);
      await audit(db, user.id, 'admin.login');
      return reply.setCookie(ADMIN_COOKIE, accessToken, cookieOptions).send(publicUser(user));
    },
  );

  app.delete('/session', async (req, reply) => {
    const token = req.cookies[ADMIN_COOKIE];
    if (token) await revokeToken(db, token);
    return reply.clearCookie(ADMIN_COOKIE, { path: cookieOptions.path }).code(204).send();
  });

  // Everything registered below this hook needs a logged-in admin.
  app.register(async (protectedApp) => {
    protectedApp.addHook('preHandler', async (req) => {
      await requireAdmin(req);
    });

    protectedApp.get('/me', async (req) => publicUser(req.admin!));

    // ---- Users ----

    protectedApp.get('/users', async () => {
      const users = await db.user.findMany({ orderBy: { createdAt: 'desc' } });
      return users.map(publicUser);
    });

    protectedApp.post<{ Params: { id: string }; Body: { reason?: unknown } }>(
      '/users/:id/ban',
      async (req) => {
        const user = await findUser(req.params.id);
        if (user.id === req.admin!.id) throw Errors.badRequest('You cannot ban yourself.');
        const reason =
          typeof req.body?.reason === 'string' && req.body.reason.trim()
            ? req.body.reason.trim().slice(0, 200)
            : null;
        const updated = await db.user.update({
          where: { id: user.id },
          data: { bannedAt: new Date(), banReason: reason },
        });
        await revokeAllTokens(db, user.id); // kicks them out of the launcher too
        await audit(db, req.admin!.id, 'user.ban', { type: 'user', id: user.id }, { reason });
        return publicUser(updated);
      },
    );

    protectedApp.post<{ Params: { id: string } }>('/users/:id/unban', async (req) => {
      const user = await findUser(req.params.id);
      const updated = await db.user.update({
        where: { id: user.id },
        data: { bannedAt: null, banReason: null },
      });
      await audit(db, req.admin!.id, 'user.unban', { type: 'user', id: user.id });
      return publicUser(updated);
    });

    // Generates a new random password and shows it once, so the admin can pass it on.
    protectedApp.post<{ Params: { id: string } }>('/users/:id/reset-password', async (req) => {
      const user = await findUser(req.params.id);
      const password = randomBytes(9).toString('base64url');
      await db.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(password) },
      });
      await revokeAllTokens(db, user.id);
      await audit(db, req.admin!.id, 'user.reset_password', { type: 'user', id: user.id });
      return { password };
    });

    protectedApp.delete<{ Params: { id: string } }>('/users/:id', async (req, reply) => {
      const user = await findUser(req.params.id);
      if (user.id === req.admin!.id) throw Errors.badRequest('You cannot delete yourself.');
      await db.user.delete({ where: { id: user.id } });
      await audit(
        db,
        req.admin!.id,
        'user.delete',
        { type: 'user', id: user.id },
        { username: user.username },
      );
      return reply.code(204).send();
    });

    // ---- Invites ----

    protectedApp.get('/invites', async () => {
      const invites = await db.invite.findMany({
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { usedBy: { select: { username: true } } },
      });
      return invites.map((i) => ({
        id: i.id,
        code: i.code,
        note: i.note,
        createdAt: i.createdAt,
        expiresAt: i.expiresAt,
        usedAt: i.usedAt,
        usedBy: i.usedBy?.username ?? null,
        revokedAt: i.revokedAt,
        usable: isInviteUsable(i),
      }));
    });

    protectedApp.post<{ Body: { expiresInDays?: unknown; note?: unknown } }>(
      '/invites',
      async (req, reply) => {
        const days = req.body?.expiresInDays;
        if (days != null && (typeof days !== 'number' || days <= 0 || days > 365)) {
          throw Errors.badRequest('expiresInDays must be between 1 and 365.');
        }
        const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 100) : null;
        const invite = await createInvite(db, {
          createdById: req.admin!.id,
          expiresAt: typeof days === 'number' ? new Date(Date.now() + days * 86_400_000) : null,
          note: note || null,
        });
        await audit(db, req.admin!.id, 'invite.create', { type: 'invite', id: invite.id });
        return reply
          .code(201)
          .send({ id: invite.id, code: invite.code, expiresAt: invite.expiresAt });
      },
    );

    protectedApp.post<{ Params: { id: string } }>('/invites/:id/revoke', async (req, reply) => {
      if (!toDashed(req.params.id)) throw Errors.notFound('Invite not found.');
      const result = await db.invite.updateMany({
        where: { id: req.params.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (result.count === 0) throw Errors.badRequest('Invite not found or already used/revoked.');
      await audit(db, req.admin!.id, 'invite.revoke', { type: 'invite', id: req.params.id });
      return reply.code(204).send();
    });

    // ---- Modpack ----

    protectedApp.get('/modpack', async () => ({
      state: await deps.modpack.state(),
      files: await deps.modpack.files(),
    }));

    // Uploads are sent as the raw file body; we stream them to disk.
    protectedApp.addContentTypeParser('application/octet-stream', (_req, payload, done) =>
      done(null, payload),
    );

    protectedApp.put<{ Querystring: { path?: string } }>(
      '/modpack/files',
      { bodyLimit: 300 * 1024 * 1024 },
      async (req) => {
        if (!req.headers['content-type']?.startsWith('application/octet-stream')) {
          throw Errors.badRequest('Send the file with Content-Type: application/octet-stream.');
        }
        const path = req.query.path ?? '';
        const file = await deps.modpack.putFile(path, req.body as Readable);
        await audit(
          db,
          req.admin!.id,
          'modpack.upload',
          { type: 'file', id: path },
          {
            sha256: file.sha256,
            size: file.size,
          },
        );
        return file;
      },
    );

    // Uploading a whole pack: send each new file to /blobs, then publish them all at once.
    protectedApp.put('/modpack/blobs', { bodyLimit: 300 * 1024 * 1024 }, async (req) => {
      if (!req.headers['content-type']?.startsWith('application/octet-stream')) {
        throw Errors.badRequest('Send the file with Content-Type: application/octet-stream.');
      }
      // Fastify leaves the body empty for 0-byte files, which some mods do ship as configs.
      return deps.modpack.storeBlob((req.body as Readable | undefined) ?? Readable.from([]));
    });

    protectedApp.post<{ Body: { files?: unknown; replace?: unknown } }>(
      '/modpack/publish',
      { bodyLimit: 10 * 1024 * 1024 },
      async (req) => {
        const replace = req.body?.replace === true;
        const result = await deps.modpack.publish(req.body?.files, replace);
        await audit(db, req.admin!.id, 'modpack.publish', undefined, { ...result, replace });
        return result;
      },
    );

    protectedApp.delete<{ Querystring: { path?: string } }>(
      '/modpack/files',
      async (req, reply) => {
        const path = req.query.path ?? '';
        await deps.modpack.deleteFile(path);
        await audit(db, req.admin!.id, 'modpack.delete', { type: 'file', id: path });
        return reply.code(204).send();
      },
    );

    protectedApp.put<{ Body: { minecraftVersion?: unknown; fabricLoaderVersion?: unknown } }>(
      '/modpack/versions',
      async (req) => {
        const state = await deps.modpack.setVersions(
          req.body?.minecraftVersion,
          req.body?.fabricLoaderVersion,
        );
        await audit(db, req.admin!.id, 'modpack.versions', undefined, {
          minecraftVersion: state.minecraftVersion,
          fabricLoaderVersion: state.fabricLoaderVersion,
        });
        return state;
      },
    );

    // ---- Audit log ----

    protectedApp.get('/audit-log', async () => {
      const entries = await db.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { actor: { select: { username: true } } },
      });
      return entries.map((e) => ({
        id: e.id,
        createdAt: e.createdAt,
        actor: e.actor?.username ?? null,
        action: e.action,
        targetType: e.targetType,
        targetId: e.targetId,
        details: e.details,
      }));
    });
  });
}
