import { describe, expect, it } from 'vitest';
import { isSafeModpackPath } from './modpack.js';

describe('isSafeModpackPath', () => {
  it.each([
    'mods/cobblemon-1.6.1+1.21.1.jar',
    'config/cobblemon/main.json',
    'resourcepacks/My Pack.zip',
    "mods/[Let's Do] Vinery & Co.jar",
  ])('accepts %s', (p) => expect(isSafeModpackPath(p)).toBe(true));

  it.each([
    'mods',
    'cobblemon.jar',
    '../mods/x.jar',
    'mods/../../x.jar',
    '/mods/x.jar',
    'mods\\x.jar',
    'saves/world/level.dat',
    'mods/./x.jar',
    'mods//x.jar',
    'C:/mods/x.jar',
    'config/nul.txt',
    'config/name.',
    'mods/.../x.jar',
    'mods/what?.jar',
  ])('rejects %s', (p) => expect(isSafeModpackPath(p)).toBe(false));
});
