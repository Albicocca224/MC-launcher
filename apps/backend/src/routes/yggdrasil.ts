/**
 * Yggdrasil API: the protocol Minecraft uses for login and multiplayer authentication.
 * authlib-injector (on both the game client and the server) redirects Mojang's auth calls here.
 *
 * Spec: https://github.com/yushijinhun/authlib-injector/wiki/Yggdrasil-%E6%9C%8D%E5%8A%A1%E7%AB%AF%E6%8A%80%E6%9C%AF%E8%A7%84%E8%8C%83
 * All routes are mounted under /api/yggdrasil, which is the URL passed to authlib-injector.
 */
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.js';
import type { User } from '../generated/prisma/client.js';
import { Errors } from '../lib/errors.js';
import type { Signer } from '../lib/signing.js';
import { toDashed, toUnsigned } from '../lib/uuid.js';
import { verifyCredentials } from '../services/accounts.js';
import type { JoinStore } from '../services/joins.js';
import { findTokenUser, issueToken, revokeAllTokens, revokeToken } from '../services/tokens.js';

export interface YggdrasilDeps {
  db: Db;
  signer: Signer;
  joins: JoinStore;
  serverName: string;
  publicUrl: string;
}

type Body = Record<string, unknown>;

/** Strict limits for endpoints that check passwords, to slow down guessing. */
const passwordRateLimit = { rateLimit: { max: 10, timeWindow: '1 minute' } };

export async function yggdrasilRoutes(app: FastifyInstance, deps: YggdrasilDeps) {
  const { db, signer, joins } = deps;

  /** Builds a Minecraft game profile. We have no skins yet, so "textures" is empty. */
  function gameProfile(user: User, signed: boolean) {
    const id = toUnsigned(user.id);
    const value = Buffer.from(
      JSON.stringify({
        timestamp: Date.now(),
        profileId: id,
        profileName: user.username,
        textures: {},
      }),
    ).toString('base64');
    const property = signed
      ? { name: 'textures', value, signature: signer.sign(value) }
      : { name: 'textures', value };
    return { id, name: user.username, properties: [property] };
  }

  const shortProfile = (user: User) => ({ id: toUnsigned(user.id), name: user.username });

  function loginResponse(
    user: User,
    accessToken: string,
    clientToken: string,
    requestUser: unknown,
  ) {
    return {
      accessToken,
      clientToken,
      availableProfiles: [shortProfile(user)],
      selectedProfile: shortProfile(user),
      ...(requestUser === true ? { user: { id: toUnsigned(user.id), properties: [] } } : {}),
    };
  }

  // Metadata: tells authlib-injector who we are and which key signs profiles.
  app.get('/', async () => ({
    meta: {
      serverName: deps.serverName,
      implementationName: 'mc-launcher-backend',
      implementationVersion: '0.1.0',
      links: { homepage: deps.publicUrl },
      // We log in with usernames, not email addresses.
      'feature.non_email_login': true,
    },
    skinDomains: [],
    signaturePublickey: signer.publicKeyPem,
  }));

  // ---- Auth server: used by the launcher to log in and keep sessions alive ----

  app.post<{ Body: Body }>(
    '/authserver/authenticate',
    { config: passwordRateLimit },
    async (req) => {
      const { username, password, clientToken, requestUser } = req.body ?? {};
      const user = await verifyCredentials(db, username, password);
      const token = await issueToken(
        db,
        user.id,
        typeof clientToken === 'string' ? clientToken : undefined,
      );
      return loginResponse(user, token.accessToken, token.clientToken, requestUser);
    },
  );

  app.post<{ Body: Body }>('/authserver/refresh', async (req) => {
    const { accessToken, clientToken, requestUser } = req.body ?? {};
    const found = await findTokenUser(db, accessToken, clientToken);
    if (!found) throw Errors.invalidToken();
    // Refreshing replaces the old token with a new one.
    await revokeToken(db, accessToken as string);
    const token = await issueToken(db, found.user.id, found.clientToken);
    return loginResponse(found.user, token.accessToken, token.clientToken, requestUser);
  });

  app.post<{ Body: Body }>('/authserver/validate', async (req, reply) => {
    const { accessToken, clientToken } = req.body ?? {};
    if (!(await findTokenUser(db, accessToken, clientToken))) throw Errors.invalidToken();
    return reply.code(204).send();
  });

  app.post<{ Body: Body }>('/authserver/invalidate', async (req, reply) => {
    const { accessToken } = req.body ?? {};
    if (typeof accessToken === 'string') await revokeToken(db, accessToken);
    return reply.code(204).send();
  });

  app.post<{ Body: Body }>(
    '/authserver/signout',
    { config: passwordRateLimit },
    async (req, reply) => {
      const { username, password } = req.body ?? {};
      const user = await verifyCredentials(db, username, password);
      await revokeAllTokens(db, user.id);
      return reply.code(204).send();
    },
  );

  // ---- Session server: used when a player joins the Minecraft server ----

  // Step 1: the game client says "I am joining the server with this serverId".
  app.post<{ Body: Body }>('/sessionserver/session/minecraft/join', async (req, reply) => {
    const { accessToken, selectedProfile, serverId } = req.body ?? {};
    const found = await findTokenUser(db, accessToken);
    if (!found || typeof serverId !== 'string' || serverId === '') throw Errors.invalidToken();
    if (selectedProfile !== toUnsigned(found.user.id)) throw Errors.invalidToken();
    joins.add(serverId, found.user.id, req.ip);
    return reply.code(204).send();
  });

  // Step 2: the Minecraft server asks "did this player really join?". 204 means no.
  app.get<{ Querystring: { username?: string; serverId?: string; ip?: string } }>(
    '/sessionserver/session/minecraft/hasJoined',
    async (req, reply) => {
      const { username, serverId, ip } = req.query;
      if (!username || !serverId) return reply.code(204).send();
      const join = joins.take(serverId);
      if (!join) return reply.code(204).send();
      if (ip && ip !== join.ip) return reply.code(204).send();

      const user = await db.user.findUnique({ where: { id: join.userId } });
      if (!user || user.username !== username || user.bannedAt) return reply.code(204).send();
      return gameProfile(user, true);
    },
  );

  app.get<{ Params: { uuid: string }; Querystring: { unsigned?: string } }>(
    '/sessionserver/session/minecraft/profile/:uuid',
    async (req, reply) => {
      const id = toDashed(req.params.uuid);
      const user = id ? await db.user.findUnique({ where: { id } }) : null;
      if (!user) return reply.code(204).send();
      return gameProfile(user, req.query.unsigned === 'false');
    },
  );

  // Look up several profiles by name at once (used by the server, e.g. for /whitelist add).
  app.post<{ Body: unknown }>('/api/profiles/minecraft', async (req) => {
    const names = Array.isArray(req.body) ? req.body : [];
    const keys = names
      .filter((n): n is string => typeof n === 'string')
      .slice(0, 10)
      .map((n) => n.toLowerCase());
    if (keys.length === 0) return [];
    const users = await db.user.findMany({ where: { usernameKey: { in: keys } } });
    return users.map(shortProfile);
  });
}
