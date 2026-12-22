import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AuthClient, AuthError, SessionStore, type Crypto } from './auth';

function fakeFetch(handler: (url: string, body: unknown) => Response) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ url, body });
    return handler(url, body);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const loginResponse = {
  accessToken: 'tok',
  clientToken: 'cli',
  selectedProfile: { id: 'uuid1', name: 'Ash' },
};

describe('AuthClient', () => {
  it('logs in through the Yggdrasil API', async () => {
    const { fn, calls } = fakeFetch(() => Response.json(loginResponse));
    const session = await new AuthClient('https://mc.test', fn).login('Ash', 'pw', 'cli');
    expect(session).toEqual({
      accessToken: 'tok',
      clientToken: 'cli',
      uuid: 'uuid1',
      username: 'Ash',
    });
    expect(calls[0]!.url).toBe('https://mc.test/api/yggdrasil/authserver/authenticate');
    expect(calls[0]!.body).toMatchObject({ username: 'Ash', password: 'pw', clientToken: 'cli' });
  });

  it('shows the server error message and marks rejections', async () => {
    const { fn } = fakeFetch(() =>
      Response.json({ errorMessage: 'Invalid credentials.' }, { status: 403 }),
    );
    const err = await new AuthClient('https://mc.test', fn).login('Ash', 'bad').catch((e) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect(err.text.key).toBe('error.invalidCredentials');
    expect(err.rejected).toBe(true);
  });

  it('records a launch with the access token', async () => {
    const { fn, calls } = fakeFetch(() => new Response(null, { status: 204 }));
    const session = { accessToken: 'tok', clientToken: 'c', uuid: 'u', username: 'Ash' };
    await new AuthClient('https://mc.test', fn).recordLaunch(session, 7);
    expect(calls[0]).toEqual({
      url: 'https://mc.test/api/launcher/launch',
      body: { manifestVersion: 7 },
    });
  });

  it('reports network problems as not rejected', async () => {
    const fn = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const err = await new AuthClient('https://mc.test', fn).login('Ash', 'pw').catch((e) => e);
    expect(err.rejected).toBe(false);
  });
});

describe('SessionStore', () => {
  // Reversible "encryption" for the test.
  const crypto: Crypto = {
    isAvailable: () => true,
    encrypt: (t) => Buffer.from(t).reverse(),
    decrypt: (b) => Buffer.from(b).reverse().toString(),
  };

  it('saves, loads and clears the session', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 's-')), 'session.dat');
    const store = new SessionStore(file, crypto);
    expect(await store.load()).toBeNull();
    const session = { accessToken: 'a', clientToken: 'c', uuid: 'u', username: 'Ash' };
    await store.save(session);
    expect(await store.load()).toEqual(session);
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('does not save anything when encryption is unavailable', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 's-')), 'session.dat');
    const store = new SessionStore(file, { ...crypto, isAvailable: () => false });
    await store.save({ accessToken: 'a', clientToken: 'c', uuid: 'u', username: 'Ash' });
    expect(await store.load()).toBeNull();
  });
});
