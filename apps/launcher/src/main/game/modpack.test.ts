import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Manifest } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { fetchManifest, syncModpack } from './modpack';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function serve(files: Record<string, string>) {
  return (async (url: string) =>
    files[url] === undefined
      ? new Response('missing', { status: 404 })
      : new Response(files[url])) as unknown as typeof fetch;
}

const manifest: Manifest = {
  version: 3,
  minecraftVersion: '1.21.1',
  fabricLoaderVersion: '0.19.5',
  files: [
    { path: 'mods/cobblemon.jar', sha256: sha256('cobble'), size: 6, url: 'https://s/1' },
    { path: 'config/cobblemon/main.json', sha256: sha256('{}'), size: 2, url: 'https://s/2' },
  ],
};

describe('syncModpack', () => {
  it('downloads the pack and removes mods that are not in it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-'));
    await mkdir(join(dir, 'mods', 'sub'), { recursive: true });
    await writeFile(join(dir, 'mods', 'xray.jar'), 'cheat');
    await writeFile(join(dir, 'mods', 'sub', 'hidden.jar'), 'cheat');
    await mkdir(join(dir, 'config'), { recursive: true });
    await writeFile(join(dir, 'config', 'player-setting.json'), 'keep me');

    const removed = await syncModpack(manifest, dir, {
      fetchFn: serve({ 'https://s/1': 'cobble', 'https://s/2': '{}' }),
    });

    expect(removed.sort()).toEqual(['mods/sub/hidden.jar', 'mods/xray.jar']);
    expect(await readFile(join(dir, 'mods', 'cobblemon.jar'), 'utf8')).toBe('cobble');
    expect(await readFile(join(dir, 'config', 'cobblemon', 'main.json'), 'utf8')).toBe('{}');
    // Only mods/ is strict; other config files are left alone.
    expect(existsSync(join(dir, 'config', 'player-setting.json'))).toBe(true);
    expect(await readFile(join(dir, 'modpack-version.txt'), 'utf8')).toBe('3');
  });

  it('works on a first run with an empty modpack', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'game-')), 'instance'); // does not exist yet
    expect(await syncModpack({ ...manifest, version: 0, files: [] }, dir)).toEqual([]);
    expect(await readFile(join(dir, 'modpack-version.txt'), 'utf8')).toBe('0');
  });

  it('installs default settings once and then keeps what the player changed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-'));
    const files = [
      { path: 'defaults/options.txt', sha256: sha256('fov:0'), size: 5, url: 'https://s/o' },
    ];
    const fetchFn = serve({ 'https://s/o': 'fov:0' });

    await syncModpack({ ...manifest, files }, dir, { fetchFn });
    expect(await readFile(join(dir, 'options.txt'), 'utf8')).toBe('fov:0');
    expect(existsSync(join(dir, 'defaults'))).toBe(false);

    await writeFile(join(dir, 'options.txt'), 'fov:1');
    await syncModpack({ ...manifest, files }, dir, { fetchFn });
    expect(await readFile(join(dir, 'options.txt'), 'utf8')).toBe('fov:1');
  });

  it('replaces a modified mod', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-'));
    await mkdir(join(dir, 'mods'), { recursive: true });
    await writeFile(join(dir, 'mods', 'cobblemon.jar'), 'tampered');
    await syncModpack(manifest, dir, {
      fetchFn: serve({ 'https://s/1': 'cobble', 'https://s/2': '{}' }),
    });
    expect(await readFile(join(dir, 'mods', 'cobblemon.jar'), 'utf8')).toBe('cobble');
  });
});

describe('syncModpack outside mods/', () => {
  const config = (version: number, content: string): Manifest => ({
    ...manifest,
    version,
    files: [
      {
        path: 'config/a.json',
        sha256: sha256(content),
        size: content.length,
        url: `https://s/${content}`,
      },
    ],
  });
  const fetchFn = serve({ 'https://s/v1': 'v1', 'https://s/v2': 'v2' });

  it("keeps a player's edits until the pack ships a new version of the file", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-'));
    const file = join(dir, 'config', 'a.json');
    await syncModpack(config(1, 'v1'), dir, { fetchFn });
    await writeFile(file, 'my settings');

    await syncModpack(config(2, 'v1'), dir, { fetchFn });
    expect(await readFile(file, 'utf8')).toBe('my settings');

    await syncModpack(config(3, 'v2'), dir, { fetchFn });
    expect(await readFile(file, 'utf8')).toBe('v2');
  });

  it('downloads the file again if the player deleted it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-'));
    const file = join(dir, 'config', 'a.json');
    await syncModpack(config(1, 'v1'), dir, { fetchFn });
    await rm(file);
    await syncModpack(config(1, 'v1'), dir, { fetchFn });
    expect(await readFile(file, 'utf8')).toBe('v1');
  });

  it('deletes files the pack dropped, but not the files players added', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'game-'));
    await syncModpack(config(1, 'v1'), dir, { fetchFn });
    await writeFile(join(dir, 'config', 'mine.json'), 'keep');
    const removed = await syncModpack({ ...manifest, version: 2, files: [] }, dir, { fetchFn });
    expect(removed).toEqual(['config/a.json']);
    expect(existsSync(join(dir, 'config', 'mine.json'))).toBe(true);
  });
});

describe('fetchManifest', () => {
  it('rejects paths that escape the game folder', async () => {
    const bad = { ...manifest, files: [{ ...manifest.files[0]!, path: 'mods/../../evil.exe' }] };
    const fetchFn = (async () => Response.json(bad)) as unknown as typeof fetch;
    await expect(fetchManifest('https://s', fetchFn)).rejects.toThrow(/invalid modpack file/);
  });
});
