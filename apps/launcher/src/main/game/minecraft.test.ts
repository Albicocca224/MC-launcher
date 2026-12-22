import { createHash } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fabric, vanilla, windows } from './fixtures';
import {
  assetTasks,
  gameDirs,
  libraryTasks,
  loadFabricProfile,
  loadVersionJson,
  mergeFabric,
  VERSION_MANIFEST_URL,
} from './minecraft';

const offline = (async () => {
  throw new TypeError('fetch failed');
}) as unknown as typeof fetch;

describe('starting while Mojang or Fabric is down', () => {
  it('reuses the version files saved by an earlier launch', async () => {
    const dirs = gameDirs(await mkdtemp(join(tmpdir(), 'mc-')));
    const body = JSON.stringify(vanilla);
    const sha1 = createHash('sha1').update(body).digest('hex');
    const online = (async (url: string) => {
      if (url === VERSION_MANIFEST_URL) {
        return Response.json({ versions: [{ id: '1.21.1', url: 'https://m/v.json', sha1 }] });
      }
      return url === 'https://m/v.json' ? new Response(body) : Response.json(fabric);
    }) as unknown as typeof fetch;

    await expect(loadVersionJson(dirs, '1.21.1', offline)).rejects.toThrow();
    await loadVersionJson(dirs, '1.21.1', online);
    await loadFabricProfile(dirs, '1.21.1', '0.19.5', online);

    expect((await loadVersionJson(dirs, '1.21.1', offline)).id).toBe('1.21.1');
    expect(await loadFabricProfile(dirs, '1.21.1', '0.19.5', offline)).toEqual(fabric);
  });
});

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
