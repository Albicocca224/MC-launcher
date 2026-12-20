import { existsSync } from 'node:fs';
import { chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import extractZip from 'extract-zip';
import * as tar from 'tar';
import { downloadAll, fetchJson } from './download';

/**
 * Downloads a Java runtime (Eclipse Temurin JRE) from Adoptium on first launch.
 * Minecraft 1.21 needs Java 21. Nothing is hosted by us: players download it from Adoptium.
 */
export const JAVA_MAJOR = 21;

interface AdoptiumAsset {
  release_name: string;
  binary: { package: { link: string; checksum: string; size: number; name: string } };
}

/** Adoptium's names for operating systems and CPU types. */
export function adoptiumPlatform(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): { os: string; arch: string } {
  const os = platform === 'win32' ? 'windows' : platform === 'darwin' ? 'mac' : 'linux';
  return { os, arch: arch === 'arm64' ? 'aarch64' : 'x64' };
}

export function adoptiumUrl(os: string, arch: string): string {
  return (
    `https://api.adoptium.net/v3/assets/latest/${JAVA_MAJOR}/hotspot` +
    `?architecture=${arch}&image_type=jre&os=${os}&vendor=eclipse`
  );
}

/** Finds bin/javaw.exe (Windows, no console window) or bin/java inside an extracted JRE. */
export async function findJavaExecutable(dir: string, os: string): Promise<string | null> {
  const exe = os === 'windows' ? 'javaw.exe' : 'java';
  const inside = (base: string) =>
    [join(base, 'bin', exe), join(base, 'Contents', 'Home', 'bin', exe)].find((c) => existsSync(c));

  const direct = inside(dir);
  if (direct) return direct;
  // The archive has one top-level folder like "jdk-21.0.5+11-jre"; look one level down.
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = inside(join(dir, entry.name));
      if (found) return found;
    }
  }
  return null;
}

/**
 * Returns the path to a Java 21 executable, installing it into runtimeDir if needed.
 * The install is skipped when a previous one finished (marked by install.json).
 */
export async function ensureJava(
  runtimeDir: string,
  onProgress?: (fraction: number) => void,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const { os, arch } = adoptiumPlatform();
  const installDir = join(runtimeDir, `java-${JAVA_MAJOR}`);
  const marker = join(installDir, 'install.json');

  if (existsSync(marker)) {
    const java = await findJavaExecutable(join(installDir, 'jre'), os);
    if (java) return java;
  }

  const assets = await fetchJson<AdoptiumAsset[]>(adoptiumUrl(os, arch), fetchFn);
  const asset = assets[0];
  if (!asset) throw new Error(`No Java ${JAVA_MAJOR} download available for ${os}/${arch}.`);
  const pkg = asset.binary.package;

  await rm(installDir, { recursive: true, force: true });
  await mkdir(installDir, { recursive: true });
  const archive = join(installDir, pkg.name);
  await downloadAll([{ url: pkg.link, dest: archive, sha256: pkg.checksum, size: pkg.size }], {
    fetchFn,
    onProgress: (p) => onProgress?.(p.doneFiles / p.totalFiles),
  });

  const jreDir = join(installDir, 'jre');
  await mkdir(jreDir, { recursive: true });
  if (pkg.name.endsWith('.zip')) {
    await extractZip(archive, { dir: jreDir });
  } else {
    await tar.x({ file: archive, cwd: jreDir });
  }
  await rm(archive, { force: true });

  const java = await findJavaExecutable(jreDir, os);
  if (!java) throw new Error('Java was downloaded but the executable was not found.');
  if (os !== 'windows') await chmod(java, 0o755);
  await writeFile(marker, JSON.stringify({ release: asset.release_name }, null, 2));
  return java;
}

/** The installed Java release name, for showing in the UI or logs. */
export async function installedJavaRelease(runtimeDir: string): Promise<string | null> {
  try {
    const data = JSON.parse(
      await readFile(join(runtimeDir, `java-${JAVA_MAJOR}`, 'install.json'), 'utf8'),
    );
    return data.release ?? null;
  } catch {
    return null;
  }
}
