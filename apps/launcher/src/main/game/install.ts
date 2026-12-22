import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureAuthlibInjector } from './authlib';
import { downloadAll } from './download';
import { ensureJava } from './java';
import {
  assetTasks,
  gameDirs,
  libraryTasks,
  loadFabricProfile,
  loadVersionJson,
  mergeFabric,
  versionFileTasks,
  type GameDirs,
} from './minecraft';
import type { AssetIndex, Platform, VersionJson } from './types';

export interface InstallProgress {
  /** Short text for the progress bar, e.g. "Downloading assets (120/3400)". */
  message: string;
  /** 0..1 for this phase. */
  fraction: number;
}

export interface InstalledGame {
  javaPath: string;
  authlibPath: string;
  /** Vanilla + Fabric merged. */
  version: VersionJson;
  vanillaId: string;
  dirs: GameDirs;
  /** Library jars, in classpath order. */
  libraryPaths: string[];
}

export interface InstallOptions {
  dataDir: string;
  mcVersion: string;
  loaderVersion: string;
  platform: Platform;
  onProgress?: (p: InstallProgress) => void;
  fetchFn?: typeof fetch;
}

/**
 * Makes sure Java, Minecraft, Fabric and authlib-injector are all installed and intact.
 * Safe to call on every launch: files that are already correct are not downloaded again.
 */
export async function installGame(opts: InstallOptions): Promise<InstalledGame> {
  const { dataDir, mcVersion, loaderVersion, platform, fetchFn } = opts;
  const progress = (message: string, fraction: number) => opts.onProgress?.({ message, fraction });
  const counter = (label: string) => (p: { doneFiles: number; totalFiles: number }) =>
    progress(
      `${label} (${p.doneFiles}/${p.totalFiles})`,
      p.totalFiles ? p.doneFiles / p.totalFiles : 1,
    );

  progress('Checking Java', 0);
  const javaPath = await ensureJava(
    join(dataDir, 'runtime'),
    (f) => progress('Downloading Java', f),
    fetchFn,
  );

  progress('Checking Minecraft', 0);
  const dirs = gameDirs(dataDir);
  const vanilla = await loadVersionJson(dirs, mcVersion, fetchFn);
  const fabric = await loadFabricProfile(dirs, mcVersion, loaderVersion, fetchFn);
  const version = mergeFabric(vanilla, fabric);

  const libs = libraryTasks(version.libraries, platform, dirs.libraries);
  await downloadAll([...versionFileTasks(vanilla, dirs, mcVersion), ...libs], {
    fetchFn,
    onProgress: counter('Downloading Minecraft'),
  });

  const index = JSON.parse(
    await readFile(join(dirs.assets, 'indexes', `${vanilla.assetIndex.id}.json`), 'utf8'),
  ) as AssetIndex;
  await downloadAll(assetTasks(index, dirs.assets), {
    fetchFn,
    concurrency: 16,
    onProgress: counter('Downloading assets'),
  });

  progress('Checking login helper', 1);
  const authlibPath = await ensureAuthlibInjector(dataDir, fetchFn);

  return {
    javaPath,
    authlibPath,
    version,
    vanillaId: mcVersion,
    dirs,
    libraryPaths: [...new Set(libs.map((t) => t.dest))],
  };
}
