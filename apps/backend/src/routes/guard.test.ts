import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toUnsigned } from '../lib/uuid.js';
import { createTestApp, createUser, resetDb, type TestContext } from '../test/helpers.js';

describe('launcher guard', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.$disconnect();
  });

  async function loginToken() {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/yggdrasil/authserver/authenticate',
      payload: { username: 'Ash', password: 'pikachu123' },
    });
    return res.json().accessToken as string;
  }

  const launch = (token: string, manifestVersion: unknown) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/launcher/launch',
      headers: { authorization: `Bearer ${token}` },
      payload: { manifestVersion },
    });

  const check = (uuid: string, key = 'test-guard-key') =>
    ctx.app.inject({
      method: 'GET',
      url: `/api/guard/check?uuid=${uuid}`,
      headers: { 'x-guard-key': key },
    });

  it('allows a player who launched with the current modpack', async () => {
    const user = await createUser(ctx.db);
    expect((await launch(await loginToken(), 0)).statusCode).toBe(204);
    const res = await check(toUnsigned(user.id));
    expect(res.json()).toEqual({ allowed: true });
  });

  it('kicks players who did not use the launcher', async () => {
    const user = await createUser(ctx.db);
    const res = await check(toUnsigned(user.id));
    expect(res.json()).toMatchObject({
      allowed: false,
      message: expect.stringMatching(/launcher/),
    });
  });

  it('kicks players with an outdated modpack', async () => {
    const user = await createUser(ctx.db);
    await launch(await loginToken(), 0);
    await ctx.db.modpackState.upsert({
      where: { id: 1 },
      update: { version: 5 },
      create: { id: 1, version: 5 },
    });
    const res = await check(toUnsigned(user.id));
    expect(res.json()).toMatchObject({
      allowed: false,
      message: expect.stringMatching(/out of date/),
    });
  });

  it('kicks players whose launch is too old', async () => {
    const user = await createUser(ctx.db);
    await launch(await loginToken(), 0);
    await ctx.db.launcherLaunch.update({
      where: { userId: user.id },
      data: { createdAt: new Date(Date.now() - 13 * 60 * 60 * 1000) },
    });
    expect((await check(toUnsigned(user.id))).json().allowed).toBe(false);
  });

  it('kicks banned and unknown players', async () => {
    const user = await createUser(ctx.db);
    await launch(await loginToken(), 0);
    await ctx.db.user.update({
      where: { id: user.id },
      data: { bannedAt: new Date(), banReason: 'griefing' },
    });
    expect((await check(toUnsigned(user.id))).json()).toEqual({
      allowed: false,
      message: 'You are banned: griefing',
    });
    expect((await check('00000000000000000000000000000000')).json().allowed).toBe(false);
  });

  it('requires the guard key', async () => {
    const user = await createUser(ctx.db);
    expect((await check(toUnsigned(user.id), 'wrong')).statusCode).toBe(401);
  });

  it('requires a valid token to record a launch', async () => {
    expect((await launch('nope', 1)).statusCode).toBe(403);
    await createUser(ctx.db);
    expect((await launch(await loginToken(), 'x')).statusCode).toBe(400);
  });
});
