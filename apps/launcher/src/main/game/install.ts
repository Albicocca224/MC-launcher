import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LocalizedText, MessageKey, MessageParams } from '../../i18n';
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
  /** Text for the progress bar, e.g. "Downloading game assets (120/3400)". */
  message: LocalizedText;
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
  const progress = (key: MessageKey, fraction: number, params?: MessageParams) =>
    opts.onProgress?.({ message: { key, params }, fraction });
  const counter = (key: MessageKey) => (p: { doneFiles: number; totalFiles: number }) =>
    progress(key, p.totalFiles ? p.doneFiles / p.totalFiles : 1, {
      done: p.doneFiles,
      total: p.totalFiles,
    });

  progress('progress.checkingJava', 0);
  const javaPath = await ensureJava(
    join(dataDir, 'runtime'),
    (f) => progress('progress.downloadingJava', f),
    fetchFn,
  );

  progress('progress.checkingMinecraft', 0);
  const dirs = gameDirs(dataDir);
  const vanilla = await loadVersionJson(dirs, mcVersion, fetchFn);
  const fabric = await loadFabricProfile(dirs, mcVersion, loaderVersion, fetchFn);
  const version = mergeFabric(vanilla, fabric);

  const libs = libraryTasks(version.libraries, platform, dirs.libraries);
  await downloadAll([...versionFileTasks(vanilla, dirs, mcVersion), ...libs], {
    fetchFn,
    onProgress: counter('progress.downloadingMinecraft'),
  });

  const index = JSON.parse(
    await readFile(join(dirs.assets, 'indexes', `${vanilla.assetIndex.id}.json`), 'utf8'),
  ) as AssetIndex;
  await downloadAll(assetTasks(index, dirs.assets), {
    fetchFn,
    concurrency: 16,
    onProgress: counter('progress.downloadingAssets'),
  });

  progress('progress.checkingLogin', 1);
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
