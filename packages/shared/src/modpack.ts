/**
 * Rules for modpack file paths, shared by the backend (when the admin uploads)
 * and the launcher (when it downloads), so a bad path can never escape the game folder.
 */

/** Top-level folders the modpack may contain. */
export const MODPACK_FOLDERS = ['mods', 'config', 'resourcepacks', 'shaderpacks'] as const;

/** The launcher deletes anything in these folders that is not in the manifest. */
export const STRICT_FOLDERS = ['mods'] as const;

// Letters, digits and the punctuation real mod files use, e.g. "[Let's Do] Vinery & Co.jar".
// Not allowed: characters Windows forbids in file names (\ : * ? " < > |).
const SEGMENT = /^[A-Za-z0-9._+()\- [\]'&!,@#~=$%^{};]+$/;
/** Names Windows treats as devices, with any extension ("con", "nul.txt", ...). */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/**
 * Accepts paths like "mods/cobblemon-1.6.jar" or "config/cobblemon/main.json".
 * Rejects "..", absolute paths, backslashes and unknown top-level folders.
 */
export function isSafeModpackPath(path: string): boolean {
  if (path.length === 0 || path.length > 200) return false;
  const parts = path.split('/');
  if (parts.length < 2) return false;
  if (!(MODPACK_FOLDERS as readonly string[]).includes(parts[0]!)) return false;
  return parts.every(
    (p) =>
      SEGMENT.test(p) &&
      // Windows drops trailing dots and spaces. This also rejects "." and "..".
      !p.endsWith('.') &&
      p.trim() === p &&
      !WINDOWS_RESERVED.test(p),
  );
}
