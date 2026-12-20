import { describe, expect, it } from 'vitest';
import { decodePem, loadConfig } from './config.js';

const PEM = '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----';
const base = { DATABASE_URL: 'postgresql://x', SIGNING_PRIVATE_KEY: PEM };

describe('loadConfig', () => {
  it('uses defaults', () => {
    expect(loadConfig(base)).toMatchObject({
      port: 3000,
      host: '0.0.0.0',
      publicUrl: 'http://localhost:3000',
      logLevel: 'info',
      trustProxy: false,
    });
  });

  it('rejects a bad port', () => {
    expect(() => loadConfig({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires DATABASE_URL and SIGNING_PRIVATE_KEY', () => {
    expect(() => loadConfig({ SIGNING_PRIVATE_KEY: PEM })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: 'x' })).toThrow(/SIGNING_PRIVATE_KEY/);
  });
});

describe('decodePem', () => {
  it('accepts raw PEM, escaped newlines and base64', () => {
    expect(decodePem(PEM)).toBe(PEM);
    expect(decodePem(PEM.replace(/\n/g, '\\n'))).toBe(PEM);
    expect(decodePem(Buffer.from(PEM).toString('base64'))).toBe(PEM);
  });
});
