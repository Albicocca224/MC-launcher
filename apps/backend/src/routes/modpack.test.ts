import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
    await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/admin/session',
      payload: { username: 'Boss', password: 'pikachu123' },
    });
    cookie = `admin_session=${res.cookies[0]!.value}`;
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
    // The old content is cleaned up.
    const old = await ctx.app.inject({ method: 'GET', url: `/api/modpack/files/${sha256('v1')}` });
    expect(old.statusCode).toBe(404);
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
