/**
 * Reads configuration from environment variables once at startup.
 * Fail fast: a missing or invalid value should crash on boot, not later.
 */
export interface Config {
  port: number;
  host: string;
  publicUrl: string;
  logLevel: string;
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
    publicUrl: env.PUBLIC_URL ?? `http://localhost:${port}`,
    logLevel: env.LOG_LEVEL ?? 'info',
  };
}
