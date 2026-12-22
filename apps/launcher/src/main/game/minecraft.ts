import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { downloadAll, fetchJson, type DownloadTask } from './download';
import { libraryKey, mavenPath } from './maven';
import { rulesAllow } from './rules';
import type { AssetIndex, FabricProfile, Library, Platform, VersionJson } from './types';

export const VERSION_MANIFEST_URL =
  'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
export const ASSETS_URL = 'https://resources.download.minecraft.net';
export const FABRIC_META_URL = 'https://meta.fabricmc.net/v2';

/** Folders shared by all game installs inside the launcher's data folder. */
export interface GameDirs {
  root: string;
  versions: string;
  libraries: string;
  assets: string;
}

export function gameDirs(root: string): GameDirs {
  return {
    root,
    versions: join(root, 'versions'),
    libraries: join(root, 'libraries'),
    assets: join(root, 'assets'),
  };
}

/** Reads a JSON file saved by an earlier launch, or null if it is missing or damaged. */
async function readCachedJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * Downloads (or reuses) the vanilla version JSON for e.g. "1.21.1".
 * It is cached on disk and checked against the SHA-1 Mojang publishes. If Mojang's version
 * list is down, the copy from an earlier launch is used so players can still play.
 */
export async function loadVersionJson(
  dirs: GameDirs,
  mcVersion: string,
  fetchFn: typeof fetch = fetch,
): Promise<VersionJson> {
  const dest = join(dirs.versions, mcVersion, `${mcVersion}.json`);
  let manifest: { versions: { id: string; url: string; sha1: string }[] };
  try {
    manifest = await fetchJson(VERSION_MANIFEST_URL, fetchFn);
  } catch (err) {
    const cached = await readCachedJson<VersionJson>(dest);
    if (cached) return cached;
    throw err;
  }
  const entry = manifest.versions.find((v) => v.id === mcVersion);
  if (!entry) throw new Error(`Minecraft ${mcVersion} not found in Mojang's version list.`);
  await downloadAll([{ url: entry.url, dest, sha1: entry.sha1 }], { fetchFn });
  return JSON.parse(await readFile(dest, 'utf8')) as VersionJson;
}

/**
 * Downloads Fabric's profile for a Minecraft + loader version. A published profile never
 * changes, so it is saved and reused: later launches work even when Fabric's site is down.
 */
export async function loadFabricProfile(
  dirs: GameDirs,
  mcVersion: string,
  loaderVersion: string,
  fetchFn: typeof fetch = fetch,
): Promise<FabricProfile> {
  const file = join(dirs.versions, mcVersion, `fabric-${loaderVersion}.json`);
  const cached = await readCachedJson<FabricProfile>(file);
  if (cached) return cached;
  const profile = await fetchJson<FabricProfile>(
    `${FABRIC_META_URL}/versions/loader/${mcVersion}/${loaderVersion}/profile/json`,
    fetchFn,
  );
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(profile, null, 2));
  return profile;
}

/**
 * Combines vanilla + Fabric into one version: Fabric's main class and extra arguments,
 * and Fabric's libraries replacing vanilla ones with the same name (e.g. a newer ASM).
 */
export function mergeFabric(vanilla: VersionJson, fabric: FabricProfile): VersionJson {
  const fabricKeys = new Set(fabric.libraries.map((l) => libraryKey(l.name)));
  return {
    ...vanilla,
    id: fabric.id,
    mainClass: fabric.mainClass,
    libraries: [
      ...fabric.libraries,
      ...vanilla.libraries.filter((l) => !fabricKeys.has(libraryKey(l.name))),
    ],
    arguments: {
      game: [...vanilla.arguments.game, ...(fabric.arguments?.game ?? [])],
      jvm: [...vanilla.arguments.jvm, ...(fabric.arguments?.jvm ?? [])],
    },
  };
}

/** Works out which library jars this platform needs: download tasks + classpath entries. */
export function libraryTasks(
  libraries: Library[],
  platform: Platform,
  librariesDir: string,
): DownloadTask[] {
  const tasks: DownloadTask[] = [];
  for (const lib of libraries) {
    if (!rulesAllow(lib.rules, platform)) continue;
    const artifact = lib.downloads?.artifact;
    if (artifact) {
      // Vanilla style: exact URL and hash given.
      tasks.push({
        url: artifact.url,
        dest: join(librariesDir, artifact.path),
        sha1: artifact.sha1,
        size: artifact.size,
      });
    } else if (lib.url) {
      // Fabric style: Maven repository + coordinates.
      const path = mavenPath(lib.name);
      tasks.push({
        url: lib.url.replace(/\/?$/, '/') + path,
        dest: join(librariesDir, path),
        sha1: lib.sha1,
        size: lib.size,
      });
    }
    // Libraries with neither (old-style natives) are not used by modern versions.
  }
  return tasks;
}

/** The client jar, the asset index, and the logging config. */
export function versionFileTasks(version: VersionJson, dirs: GameDirs, vanillaId: string) {
  const tasks: DownloadTask[] = [
    {
      url: version.downloads.client.url,
      dest: join(dirs.versions, vanillaId, `${vanillaId}.jar`),
      sha1: version.downloads.client.sha1,
      size: version.downloads.client.size,
    },
    {
      url: version.assetIndex.url,
      dest: join(dirs.assets, 'indexes', `${version.assetIndex.id}.json`),
      sha1: version.assetIndex.sha1,
      size: version.assetIndex.size,
    },
  ];
  const logging = version.logging?.client;
  if (logging) {
    tasks.push({
      url: logging.file.url,
      dest: join(dirs.assets, 'log_configs', logging.file.id),
      sha1: logging.file.sha1,
      size: logging.file.size,
    });
  }
  return tasks;
}

/** Sounds, languages, etc. Each object is stored under its own hash. */
export function assetTasks(index: AssetIndex, assetsDir: string): DownloadTask[] {
  const seen = new Set<string>();
  const tasks: DownloadTask[] = [];
  for (const { hash, size } of Object.values(index.objects)) {
    if (seen.has(hash)) continue;
    seen.add(hash);
    const sub = `${hash.slice(0, 2)}/${hash}`;
    tasks.push({
      url: `${ASSETS_URL}/${sub}`,
      dest: join(assetsDir, 'objects', sub),
      sha1: hash,
      size,
    });
  }
  return tasks;
}
