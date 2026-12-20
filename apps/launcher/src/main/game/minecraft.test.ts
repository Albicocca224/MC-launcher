import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fabric, vanilla, windows } from './fixtures';
import { assetTasks, libraryTasks, mergeFabric } from './minecraft';

describe('mergeFabric', () => {
  const merged = mergeFabric(vanilla, fabric);

  it('uses the Fabric main class and id', () => {
    expect(merged.mainClass).toBe(fabric.mainClass);
    expect(merged.id).toBe(fabric.id);
  });

  it('replaces vanilla libraries that Fabric also ships', () => {
    const names = merged.libraries.map((l) => l.name);
    expect(names).toContain('org.ow2.asm:asm:9.8');
    expect(names).not.toContain('org.ow2.asm:asm:9.3');
    expect(names).toContain('org.lwjgl:lwjgl:3.3.3:natives-windows');
  });

  it('appends Fabric arguments', () => {
    expect(merged.arguments.jvm.at(-1)).toBe('-DFabricMcEmu= net.minecraft.client.main.Main ');
  });
});

describe('libraryTasks', () => {
  it('only includes libraries for this platform, with Maven URLs for Fabric', () => {
    const tasks = libraryTasks(mergeFabric(vanilla, fabric).libraries, windows, '/libs');
    const urls = tasks.map((t) => t.url);
    expect(urls).toContain('https://libraries.minecraft.net/w.jar');
    expect(urls).not.toContain('https://libraries.minecraft.net/l.jar');
    expect(urls).toContain(
      'https://maven.fabricmc.net/net/fabricmc/fabric-loader/0.19.5/fabric-loader-0.19.5.jar',
    );
    const asm = tasks.find((t) => t.url.includes('asm'))!;
    expect(asm).toMatchObject({
      sha1: 'new',
      size: 5,
      dest: join('/libs', 'org/ow2/asm/asm/9.8/asm-9.8.jar'),
    });
  });
});

describe('assetTasks', () => {
  it('stores objects by hash and skips duplicates', () => {
    const tasks = assetTasks(
      {
        objects: {
          'a.ogg': { hash: 'abcdef', size: 10 },
          'b.ogg': { hash: 'abcdef', size: 10 },
          'c.json': { hash: '123456', size: 4 },
        },
      },
      '/assets',
    );
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toEqual({
      url: 'https://resources.download.minecraft.net/ab/abcdef',
      dest: join('/assets', 'objects', 'ab/abcdef'),
      sha1: 'abcdef',
      size: 10,
    });
  });
});
