import { readFile, writeFile } from 'node:fs/promises';
import { totalmem } from 'node:os';

export interface Settings {
  /** Memory given to Minecraft, in MB. */
  ramMb: number;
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

export async function loadSettings(file: string): Promise<Settings> {
  try {
    const data = JSON.parse(await readFile(file, 'utf8')) as Partial<Settings>;
    return { ramMb: clampRam(data.ramMb ?? defaultRamMb()) };
  } catch {
    return { ramMb: defaultRamMb() };
  }
}

export async function saveSettings(file: string, settings: Settings): Promise<Settings> {
  const clean = { ramMb: clampRam(settings.ramMb) };
  await writeFile(file, JSON.stringify(clean, null, 2));
  return clean;
}
