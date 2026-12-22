import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clampRam, defaultRamMb, loadSettings, maxRamMb, updateSettings } from './settings';

describe('RAM settings', () => {
  it('picks 6 GB on 16 GB machines and 4 GB on 8 GB machines', () => {
    expect(defaultRamMb(16384)).toBe(6144);
    expect(defaultRamMb(8192)).toBe(4096);
  });

  it('leaves 2 GB for the system and caps at 16 GB', () => {
    expect(maxRamMb(8192)).toBe(6144);
    expect(maxRamMb(65536)).toBe(16384);
  });

  it('clamps and rounds to 512 MB steps', () => {
    expect(clampRam(100, 16384)).toBe(2048);
    expect(clampRam(5000, 16384)).toBe(5120);
    expect(clampRam(99999, 16384)).toBe(14336);
  });
});

describe('settings file', () => {
  it('changes one setting without losing the other', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'set-')), 'settings.json');
    await updateSettings(file, { ramMb: 2048 });
    await updateSettings(file, { language: 'ru' });
    expect(await loadSettings(file)).toEqual({ ramMb: 2048, language: 'ru' });
  });

  it('ignores invalid values', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'set-')), 'settings.json');
    await writeFile(file, '{"ramMb":"lots","language":"klingon"}');
    expect(await loadSettings(file)).toEqual({ ramMb: defaultRamMb(), language: undefined });
  });
});
