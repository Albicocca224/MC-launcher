/**
 * Shapes of the JSON files Mojang and Fabric publish. Only the fields we use are listed.
 * Reference: https://minecraft.wiki/w/Client.json
 */

export type OsName = 'windows' | 'osx' | 'linux';

export interface Rule {
  action: 'allow' | 'disallow';
  os?: { name?: string; arch?: string };
  features?: Record<string, boolean>;
}

/** A launch argument: either always used, or only when its rules match. */
export type Argument = string | { rules: Rule[]; value: string | string[] };

export interface Artifact {
  path: string;
  sha1: string;
  size: number;
  url: string;
}

export interface Library {
  /** Maven coordinates, e.g. "org.lwjgl:lwjgl:3.3.3:natives-windows". */
  name: string;
  /** Vanilla libraries say exactly where to download from. */
  downloads?: { artifact?: Artifact };
  /** Fabric libraries give a Maven repository base URL instead. */
  url?: string;
  sha1?: string;
  size?: number;
  rules?: Rule[];
}

export interface VersionJson {
  id: string;
  type: string;
  mainClass: string;
  inheritsFrom?: string;
  arguments: { game: Argument[]; jvm: Argument[] };
  assetIndex: { id: string; sha1: string; size: number; url: string };
  assets: string;
  downloads: { client: { sha1: string; size: number; url: string } };
  libraries: Library[];
  logging?: {
    client?: { argument: string; file: { id: string; sha1: string; size: number; url: string } };
  };
  javaVersion?: { majorVersion: number };
}

/** Fabric's "profile" JSON, which builds on top of a vanilla version. */
export interface FabricProfile {
  id: string;
  inheritsFrom: string;
  mainClass: string;
  arguments?: { game?: Argument[]; jvm?: Argument[] };
  libraries: Library[];
}

export interface AssetIndex {
  objects: Record<string, { hash: string; size: number }>;
}

/** Facts about the player's computer that decide which libraries/arguments apply. */
export interface Platform {
  os: OsName;
  arch: 'x86' | 'x86_64' | 'arm64';
  features: Record<string, boolean>;
}

export function currentPlatform(features: Record<string, boolean> = {}): Platform {
  const os: OsName =
    process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
  const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' ? 'x86' : 'x86_64';
  return { os, arch, features };
}
