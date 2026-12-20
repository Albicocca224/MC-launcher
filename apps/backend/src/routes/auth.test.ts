import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createInvite } from '../services/invites.js';
import { createTestApp, createUser, resetDb, type TestContext } from '../test/helpers.js';

describe('POST /api/auth/register', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.$disconnect();
  });

  // Each request comes from a different fake IP so the rate limit does not get in the way.
  let ip = 0;
  const register = (body: object) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: body,
      remoteAddress: `10.0.0.${++ip}`,
    });

  it('creates an account and uses up the invite', async () => {
    const invite = await createInvite(ctx.db);
    const res = await register({
      username: 'Misty',
      password: 'starmie123',
      inviteCode: invite.code,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ username: 'Misty' });
    expect(res.json().id).toMatch(/^[0-9a-f]{32}$/);

    const used = await ctx.db.invite.findUniqueOrThrow({ where: { id: invite.id } });
    expect(used.usedAt).not.toBeNull();

    // The same invite cannot be used again.
    const again = await register({
      username: 'Brock',
      password: 'onix12345',
      inviteCode: invite.code,
    });
    expect(again.statusCode).toBe(400);
  });

  it('accepts lowercase invite codes', async () => {
    const invite = await createInvite(ctx.db);
    const res = await register({
      username: 'Misty',
      password: 'starmie123',
      inviteCode: invite.code.toLowerCase(),
    });
    expect(res.statusCode).toBe(201);
  });

  it('rejects unknown, expired and revoked invites', async () => {
    const expired = await createInvite(ctx.db, { expiresAt: new Date(Date.now() - 1000) });
    const revoked = await createInvite(ctx.db);
    await ctx.db.invite.update({ where: { id: revoked.id }, data: { revokedAt: new Date() } });

    for (const inviteCode of ['NOPE-NOPE-NOPE', expired.code, revoked.code]) {
      const res = await register({ username: 'Misty', password: 'starmie123', inviteCode });
      expect(res.statusCode).toBe(400);
    }
    expect(await ctx.db.user.count()).toBe(0);
  });

  it('rejects taken usernames regardless of case', async () => {
    await createUser(ctx.db, 'Misty');
    const invite = await createInvite(ctx.db);
    const res = await register({
      username: 'misty',
      password: 'starmie123',
      inviteCode: invite.code,
    });
    expect(res.statusCode).toBe(409);
    // The invite is still unused because the transaction rolled back.
    const fresh = await ctx.db.invite.findUniqueOrThrow({ where: { id: invite.id } });
    expect(fresh.usedAt).toBeNull();
  });

  it('rate-limits registration attempts from one IP', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {},
        remoteAddress: '10.1.1.1',
      });
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 5).every((c) => c === 400)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });

  it('validates username and password', async () => {
    const invite = await createInvite(ctx.db);
    const badName = await register({
      username: 'a b',
      password: 'starmie123',
      inviteCode: invite.code,
    });
    expect(badName.statusCode).toBe(400);
    const shortPw = await register({
      username: 'Misty',
      password: 'short',
      inviteCode: invite.code,
    });
    expect(shortPw.statusCode).toBe(400);
    expect(shortPw.json()).toMatchObject({ error: 'IllegalArgumentException' });
  });
});
