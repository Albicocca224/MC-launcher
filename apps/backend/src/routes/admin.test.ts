import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toUnsigned } from '../lib/uuid.js';
import { createTestApp, createUser, resetDb, type TestContext } from '../test/helpers.js';

describe('admin API', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.$disconnect();
  });

  /** Logs in and returns the Cookie header to send with later requests. */
  async function loginAs(username: string, password = 'pikachu123'): Promise<string> {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/admin/session',
      payload: { username, password },
    });
    expect(res.statusCode).toBe(200);
    const cookie = res.cookies.find((c) => c.name === 'admin_session');
    expect(cookie?.httpOnly).toBe(true);
    return `admin_session=${cookie!.value}`;
  }

  const call = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    cookie?: string,
    payload?: object,
  ) =>
    ctx.app.inject({
      method,
      url: `/api/admin${url}`,
      headers: cookie ? { cookie } : {},
      payload,
    });

  it('requires a logged-in admin', async () => {
    expect((await call('GET', '/users')).statusCode).toBe(401);

    await createUser(ctx.db, 'Player');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/admin/session',
      payload: { username: 'Player', password: 'pikachu123' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('logs out', async () => {
    await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    const cookie = await loginAs('Boss');
    expect((await call('GET', '/me', cookie)).json().username).toBe('Boss');
    expect((await call('DELETE', '/session', cookie)).statusCode).toBe(204);
    expect((await call('GET', '/me', cookie)).statusCode).toBe(401);
  });

  it('bans, unbans, resets passwords and deletes users, with an audit trail', async () => {
    await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    const player = await createUser(ctx.db, 'Gary');
    const id = toUnsigned(player.id);
    const cookie = await loginAs('Boss');

    const users = (await call('GET', '/users', cookie)).json();
    expect(users.map((u: { username: string }) => u.username).sort()).toEqual(['Boss', 'Gary']);

    const banned = await call('POST', `/users/${id}/ban`, cookie, { reason: 'griefing' });
    expect(banned.json()).toMatchObject({ banReason: 'griefing' });
    expect(banned.json().bannedAt).toBeTruthy();

    const unbanned = await call('POST', `/users/${id}/unban`, cookie);
    expect(unbanned.json().bannedAt).toBeNull();

    const reset = await call('POST', `/users/${id}/reset-password`, cookie);
    const { password } = reset.json();
    expect(password).toHaveLength(12);
    // The new password works for logging in to the game.
    const login = await ctx.app.inject({
      method: 'POST',
      url: '/api/yggdrasil/authserver/authenticate',
      payload: { username: 'Gary', password },
    });
    expect(login.statusCode).toBe(200);

    expect((await call('DELETE', `/users/${id}`, cookie)).statusCode).toBe(204);
    expect(await ctx.db.user.count()).toBe(1);

    const log = (await call('GET', '/audit-log', cookie)).json();
    expect(log.map((e: { action: string }) => e.action)).toEqual([
      'user.delete',
      'user.reset_password',
      'user.unban',
      'user.ban',
      'admin.login',
    ]);
    expect(log[0].actor).toBe('Boss');
  });

  it('will not let an admin ban or delete themselves', async () => {
    const boss = await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    const cookie = await loginAs('Boss');
    const id = toUnsigned(boss.id);
    expect((await call('POST', `/users/${id}/ban`, cookie)).statusCode).toBe(400);
    expect((await call('DELETE', `/users/${id}`, cookie)).statusCode).toBe(400);
  });

  it('returns 404 for unknown users', async () => {
    await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    const cookie = await loginAs('Boss');
    expect((await call('POST', '/users/not-a-uuid/ban', cookie)).statusCode).toBe(404);
  });

  it('creates, lists and revokes invites', async () => {
    await createUser(ctx.db, 'Boss', 'pikachu123', { role: 'ADMIN' });
    const cookie = await loginAs('Boss');

    const created = await call('POST', '/invites', cookie, { expiresInDays: 7, note: 'for Misty' });
    expect(created.statusCode).toBe(201);
    const { id, code, expiresAt } = created.json();
    expect(code).toMatch(/^[A-Z2-9-]{14}$/);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());

    let list = (await call('GET', '/invites', cookie)).json();
    expect(list[0]).toMatchObject({ code, note: 'for Misty', usable: true });

    expect((await call('POST', `/invites/${id}/revoke`, cookie)).statusCode).toBe(204);
    list = (await call('GET', '/invites', cookie)).json();
    expect(list[0].usable).toBe(false);
    // Revoking twice fails.
    expect((await call('POST', `/invites/${id}/revoke`, cookie)).statusCode).toBe(400);

    expect((await call('POST', '/invites', cookie, { expiresInDays: -1 })).statusCode).toBe(400);
  });
});
