import { describe, expect, it } from 'vitest';
import { defaultFileTarget, isSafeModpackPath } from './modpack.js';

describe('isSafeModpackPath', () => {
  it.each([
    'mods/cobblemon-1.6.1+1.21.1.jar',
    'config/cobblemon/main.json',
    'resourcepacks/My Pack.zip',
    "mods/[Let's Do] Vinery & Co.jar",
    'defaults/options.txt',
    'defaults/config/sodium-options.json',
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
    'options.txt',
    'defaults/mods/x.jar',
    'defaults/servers.dat',
    'defaults/config/../../x.json',
    'defaults/defaults/options.txt',
  ])('rejects %s', (p) => expect(isSafeModpackPath(p)).toBe(false));
});

describe('defaultFileTarget', () => {
  it('maps defaults/ files into the game folder and ignores the rest', () => {
    expect(defaultFileTarget('defaults/config/a.json')).toBe('config/a.json');
    expect(defaultFileTarget('config/a.json')).toBeNull();
  });
});
