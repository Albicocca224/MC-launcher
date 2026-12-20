/**
 * The modpack manifest served by the backend and read by the launcher.
 * The launcher makes the game folder match this list exactly.
 */
export interface ManifestFile {
  /** Path relative to the game folder, always with forward slashes, e.g. "mods/cobblemon.jar". */
  path: string;
  /** Lowercase hex SHA-256 of the file contents. */
  sha256: string;
  /** File size in bytes. */
  size: number;
  /** Absolute URL to download the file from. */
  url: string;
}

export interface Manifest {
  /** Increases every time the admin changes the modpack. */
  version: number;
  minecraftVersion: string;
  fabricLoaderVersion: string;
  files: ManifestFile[];
}
