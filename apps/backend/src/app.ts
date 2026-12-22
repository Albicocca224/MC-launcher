import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { ApiError, Errors } from './lib/errors.js';
import { Signer } from './lib/signing.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { guardRoutes, launcherRoutes, type GuardDeps } from './routes/guard.js';
import { modpackRoutes } from './routes/modpack.js';
import { yggdrasilRoutes } from './routes/yggdrasil.js';
import { JoinStore } from './services/joins.js';
import { ModpackStore } from './services/modpack.js';

export type AppConfig = Pick<
  Config,
  'logLevel' | 'signingPrivateKey' | 'serverName' | 'publicUrl' | 'trustProxy'
> &
  Partial<Pick<Config, 'adminDir'>> &
  Pick<Config, 'modpackDir'> &
  Partial<Pick<Config, 'guardApiKey' | 'launchValidHours'>>;

export interface AppDeps {
  config: AppConfig;
  db: Db;
}

/** URL path that authlib-injector should be pointed at. */
export const YGGDRASIL_PREFIX = '/api/yggdrasil';

/**
 * Builds the Fastify app without starting it.
 * Tests call this and use `app.inject()` so no real port is opened.
 */
export async function buildApp({ config, db }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: config.trustProxy,
    logger: {
      level: config.logLevel,
      // Never write secrets to logs, even by accident.
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
  });

  // Every error leaves the API in the same JSON shape: { error, errorMessage }.
  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof ApiError) return reply.code(err.statusCode).send(err.toJSON());
    const e = err as { statusCode?: number; message?: string; code?: string };
    // Two players registered the same username at the same moment.
    if (e.code === 'P2002')
      return reply.code(409).send(Errors.conflict('That username is already taken.').toJSON());
    if (e.statusCode && e.statusCode < 500) {
      return reply.code(e.statusCode).send({ error: 'BadRequest', errorMessage: e.message });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'InternalError', errorMessage: 'Something went wrong.' });
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    global: false, // only routes that opt in are limited
    errorResponseBuilder: (_req, ctx) =>
      new ApiError(
        429,
        'TooManyRequestsException',
        `Too many attempts. Try again in ${ctx.after}.`,
      ),
  });

  // authlib-injector can find the API from any URL on this domain thanks to this header.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Authlib-Injector-API-Location', `${YGGDRASIL_PREFIX}/`);
  });

  // Used by Docker and Caddy to check that the backend is alive.
  app.get('/health', async () => ({ status: 'ok' }));

  const signer = new Signer(config.signingPrivateKey);
  await app.register(yggdrasilRoutes, {
    prefix: YGGDRASIL_PREFIX,
    db,
    signer,
    joins: new JoinStore(),
    serverName: config.serverName,
    publicUrl: config.publicUrl,
  });
  await app.register(authRoutes, { prefix: '/api/auth', db });
  const modpack = new ModpackStore(db, config.modpackDir);
  await app.register(modpackRoutes, {
    prefix: '/api/modpack',
    modpack,
    publicUrl: config.publicUrl,
  });
  const guardDeps: GuardDeps = {
    db,
    modpack,
    guardApiKey: config.guardApiKey ?? '',
    launchValidMs: (config.launchValidHours ?? 12) * 60 * 60 * 1000,
    serverName: config.serverName,
  };
  await app.register(launcherRoutes, { prefix: '/api/launcher', ...guardDeps });
  await app.register(guardRoutes, { prefix: '/api/guard', ...guardDeps });
  await app.register(adminRoutes, {
    prefix: '/api/admin',
    db,
    modpack,
    // Cookies are https-only in production; plain http is allowed for local dev.
    secureCookies: config.publicUrl.startsWith('https://'),
  });

  // Serve the built admin panel at /admin (production). In dev, Vite serves it instead.
  if (config.adminDir && existsSync(config.adminDir)) {
    await app.register(fastifyStatic, { root: resolve(config.adminDir), prefix: '/admin/' });
    app.get('/admin', (_req, reply) => reply.redirect('/admin/'));
  }

  return app;
}
