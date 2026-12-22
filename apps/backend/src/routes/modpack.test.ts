import { createHash } from 'node:crypto';
import { mkdtemp, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { issueToken } from '../services/tokens.js';
import { ModpackStore } from '../services/modpack.js';
import { createTestApp, createUser, resetDb, type TestContext } from '../test/helpers.js';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

describe('modpack', () => {
  let ctx: TestContext;
  let cookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
    const admin = await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    // Create the session directly: logging in for every test would hit the login rate limit.
    const { accessToken } = await issueToken(ctx.db, admin.id, 'admin-panel');
    cookie = `admin_session=${accessToken}`;
  });
  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.$disconnect();
  });

  const upload = (path: string, content: string) =>
    ctx.app.inject({
      method: 'PUT',
      url: `/api/admin/modpack/files?path=${encodeURIComponent(path)}`,
      headers: { cookie, 'content-type': 'application/octet-stream' },
      payload: Buffer.from(content),
    });
  const manifest = async () =>
    (await ctx.app.inject({ method: 'GET', url: '/api/modpack/manifest' })).json();

  it('starts empty with default versions', async () => {
    expect(await manifest()).toEqual({
      version: 0,
      minecraftVersion: '1.21.1',
      fabricLoaderVersion: '0.19.5',
      files: [],
    });
  });

  it('uploads files, lists them in the manifest and serves them', async () => {
    const res = await upload('mods/cobblemon.jar', 'jar-bytes');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      path: 'mods/cobblemon.jar',
      sha256: sha256('jar-bytes'),
      size: 9,
    });

    const m = await manifest();
    expect(m.version).toBe(1);
    expect(m.files).toEqual([
      {
        path: 'mods/cobblemon.jar',
        sha256: sha256('jar-bytes'),
        size: 9,
        url: `http://localhost:3000/api/modpack/files/${sha256('jar-bytes')}`,
      },
    ]);

    const file = await ctx.app.inject({
      method: 'GET',
      url: `/api/modpack/files/${sha256('jar-bytes')}`,
    });
    expect(file.statusCode).toBe(200);
    expect(file.body).toBe('jar-bytes');
    expect(file.headers['cache-control']).toContain('immutable');
  });

  it('replacing a file changes its hash and bumps the version; same content does not', async () => {
    await upload('mods/a.jar', 'v1');
    await upload('mods/a.jar', 'v1');
    expect((await manifest()).version).toBe(1);
    await upload('mods/a.jar', 'v2');
    const m = await manifest();
    expect(m.version).toBe(2);
    expect(m.files[0].sha256).toBe(sha256('v2'));
  });

  it('deletes files', async () => {
    await upload('mods/a.jar', 'v1');
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/admin/modpack/files?path=mods/a.jar',
      headers: { cookie },
    });
    expect(del.statusCode).toBe(204);
    const m = await manifest();
    expect(m.files).toEqual([]);
    expect(m.version).toBe(2);
  });

  it('rejects unsafe paths and empty files', async () => {
    expect((await upload('../evil.jar', 'x')).statusCode).toBe(400);
    expect((await upload('saves/x.dat', 'x')).statusCode).toBe(400);
    expect((await upload('mods/empty.jar', '')).statusCode).toBe(400);
  });

  const putBlob = async (content: string) =>
    (
      await ctx.app.inject({
        method: 'PUT',
        url: '/api/admin/modpack/blobs',
        headers: { cookie, 'content-type': 'application/octet-stream' },
        payload: Buffer.from(content),
      })
    ).json();
  const publish = (files: Record<string, string>, replace = false) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/admin/modpack/publish',
      headers: { cookie },
      payload: {
        files: Object.entries(files).map(([path, content]) => ({ path, sha256: sha256(content) })),
        replace,
      },
    });

  it('publishes many files as one version', async () => {
    await upload('mods/old.jar', 'old');
    for (const content of ['a', 'b', '']) await putBlob(content);
    // Uploading alone does not change what players get.
    expect((await manifest()).version).toBe(1);

    const files = { 'mods/a.jar': 'a', 'config/x/b.json': 'b', 'config/empty.txt': '' };
    expect((await publish(files)).json()).toEqual({ version: 2, changed: 3, removed: 0 });
    expect((await manifest()).files).toHaveLength(4);

    // replace = remove what is not listed; publishing the same again changes nothing.
    expect((await publish(files, true)).json()).toEqual({ version: 3, changed: 0, removed: 1 });
    expect((await publish(files, true)).json()).toEqual({ version: 3, changed: 0, removed: 0 });
    const paths = (await manifest()).files.map((f: { path: string }) => f.path).sort();
    expect(paths).toEqual(['config/empty.txt', 'config/x/b.json', 'mods/a.jar']);
  });

  it('publishes nothing if any file is wrong', async () => {
    await putBlob('a');
    for (const bad of [
      { 'mods/a.jar': 'a', 'mods/missing.jar': 'never uploaded' },
      { 'mods/a.jar': 'a', '../evil.jar': 'a' },
      { 'mods/a.jar': 'a', 'mods/A.jar': 'a' },
    ]) {
      expect((await publish(bad as Record<string, string>)).statusCode).toBe(400);
    }
    expect(await manifest()).toMatchObject({ version: 0, files: [] });
  });

  it('deletes stored files a day after they left the pack', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'store-'));
    const store = new ModpackStore(ctx.db, dir);
    const put = (content: string) => store.putFile('mods/a.jar', Readable.from([content]));
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const v1 = join(dir, 'blobs', sha256('v1'));

    await put('v1');
    await utimes(v1, old, old);
    await put('v2');
    expect(store.blobPath(sha256('v1'))).not.toBeNull(); // someone may still be downloading it
    await utimes(v1, old, old);
    await put('v3');
    expect(store.blobPath(sha256('v1'))).toBeNull();
    expect(store.blobPath(sha256('v3'))).not.toBeNull();
  });

  it('updates game versions', async () => {
    const res = await ctx.app.inject({
      method: 'PUT',
      url: '/api/admin/modpack/versions',
      headers: { cookie },
      payload: { minecraftVersion: '1.21.1', fabricLoaderVersion: '0.20.1' },
    });
    expect(res.statusCode).toBe(200);
    expect((await manifest()).fabricLoaderVersion).toBe('0.20.1');
  });

  it('requires an admin to change the pack', async () => {
    const res = await ctx.app.inject({
      method: 'PUT',
      url: '/api/admin/modpack/files?path=mods/a.jar',
      headers: { 'content-type': 'application/octet-stream' },
      payload: Buffer.from('x'),
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 404 for unknown or malformed file hashes', async () => {
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/modpack/files/abc' })).statusCode,
    ).toBe(404);
    expect(
      (await ctx.app.inject({ method: 'GET', url: `/api/modpack/files/${sha256('nope')}` }))
        .statusCode,
    ).toBe(404);
  });
});
