import { describe, expect, it } from 'vitest';
import { makePlan, sortFiles, toModpackPath } from './modpackPlan';

describe('toModpackPath', () => {
  it.each([
    ['MyPack/mods/a.jar', 'mods/a.jar'],
    ['MyPack/config/x/y.json', 'config/x/y.json'],
    ['mods/a.jar', 'mods/a.jar'],
    ['config/x/y.json', 'config/x/y.json'],
    ['client/defaults/config/a.json', 'defaults/config/a.json'],
    ['defaults/config/a.json', 'defaults/config/a.json'],
  ])('%s -> %s', (from, to) => expect(toModpackPath(from)).toBe(to));
});

describe('sortFiles', () => {
  it('skips files outside the modpack folders', () => {
    const { accepted, skipped } = sortFiles([
      { relativePath: 'P/mods/a.jar', file: 1 },
      { relativePath: 'P/saves/w/level.dat', file: 2 },
      { relativePath: 'P/readme.txt', file: 3 },
    ]);
    expect(accepted).toEqual([{ path: 'mods/a.jar', file: 1 }]);
    expect(skipped).toEqual(['P/saves/w/level.dat', 'P/readme.txt']);
  });
});

describe('makePlan', () => {
  it('finds new, changed and missing files', () => {
    const f = (path: string, sha256: string) => ({ path, sha256, file: path });
    const plan = makePlan(
      [f('mods/same.jar', '1'), f('mods/changed.jar', '2'), f('mods/new.jar', '3')],
      [f('mods/same.jar', '1'), f('mods/changed.jar', 'x'), f('mods/gone.jar', '4')],
    );
    expect(plan.changed.map((c) => c.path)).toEqual(['mods/changed.jar', 'mods/new.jar']);
    expect(plan.missing).toEqual(['mods/gone.jar']);
  });
});
