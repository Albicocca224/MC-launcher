import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';

/**
 * Builds the Fastify app without starting it.
 * Tests call this and use `app.inject()` so no real port is opened.
 */
export function buildApp(config: Pick<Config, 'logLevel'>): FastifyInstance {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      // Never write secrets to logs, even by accident.
      redact: ['req.headers.authorization', 'req.body.password', 'req.body.accessToken'],
    },
  });

  // Used by Docker and Caddy to check that the backend is alive.
  app.get('/health', async () => ({ status: 'ok' }));

  return app;
}
