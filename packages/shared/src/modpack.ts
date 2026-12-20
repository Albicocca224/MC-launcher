/**
 * Rules for modpack file paths, shared by the backend (when the admin uploads)
 * and the launcher (when it downloads), so a bad path can never escape the game folder.
 */

/** Top-level folders the modpack may contain. */
export const MODPACK_FOLDERS = ['mods', 'config', 'resourcepacks', 'shaderpacks'] as const;

/** The launcher deletes anything in these folders that is not in the manifest. */
export const STRICT_FOLDERS = ['mods'] as const;

const SEGMENT = /^[A-Za-z0-9._+()\- ]+$/;

/**
 * Accepts paths like "mods/cobblemon-1.6.jar" or "config/cobblemon/main.json".
 * Rejects "..", absolute paths, backslashes and unknown top-level folders.
 */
export function isSafeModpackPath(path: string): boolean {
  if (path.length === 0 || path.length > 200) return false;
  const parts = path.split('/');
  if (parts.length < 2) return false;
  if (!(MODPACK_FOLDERS as readonly string[]).includes(parts[0]!)) return false;
  return parts.every((p) => SEGMENT.test(p) && p !== '.' && p !== '..' && p.trim() === p);
}
