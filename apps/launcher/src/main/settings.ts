import { readFile, writeFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { isLanguage, type Language } from '../i18n';

export interface Settings {
  /** Memory given to Minecraft, in MB. */
  ramMb: number;
  /** Not set until the player picks one; until then we follow the system language. */
  language?: Language;
}

const GB = 1024;
export const MIN_RAM_MB = 2 * GB;

/** The most RAM we allow: leave 2 GB for Windows, and never more than 16 GB. */
export function maxRamMb(totalMb = Math.floor(totalmem() / 1024 / 1024)): number {
  return Math.max(MIN_RAM_MB, Math.min(16 * GB, totalMb - 2 * GB));
}

/** Cobblemon + ~30 mods runs well with 6 GB; use 4 GB on machines with 8 GB or less. */
export function defaultRamMb(totalMb = Math.floor(totalmem() / 1024 / 1024)): number {
  return Math.min(totalMb >= 12 * GB ? 6 * GB : 4 * GB, maxRamMb(totalMb));
}

export function clampRam(ramMb: number, totalMb?: number): number {
  const rounded = Math.round(ramMb / 512) * 512;
  return Math.min(maxRamMb(totalMb), Math.max(MIN_RAM_MB, rounded));
}

/** Fills in defaults and drops anything invalid (the player may have edited the file). */
function cleanSettings(data: Partial<Settings>): Settings {
  return {
    ramMb: clampRam(typeof data.ramMb === 'number' ? data.ramMb : defaultRamMb()),
    language: isLanguage(data.language) ? data.language : undefined,
  };
}

export async function loadSettings(file: string): Promise<Settings> {
  try {
    return cleanSettings(JSON.parse(await readFile(file, 'utf8')) as Partial<Settings>);
  } catch {
    return cleanSettings({});
  }
}

/** Changes the given settings and keeps the others. */
export async function updateSettings(file: string, changes: Partial<Settings>): Promise<Settings> {
  const settings = cleanSettings({ ...(await loadSettings(file)), ...changes });
  await writeFile(file, JSON.stringify(settings, null, 2));
  return settings;
}
