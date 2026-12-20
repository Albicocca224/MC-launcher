import { createVerify } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toUnsigned } from '../lib/uuid.js';
import { createTestApp, createUser, resetDb, type TestContext } from '../test/helpers.js';

const Y = '/api/yggdrasil';

describe('Yggdrasil API', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.$disconnect();
  });

  const post = (url: string, payload: object, remoteAddress?: string) =>
    ctx.app.inject({ method: 'POST', url: Y + url, payload, remoteAddress });
  const get = (url: string) => ctx.app.inject({ method: 'GET', url: Y + url });

  async function login(username = 'Ash', password = 'pikachu123') {
    const res = await post('/authserver/authenticate', {
      username,
      password,
      clientToken: 'client-1',
      requestUser: true,
      agent: { name: 'Minecraft', version: 1 },
    });
    return res;
  }

  it('serves metadata with the signing public key', async () => {
    const res = await get('/');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.serverName).toBe('Test Server');
    expect(body.meta['feature.non_email_login']).toBe(true);
    expect(body.signaturePublickey).toContain('BEGIN PUBLIC KEY');
  });

  describe('authenticate', () => {
    it('logs in with username (any case) and password', async () => {
      const user = await createUser(ctx.db);
      const res = await login('ash');
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.accessToken).toMatch(/^[0-9a-f]{64}$/);
      expect(body.clientToken).toBe('client-1');
      expect(body.selectedProfile).toEqual({ id: toUnsigned(user.id), name: 'Ash' });
      expect(body.availableProfiles).toHaveLength(1);
      expect(body.user.id).toBe(toUnsigned(user.id));
    });

    it('rejects a wrong password with the standard error', async () => {
      await createUser(ctx.db);
      const res = await login('Ash', 'wrong-password');
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({
        error: 'ForbiddenOperationException',
        errorMessage: 'Invalid credentials. Invalid username or password.',
      });
    });

    it('rejects banned users', async () => {
      await createUser(ctx.db, 'Ash', 'pikachu123', { bannedAt: new Date() });
      const res = await login();
      expect(res.statusCode).toBe(403);
      expect(res.json().errorMessage).toMatch(/banned/);
    });

    it('rate-limits repeated attempts', async () => {
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) {
        const res = await post(
          '/authserver/authenticate',
          { username: 'x', password: 'y' },
          '10.9.9.9',
        );
        codes.push(res.statusCode);
      }
      expect(codes).toContain(429);
    });
  });

  describe('token lifecycle', () => {
    it('validates, refreshes and invalidates tokens', async () => {
      await createUser(ctx.db);
      const { accessToken, clientToken } = (await login()).json();

      expect((await post('/authserver/validate', { accessToken })).statusCode).toBe(204);
      expect(
        (await post('/authserver/validate', { accessToken, clientToken: 'other' })).statusCode,
      ).toBe(403);

      const refreshed = await post('/authserver/refresh', { accessToken, clientToken });
      expect(refreshed.statusCode).toBe(200);
      const newToken = refreshed.json().accessToken;
      expect(newToken).not.toBe(accessToken);
      // The old token stops working after a refresh.
      expect((await post('/authserver/validate', { accessToken })).statusCode).toBe(403);

      expect((await post('/authserver/invalidate', { accessToken: newToken })).statusCode).toBe(
        204,
      );
      expect((await post('/authserver/validate', { accessToken: newToken })).statusCode).toBe(403);
    });

    it('signout revokes every session of the user', async () => {
      await createUser(ctx.db);
      const a = (await login()).json().accessToken;
      const b = (await login()).json().accessToken;
      const res = await post('/authserver/signout', { username: 'Ash', password: 'pikachu123' });
      expect(res.statusCode).toBe(204);
      expect((await post('/authserver/validate', { accessToken: a })).statusCode).toBe(403);
      expect((await post('/authserver/validate', { accessToken: b })).statusCode).toBe(403);
    });

    it('tokens of banned users stop working', async () => {
      const user = await createUser(ctx.db);
      const { accessToken } = (await login()).json();
      await ctx.db.user.update({ where: { id: user.id }, data: { bannedAt: new Date() } });
      expect((await post('/authserver/validate', { accessToken })).statusCode).toBe(403);
    });
  });

  describe('joining a server', () => {
    it('join + hasJoined returns a signed profile', async () => {
      const user = await createUser(ctx.db);
      const { accessToken, selectedProfile } = (await login()).json();

      const join = await post('/sessionserver/session/minecraft/join', {
        accessToken,
        selectedProfile: selectedProfile.id,
        serverId: 'abc123',
      });
      expect(join.statusCode).toBe(204);

      const res = await get(
        '/sessionserver/session/minecraft/hasJoined?username=Ash&serverId=abc123',
      );
      expect(res.statusCode).toBe(200);
      const profile = res.json();
      expect(profile.id).toBe(toUnsigned(user.id));
      expect(profile.name).toBe('Ash');

      // The signature must verify with the public key from the metadata endpoint.
      const publicKey = (await get('/')).json().signaturePublickey;
      const prop = profile.properties[0];
      const valid = createVerify('RSA-SHA1')
        .update(prop.value)
        .verify(publicKey, prop.signature, 'base64');
      expect(valid).toBe(true);
    });

    it('hasJoined returns 204 for an unknown serverId, wrong name or wrong ip', async () => {
      await createUser(ctx.db);
      const { accessToken, selectedProfile } = (await login()).json();
      const joinAs = (serverId: string) =>
        post(
          '/sessionserver/session/minecraft/join',
          { accessToken, selectedProfile: selectedProfile.id, serverId },
          '1.2.3.4',
        );

      expect(
        (await get('/sessionserver/session/minecraft/hasJoined?username=Ash&serverId=nope'))
          .statusCode,
      ).toBe(204);

      await joinAs('s1');
      expect(
        (await get('/sessionserver/session/minecraft/hasJoined?username=Gary&serverId=s1'))
          .statusCode,
      ).toBe(204);

      await joinAs('s2');
      expect(
        (
          await get(
            '/sessionserver/session/minecraft/hasJoined?username=Ash&serverId=s2&ip=5.6.7.8',
          )
        ).statusCode,
      ).toBe(204);

      await joinAs('s3');
      expect(
        (
          await get(
            '/sessionserver/session/minecraft/hasJoined?username=Ash&serverId=s3&ip=1.2.3.4',
          )
        ).statusCode,
      ).toBe(200);
    });

    it('join rejects a profile that does not belong to the token', async () => {
      await createUser(ctx.db);
      const { accessToken } = (await login()).json();
      const res = await post('/sessionserver/session/minecraft/join', {
        accessToken,
        selectedProfile: '00000000000000000000000000000000',
        serverId: 'abc',
      });
      expect(res.statusCode).toBe(403);
    });
  });

  describe('profile lookup', () => {
    it('finds profiles by uuid, signed only on request', async () => {
      const user = await createUser(ctx.db);
      const id = toUnsigned(user.id);

      const unsigned = await get(`/sessionserver/session/minecraft/profile/${id}`);
      expect(unsigned.statusCode).toBe(200);
      expect(unsigned.json().properties[0].signature).toBeUndefined();

      const signed = await get(`/sessionserver/session/minecraft/profile/${id}?unsigned=false`);
      expect(signed.json().properties[0].signature).toBeTruthy();

      const missing = await get(
        '/sessionserver/session/minecraft/profile/00000000000000000000000000000000',
      );
      expect(missing.statusCode).toBe(204);
    });

    it('looks up several names at once', async () => {
      await createUser(ctx.db, 'Ash');
      await createUser(ctx.db, 'Misty');
      const res = await post('/api/profiles/minecraft', [
        'ash',
        'MISTY',
        'Nobody',
      ] as unknown as object);
      expect(res.statusCode).toBe(200);
      expect(
        res
          .json()
          .map((p: { name: string }) => p.name)
          .sort(),
      ).toEqual(['Ash', 'Misty']);
    });
  });
});
