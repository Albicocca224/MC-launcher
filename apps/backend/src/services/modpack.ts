import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, statSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isSafeModpackPath, type Manifest } from '@mc/shared';
import type { Db } from '../db.js';
import { Errors } from '../lib/errors.js';

/** Largest single file the admin may upload (Cobblemon itself is ~100 MB). */
export const MAX_UPLOAD_BYTES = 256 * 1024 * 1024;
/** How long a stored file that is not in the pack is kept. */
const UNUSED_BLOB_TTL_MS = 24 * 60 * 60 * 1000;
/** A big pack has thousands of files; Prisma's default of 5 seconds could be too short. */
const PUBLISH_TIMEOUT = { timeout: 60_000 };
const SHA256 = /^[0-9a-f]{64}$/;

export interface PublishResult {
  version: number;
  changed: number;
  removed: number;
}

/**
 * Stores modpack files on disk and their list in the database.
 * Files are saved by content hash ("blobs/<sha256>"), so the download URL changes whenever
 * the content changes and identical files are stored once.
 */
export class ModpackStore {
  private readonly blobDir: string;

  constructor(
    private readonly db: Db,
    dataDir: string,
  ) {
    this.blobDir = join(dataDir, 'blobs');
  }

  /** Path of a stored file, or null if the hash is malformed or missing. */
  blobPath(sha256: string): string | null {
    if (!SHA256.test(sha256)) return null;
    const path = join(this.blobDir, sha256);
    return existsSync(path) ? path : null;
  }

  openBlob(sha256: string) {
    const path = this.blobPath(sha256);
    return path ? createReadStream(path) : null;
  }

  async state() {
    return this.db.modpackState.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  }

  async files() {
    return this.db.modpackFile.findMany({ orderBy: { path: 'asc' } });
  }

  /** The JSON the launcher downloads to know what to install. */
  async manifest(publicUrl: string): Promise<Manifest> {
    const [state, files] = await Promise.all([this.state(), this.files()]);
    return {
      version: state.version,
      minecraftVersion: state.minecraftVersion,
      fabricLoaderVersion: state.fabricLoaderVersion,
      files: files.map((f) => ({
        path: f.path,
        sha256: f.sha256,
        size: f.size,
        url: `${publicUrl}/api/modpack/files/${f.sha256}`,
      })),
    };
  }

  /** Saves an uploaded file by its hash (streamed to disk). It is not in the pack until published. */
  async storeBlob(content: Readable): Promise<{ sha256: string; size: number }> {
    await mkdir(this.blobDir, { recursive: true });
    const tmp = join(this.blobDir, `upload-${randomUUID()}.tmp`);
    const hash = createHash('sha256');
    let size = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        size += chunk.length;
        if (size > MAX_UPLOAD_BYTES)
          return cb(Errors.badRequest('File is too large (max 256 MB).'));
        hash.update(chunk);
        cb(null, chunk);
      },
    });

    try {
      await pipeline(content, counter, createWriteStream(tmp));
      const sha256 = hash.digest('hex');
      await rename(tmp, join(this.blobDir, sha256));
      return { sha256, size };
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
  }

  /**
   * Adds or replaces many files as ONE new modpack version, so players never get half an update.
   * With `replace`, files that are not in the list are removed from the pack.
   */
  async publish(input: unknown, replace: boolean): Promise<PublishResult> {
    const files = this.checkPublishInput(input);
    const result = await this.db.$transaction(async (tx) => {
      // Locks the row, so two publishes at the same time run one after the other.
      const state = await tx.modpackState.upsert({
        where: { id: 1 },
        update: { updatedAt: new Date() },
        create: { id: 1 },
      });
      const current = new Map((await tx.modpackFile.findMany()).map((f) => [f.path, f.sha256]));
      const changed = files.filter((f) => current.get(f.path) !== f.sha256);
      const listed = new Set(files.map((f) => f.path));
      const removed = replace ? [...current.keys()].filter((path) => !listed.has(path)) : [];

      // Windows ignores upper/lower case, so "Foo.jar" and "foo.jar" would be the same file.
      const seen = new Map<string, string>();
      for (const path of [...current.keys(), ...listed].filter((p) => !removed.includes(p))) {
        const other = seen.get(path.toLowerCase());
        if (other !== undefined && other !== path) {
          throw Errors.badRequest(`"${path}" and "${other}" differ only in upper/lower case.`);
        }
        seen.set(path.toLowerCase(), path);
      }
      if (changed.length === 0 && removed.length === 0) {
        return { version: state.version, changed: 0, removed: 0, dropped: [] };
      }

      await tx.modpackFile.deleteMany({ where: { path: { in: removed } } });
      for (const { path, sha256, size } of changed) {
        await tx.modpackFile.upsert({
          where: { path },
          update: { sha256, size },
          create: { path, sha256, size },
        });
      }
      const { version } = await tx.modpackState.update({
        where: { id: 1 },
        data: { version: { increment: 1 } },
      });
      const dropped = [...changed.map((f) => f.path), ...removed].flatMap(
        (path) => current.get(path) ?? [],
      );
      return { version, changed: changed.length, removed: removed.length, dropped };
    }, PUBLISH_TIMEOUT);
    const { dropped, ...summary } = result;
    await this.removeUnusedBlobs(dropped);
    return summary;
  }

  private checkPublishInput(input: unknown) {
    if (!Array.isArray(input)) throw Errors.badRequest('files must be a list.');
    const files = new Map<string, { path: string; sha256: string; size: number }>();
    for (const item of input as { path?: unknown; sha256?: unknown }[]) {
      const { path, sha256 } = item ?? {};
      if (typeof path !== 'string' || !isSafeModpackPath(path)) {
        throw Errors.badRequest(
          `Invalid path "${String(path)}". Use e.g. "mods/name.jar" or "config/name.json".`,
        );
      }
      const blob = typeof sha256 === 'string' ? this.blobPath(sha256) : null;
      if (!blob) throw Errors.badRequest(`${path} has not been uploaded yet.`);
      files.set(path, { path, sha256: sha256 as string, size: statSync(blob).size });
    }
    return [...files.values()];
  }

  /** Uploads a single file and publishes it right away. */
  async putFile(path: string, content: Readable) {
    if (!isSafeModpackPath(path)) {
      throw Errors.badRequest('Invalid path. Use e.g. "mods/name.jar" or "config/name.json".');
    }
    const { sha256, size } = await this.storeBlob(content);
    if (size === 0) throw Errors.badRequest('The file is empty.');
    await this.publish([{ path, sha256 }], false);
    return this.db.modpackFile.findUniqueOrThrow({ where: { path } });
  }

  async deleteFile(path: string) {
    const file = await this.db.modpackFile.findUnique({ where: { path } });
    if (!file) throw Errors.notFound('File not found.');
    await this.state();
    await this.db.$transaction([
      this.db.modpackFile.delete({ where: { path } }),
      this.db.modpackState.update({ where: { id: 1 }, data: { version: { increment: 1 } } }),
    ]);
    await this.removeUnusedBlobs([file.sha256]);
    return file;
  }

  async setVersions(minecraftVersion: unknown, fabricLoaderVersion: unknown) {
    const ok = (v: unknown): v is string =>
      typeof v === 'string' && /^[0-9A-Za-z.+_-]{1,40}$/.test(v);
    if (!ok(minecraftVersion) || !ok(fabricLoaderVersion)) {
      throw Errors.badRequest('Invalid Minecraft or Fabric loader version.');
    }
    await this.state();
    return this.db.modpackState.update({
      where: { id: 1 },
      data: { minecraftVersion, fabricLoaderVersion, version: { increment: 1 } },
    });
  }

  /**
   * Deletes stored files that no modpack entry uses. Recent ones are kept for a day: they may
   * belong to an upload in progress, or to a player who is still downloading the old version.
   */
  private async removeUnusedBlobs(justDropped: string[]) {
    // Start the one-day countdown now for files that were in the pack until this change.
    const now = new Date();
    for (const sha256 of justDropped) {
      await utimes(join(this.blobDir, sha256), now, now).catch(() => undefined);
    }
    const used = new Set(
      (await this.db.modpackFile.findMany({ select: { sha256: true } })).map((f) => f.sha256),
    );
    const cutoff = Date.now() - UNUSED_BLOB_TTL_MS;
    for (const name of await readdir(this.blobDir).catch(() => [])) {
      if (used.has(name)) continue;
      const path = join(this.blobDir, name);
      const info = await stat(path).catch(() => null);
      if (info && info.mtimeMs < cutoff) await rm(path, { force: true });
    }
  }
}
