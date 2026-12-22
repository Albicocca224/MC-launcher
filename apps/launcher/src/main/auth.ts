/**
 * Talks to our backend's login API and remembers the player's session on disk.
 * Login uses the same Yggdrasil API that Minecraft itself uses, so the token we get
 * is exactly what the game needs.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import type { LocalizedText } from '../i18n';
import { serverErrorText, UserError } from './errors';

/** Give up on a silent server instead of leaving the player on a loading screen. */
const REQUEST_TIMEOUT_MS = 20_000;

export interface StoredSession {
  accessToken: string;
  clientToken: string;
  /** Minecraft UUID without dashes. */
  uuid: string;
  username: string;
}

/** A login problem the UI can show to the player. */
export class AuthError extends UserError {
  constructor(
    text: LocalizedText,
    /** True when the server rejected the token/credentials (as opposed to a network error). */
    public readonly rejected: boolean,
  ) {
    super(text.key, text.params);
  }
}

interface LoginResponse {
  accessToken: string;
  clientToken: string;
  selectedProfile?: { id: string; name: string };
}

export class AuthClient {
  constructor(
    private readonly backendUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async post<T>(
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<T | undefined> {
    let res: Response;
    try {
      res = await this.fetchFn(`${this.backendUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new AuthError({ key: 'error.offline' }, false);
    }
    if (res.status === 204) return undefined;
    const data = (await res.json().catch(() => ({}))) as { errorMessage?: string };
    if (!res.ok) {
      const rejected = res.status >= 400 && res.status < 500 && res.status !== 429;
      throw new AuthError(serverErrorText(res.status, data.errorMessage), rejected);
    }
    return data as T;
  }

  private toSession(res: LoginResponse | undefined): StoredSession {
    if (!res?.selectedProfile) throw new AuthError({ key: 'error.invalidResponse' }, false);
    return {
      accessToken: res.accessToken,
      clientToken: res.clientToken,
      uuid: res.selectedProfile.id,
      username: res.selectedProfile.name,
    };
  }

  async login(username: string, password: string, clientToken: string = randomUUID()) {
    const res = await this.post<LoginResponse>('/api/yggdrasil/authserver/authenticate', {
      agent: { name: 'Minecraft', version: 1 },
      username,
      password,
      clientToken,
    });
    return this.toSession(res);
  }

  /**
   * Checks that the stored token still works, without replacing it. Used when the launcher
   * starts: a running game keeps using the token it was started with, so it must stay valid.
   */
  async validate(session: StoredSession) {
    await this.post('/api/yggdrasil/authserver/validate', {
      accessToken: session.accessToken,
      clientToken: session.clientToken,
    });
  }

  /** Swaps the stored token for a fresh one. Throws AuthError(rejected=true) if logged out. */
  async refresh(session: StoredSession) {
    const res = await this.post<LoginResponse>('/api/yggdrasil/authserver/refresh', {
      accessToken: session.accessToken,
      clientToken: session.clientToken,
    });
    return this.toSession(res);
  }

  async logout(session: StoredSession) {
    await this.post('/api/yggdrasil/authserver/invalidate', {
      accessToken: session.accessToken,
      clientToken: session.clientToken,
    }).catch(() => undefined); // logging out locally still works when offline
  }

  /**
   * Tells the backend "this player is starting the game with modpack version N".
   * The server's guard mod only lets players in who did this recently.
   */
  async recordLaunch(session: StoredSession, manifestVersion: number) {
    await this.post(
      '/api/launcher/launch',
      { manifestVersion },
      { Authorization: `Bearer ${session.accessToken}` },
    );
  }

  async register(username: string, password: string, inviteCode: string) {
    await this.post('/api/auth/register', { username, password, inviteCode });
  }
}

/** Encrypts data before writing it to disk (Electron's safeStorage in the real app). */
export interface Crypto {
  isAvailable(): boolean;
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

/**
 * Saves the session encrypted with the operating system's key store
 * (Windows DPAPI, macOS Keychain). If that is not available we do not save it at all.
 */
export class SessionStore {
  constructor(
    private readonly file: string,
    private readonly crypto: Crypto,
  ) {}

  async load(): Promise<StoredSession | null> {
    if (!existsSync(this.file) || !this.crypto.isAvailable()) return null;
    try {
      return JSON.parse(this.crypto.decrypt(await readFile(this.file))) as StoredSession;
    } catch {
      return null; // corrupt or from another user account: just log in again
    }
  }

  async save(session: StoredSession): Promise<void> {
    if (!this.crypto.isAvailable()) return;
    await writeFile(this.file, this.crypto.encrypt(JSON.stringify(session)));
  }

  async clear(): Promise<void> {
    await rm(this.file, { force: true });
  }
}
