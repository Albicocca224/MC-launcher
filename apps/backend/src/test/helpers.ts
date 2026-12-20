import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { createDb, type Db } from '../db.js';
import { hashPassword } from '../lib/password.js';
import { randomUUID } from 'node:crypto';

/**
 * Tests use a separate database so they never touch your dev data.
 * Start it with `pnpm dev:db` (it is created by infra/postgres-init.sql).
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://mc:change-me@localhost:5432/mc_launcher_test';

// A small key keeps tests fast. Production keys are 4096-bit.
export const TEST_PRIVATE_KEY = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
}).privateKey;

export interface TestContext {
  app: FastifyInstance;
  db: Db;
}

export async function createTestApp(): Promise<TestContext> {
  const db = createDb(TEST_DATABASE_URL);
  const app = await buildApp({
    db,
    config: {
      logLevel: 'silent',
      signingPrivateKey: TEST_PRIVATE_KEY,
      serverName: 'Test Server',
      publicUrl: 'http://localhost:3000',
      trustProxy: false,
      modpackDir: mkdtempSync(join(tmpdir(), 'modpack-')),
      guardApiKey: 'test-guard-key',
    },
  });
  return { app, db };
}

/** Empties every table so each test starts from a clean database. */
export async function resetDb(db: Db): Promise<void> {
  await db.$executeRawUnsafe(
    'TRUNCATE "AuditLog", "AuthToken", "LauncherLaunch", "ModpackFile", "ModpackState", "Invite", "ExternalIdentity", "User" CASCADE',
  );
}

export async function createUser(
  db: Db,
  username = 'Ash',
  password = 'pikachu123',
  extra: { role?: 'ADMIN' | 'PLAYER'; bannedAt?: Date } = {},
) {
  return db.user.create({
    data: {
      id: randomUUID(),
      username,
      usernameKey: username.toLowerCase(),
      passwordHash: await hashPassword(password),
      ...extra,
    },
  });
}
