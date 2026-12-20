import type { FastifyInstance } from 'fastify';
import { Errors } from '../lib/errors.js';
import type { ModpackStore } from '../services/modpack.js';

/** Public modpack endpoints used by the launcher. Mods are not secret, so no login is needed. */
export async function modpackRoutes(
  app: FastifyInstance,
  deps: { modpack: ModpackStore; publicUrl: string },
) {
  app.get('/manifest', async (_req, reply) => {
    // Always fetch fresh: the manifest changes whenever the admin edits the pack.
    reply.header('Cache-Control', 'no-store');
    return deps.modpack.manifest(deps.publicUrl);
  });

  app.get<{ Params: { sha256: string } }>('/files/:sha256', async (req, reply) => {
    const stream = deps.modpack.openBlob(req.params.sha256);
    if (!stream) throw Errors.notFound('File not found.');
    // The URL contains the content hash, so the file behind it never changes.
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .send(stream);
  });
}
