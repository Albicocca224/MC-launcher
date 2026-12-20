import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isSafeModpackPath, type Manifest } from '@mc/shared';
import type { Db } from '../db.js';
import { Errors } from '../lib/errors.js';

/** Largest single file the admin may upload (Cobblemon itself is ~100 MB). */
export const MAX_UPLOAD_BYTES = 256 * 1024 * 1024;
const SHA256 = /^[0-9a-f]{64}$/;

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

  private async bumpVersion() {
    await this.state();
    await this.db.modpackState.update({ where: { id: 1 }, data: { version: { increment: 1 } } });
  }

  /** Saves an uploaded file (streamed, never fully in memory) and adds/replaces it in the pack. */
  async putFile(path: string, content: Readable) {
    if (!isSafeModpackPath(path)) {
      throw Errors.badRequest(
        'Invalid path. Use e.g. "mods/name.jar" or "config/name.json" (letters, numbers, . _ - + ( ) and spaces).',
      );
    }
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
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
    if (size === 0) {
      await rm(tmp, { force: true });
      throw Errors.badRequest('The file is empty.');
    }

    const sha256 = hash.digest('hex');
    await rename(tmp, join(this.blobDir, sha256));

    const previous = await this.db.modpackFile.findUnique({ where: { path } });
    const file = await this.db.modpackFile.upsert({
      where: { path },
      update: { sha256, size },
      create: { path, sha256, size },
    });
    if (previous?.sha256 !== sha256) await this.bumpVersion();
    if (previous && previous.sha256 !== sha256) await this.removeBlobIfUnused(previous.sha256);
    return file;
  }

  async deleteFile(path: string) {
    const file = await this.db.modpackFile.findUnique({ where: { path } });
    if (!file) throw Errors.notFound('File not found.');
    await this.db.modpackFile.delete({ where: { path } });
    await this.bumpVersion();
    await this.removeBlobIfUnused(file.sha256);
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

  private async removeBlobIfUnused(sha256: string) {
    const stillUsed = await this.db.modpackFile.count({ where: { sha256 } });
    if (stillUsed === 0) await rm(join(this.blobDir, sha256), { force: true });
  }
}
