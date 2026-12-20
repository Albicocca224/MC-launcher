import { describe, expect, it } from 'vitest';
import { clampRam, defaultRamMb, maxRamMb } from './settings';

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
