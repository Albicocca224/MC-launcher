/**
 * Launcher enforcement.
 *
 * 1. Right before starting Minecraft, the launcher calls POST /api/launcher/launch with the
 *    player's access token and the modpack version it just installed.
 * 2. When the player joins, the guard mod on the Minecraft server calls GET /api/guard/check
 *    (with a secret API key) and kicks the player unless a recent launch with the current
 *    modpack version is on record.
 *
 * Honest limits: someone with a valid account could call step 1 themselves and then join with
 * another client. This stops casual misuse (wrong client, outdated or extra mods); the real
 * protection is that only our own accounts can join, and admins can ban them.
 */
import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.js';
import { Errors } from '../lib/errors.js';
import { toDashed } from '../lib/uuid.js';
import type { ModpackStore } from '../services/modpack.js';
import { findTokenUser } from '../services/tokens.js';

export interface GuardDeps {
  db: Db;
  modpack: ModpackStore;
  /** Shared secret with the guard mod. Empty = guard API disabled. */
  guardApiKey: string;
  /** How long a launch counts, so players can reconnect without restarting the launcher. */
  launchValidMs: number;
  serverName: string;
}

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function launcherRoutes(app: FastifyInstance, deps: GuardDeps) {
  app.post<{ Body: { manifestVersion?: unknown } }>('/launch', async (req, reply) => {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    const found = await findTokenUser(deps.db, token);
    if (!found) throw Errors.invalidToken();
    const manifestVersion = req.body?.manifestVersion;
    if (typeof manifestVersion !== 'number' || !Number.isInteger(manifestVersion)) {
      throw Errors.badRequest('manifestVersion must be a number.');
    }
    await deps.db.launcherLaunch.upsert({
      where: { userId: found.user.id },
      update: { manifestVersion, createdAt: new Date() },
      create: { userId: found.user.id, manifestVersion },
    });
    return reply.code(204).send();
  });
}

export async function guardRoutes(app: FastifyInstance, deps: GuardDeps) {
  app.get<{ Querystring: { uuid?: string } }>('/check', async (req, reply) => {
    if (!deps.guardApiKey) {
      return reply.code(503).send({ error: 'Unavailable', errorMessage: 'Guard API is disabled.' });
    }
    const key = req.headers['x-guard-key'];
    if (typeof key !== 'string' || !sameSecret(key, deps.guardApiKey)) {
      return reply.code(401).send({ error: 'Unauthorized', errorMessage: 'Bad guard key.' });
    }

    const id = toDashed(req.query.uuid ?? '');
    const user = id
      ? await deps.db.user.findUnique({ where: { id }, include: { launch: true } })
      : null;
    if (!user) return { allowed: false, message: 'Unknown account.' };
    if (user.bannedAt) {
      return {
        allowed: false,
        message: `You are banned${user.banReason ? `: ${user.banReason}` : '.'}`,
      };
    }

    const launch = user.launch;
    if (!launch || Date.now() - launch.createdAt.getTime() > deps.launchValidMs) {
      return {
        allowed: false,
        message: `Please start the game with the ${deps.serverName} launcher.`,
      };
    }
    const { version } = await deps.modpack.state();
    if (launch.manifestVersion !== version) {
      return {
        allowed: false,
        message:
          'Your modpack is out of date. Close the game and press Play in the launcher again.',
      };
    }
    return { allowed: true };
  });
}
