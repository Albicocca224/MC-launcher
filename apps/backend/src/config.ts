/**
 * Reads configuration from environment variables once at startup.
 * Fail fast: a missing or invalid value should crash on boot, not later.
 */
export interface Config {
  port: number;
  host: string;
  publicUrl: string;
  logLevel: string;
  databaseUrl: string;
  /** PEM-encoded RSA private key used to sign Minecraft profile data. */
  signingPrivateKey: string;
  /** Shown by authlib-injector and in the admin panel. */
  serverName: string;
  /** Set to true when running behind Caddy so we see the player's real IP. */
  trustProxy: boolean;
  /** Folder with the built admin panel, served at /admin. Empty to disable. */
  adminDir: string;
  /** Folder where uploaded modpack files are stored (a Docker volume in production). */
  modpackDir: string;
  /** Secret shared with the guard mod on the Minecraft server. Empty disables the guard API. */
  guardApiKey: string;
  /** How long after pressing Play a player may (re)join the server. */
  launchValidHours: number;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

/**
 * The signing key can be given as a raw PEM (with real newlines or "\n") or base64 of the PEM.
 * Base64 is easiest for .env files and GitHub Secrets because it is one line.
 */
export function decodePem(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('-----BEGIN')) return trimmed.replace(/\\n/g, '\n');
  return Buffer.from(trimmed, 'base64').toString('utf8');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`PORT must be a positive integer, got "${env.PORT}"`);
  }
  return {
    port,
    // 0.0.0.0 so the server is reachable from outside its Docker container.
    host: env.HOST ?? '0.0.0.0',
    publicUrl: (env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    logLevel: env.LOG_LEVEL ?? 'info',
    databaseUrl: required(env, 'DATABASE_URL'),
    signingPrivateKey: decodePem(required(env, 'SIGNING_PRIVATE_KEY')),
    serverName: env.SERVER_NAME ?? 'Cobblemon Server',
    trustProxy: env.TRUST_PROXY === 'true',
    adminDir: env.ADMIN_DIR ?? '',
    modpackDir: env.MODPACK_DIR ?? './data/modpack',
    guardApiKey: env.GUARD_API_KEY ?? '',
    launchValidHours: Number(env.LAUNCH_VALID_HOURS ?? 12),
  };
}
