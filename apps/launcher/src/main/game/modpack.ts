import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { defaultFileTarget, isSafeModpackPath, STRICT_FOLDERS, type Manifest } from '@mc/shared';
import { UserError } from '../errors';
import { downloadAll, fetchJson, type DownloadProgress, type DownloadTask } from './download';

/** Downloads the modpack manifest and refuses anything that could write outside the game folder. */
export async function fetchManifest(backendUrl: string, fetchFn?: typeof fetch): Promise<Manifest> {
  const manifest = await fetchJson<Manifest>(`${backendUrl}/api/modpack/manifest`, fetchFn);
  for (const file of manifest.files) {
    if (!isSafeModpackPath(file.path) || !/^[0-9a-f]{64}$/.test(file.sha256)) {
      throw new UserError('error.badModpackFile', { path: file.path });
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

const STATE_FILE = 'modpack-files.json';

/** What the previous sync installed: file path -> SHA-256. Empty on a first run. */
async function loadInstalled(gameDir: string): Promise<Map<string, string>> {
  try {
    const data = JSON.parse(await readFile(join(gameDir, STATE_FILE), 'utf8')) as unknown;
    return new Map(
      Object.entries(data as Record<string, string>).filter(([path]) => isSafeModpackPath(path)),
    );
  } catch {
    return new Map();
  }
}

const isStrict = (path: string) =>
  (STRICT_FOLDERS as readonly string[]).includes(path.split('/')[0]!);

/**
 * Makes the game folder match the manifest:
 *  1. download missing or changed files (checked by SHA-256). Outside mods/, a file the player
 *     edited (e.g. a mod's settings) is kept until the modpack ships a new version of it,
 *  2. copy starting settings ("defaults/...") the player does not have yet,
 *  3. delete anything in mods/ that is not in the manifest, so players can't add their own mods,
 *  4. delete other files that an older modpack version installed and the new one dropped.
 * Returns the paths that were deleted.
 */
export async function syncModpack(
  manifest: Manifest,
  gameDir: string,
  options: { onProgress?: (p: DownloadProgress) => void; fetchFn?: typeof fetch } = {},
): Promise<string[]> {
  const fullPath = (path: string) => join(gameDir, ...path.split('/'));
  const installed = await loadInstalled(gameDir);

  const tasks: DownloadTask[] = [];
  for (const f of manifest.files) {
    const target = defaultFileTarget(f.path);
    const dest = fullPath(target ?? f.path);
    const unchangedInPack = !isStrict(f.path) && installed.get(f.path) === f.sha256;
    // Never undo the player's own settings (see 1 and 2 above).
    if ((target !== null || unchangedInPack) && existsSync(dest)) continue;
    tasks.push({ url: f.url, dest, sha256: f.sha256, size: f.size });
  }
  await downloadAll(tasks, options);

  // Windows ignores upper/lower case in file names, so compare without it.
  const wanted = new Set(
    manifest.files.map((f) => (defaultFileTarget(f.path) ?? f.path).toLowerCase()),
  );
  const candidates = new Set(installed.keys());
  for (const folder of STRICT_FOLDERS) {
    for (const path of await listFiles(join(gameDir, folder), gameDir)) candidates.add(path);
  }
  const removed: string[] = [];
  for (const path of candidates) {
    if (wanted.has(path.toLowerCase()) || !existsSync(fullPath(path))) continue;
    await rm(fullPath(path), { force: true });
    removed.push(path);
  }

  // Remember which modpack version is installed (useful when debugging player issues).
  // On a first run with an empty modpack, nothing has created the folder yet.
  await mkdir(gameDir, { recursive: true });
  await writeFile(join(gameDir, 'modpack-version.txt'), String(manifest.version));
  await writeFile(
    join(gameDir, STATE_FILE),
    JSON.stringify(Object.fromEntries(manifest.files.map((f) => [f.path, f.sha256])), null, 2),
  );
  return removed;
}
