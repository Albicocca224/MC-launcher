import { isSafeModpackPath, MODPACK_FOLDERS } from '@mc/shared';

/** True if the path starts in a modpack folder, i.e. the admin chose "mods", not the whole pack. */
export function isInsidePackFolder(relativePath: string): boolean {
  const root = relativePath.split('/')[0]!;
  return root === 'defaults' || (MODPACK_FOLDERS as readonly string[]).includes(root);
}

/**
 * Turns the path of a file in a chosen folder into its path in the modpack.
 * "MyPack/mods/a.jar" -> "mods/a.jar". Choosing the "mods" folder itself also works.
 */
export function toModpackPath(relativePath: string): string {
  if (isInsidePackFolder(relativePath)) return relativePath;
  return relativePath.split('/').slice(1).join('/');
}

export interface PlannedFile<F> {
  path: string;
  sha256: string;
  file: F;
}

export interface Plan<F> {
  /** Every accepted file of the folder. */
  files: PlannedFile<F>[];
  /** The ones the server does not have yet, or has with different content. */
  changed: PlannedFile<F>[];
  /** In the modpack now, but not in the folder. */
  missing: string[];
}

/** Compares a folder with the current modpack. */
export function makePlan<F>(
  files: PlannedFile<F>[],
  current: { path: string; sha256: string }[],
): Plan<F> {
  const now = new Map(current.map((f) => [f.path, f.sha256]));
  const listed = new Set(files.map((f) => f.path));
  return {
    files,
    changed: files.filter((f) => now.get(f.path) !== f.sha256),
    missing: current.map((f) => f.path).filter((path) => !listed.has(path)),
  };
}

/** Splits a folder into files the modpack accepts and ones it does not (wrong folder or name). */
export function sortFiles<F>(files: { relativePath: string; file: F }[]) {
  const accepted: { path: string; file: F }[] = [];
  const skipped: string[] = [];
  for (const { relativePath, file } of files) {
    const path = toModpackPath(relativePath);
    if (isSafeModpackPath(path)) accepted.push({ path, file });
    else skipped.push(relativePath);
  }
  return { accepted, skipped };
}
