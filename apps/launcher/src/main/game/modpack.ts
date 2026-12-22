import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { defaultFileTarget, isSafeModpackPath, STRICT_FOLDERS, type Manifest } from '@mc/shared';
import { downloadAll, fetchJson, type DownloadProgress, type DownloadTask } from './download';

/** Downloads the modpack manifest and refuses anything that could write outside the game folder. */
export async function fetchManifest(backendUrl: string, fetchFn?: typeof fetch): Promise<Manifest> {
  const manifest = await fetchJson<Manifest>(`${backendUrl}/api/modpack/manifest`, fetchFn);
  for (const file of manifest.files) {
    if (!isSafeModpackPath(file.path) || !/^[0-9a-f]{64}$/.test(file.sha256)) {
      throw new Error(`The server sent an invalid modpack file: ${file.path}`);
    }
  }
  return manifest;
}

/** Lists every file under a folder, as paths relative to `base` with forward slashes. */
async function listFiles(dir: string, base: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full, base)));
    else out.push(relative(base, full).split(sep).join('/'));
  }
  return out;
}

/**
 * Makes the game folder match the manifest:
 *  1. download missing or changed files (checked by SHA-256),
 *  2. copy starting settings ("defaults/...") the player does not have yet,
 *  3. delete anything in mods/ that is not in the manifest, so players can't add their own mods.
 * Returns the paths that were deleted.
 */
export async function syncModpack(
  manifest: Manifest,
  gameDir: string,
  options: { onProgress?: (p: DownloadProgress) => void; fetchFn?: typeof fetch } = {},
): Promise<string[]> {
  const tasks: DownloadTask[] = [];
  for (const f of manifest.files) {
    const target = defaultFileTarget(f.path);
    const dest = join(gameDir, ...(target ?? f.path).split('/'));
    if (target !== null && existsSync(dest)) continue; // never overwrite the player's settings
    tasks.push({ url: f.url, dest, sha256: f.sha256, size: f.size });
  }
  await downloadAll(tasks, options);

  const wanted = new Set(manifest.files.map((f) => f.path));
  const removed: string[] = [];
  for (const folder of STRICT_FOLDERS) {
    for (const path of await listFiles(join(gameDir, folder), gameDir)) {
      if (!wanted.has(path)) {
        await rm(join(gameDir, ...path.split('/')), { force: true });
        removed.push(path);
      }
    }
  }

  // Remember which modpack version is installed (useful when debugging player issues).
  // On a first run with an empty modpack, nothing has created the folder yet.
  await mkdir(gameDir, { recursive: true });
  await writeFile(join(gameDir, 'modpack-version.txt'), String(manifest.version));
  return removed;
}
