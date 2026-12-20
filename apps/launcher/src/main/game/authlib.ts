import { join } from 'node:path';
import { downloadAll } from './download';

/**
 * authlib-injector makes Minecraft use our own auth server instead of Mojang's.
 * We pin one version and its SHA-256 so a tampered download is rejected.
 * To update: pick a release on GitHub, download it, and put its sha256 here.
 */
export const AUTHLIB_INJECTOR = {
  version: '1.2.8',
  url: 'https://github.com/yushijinhun/authlib-injector/releases/download/v1.2.8/authlib-injector-1.2.8.jar',
  sha256: '9c7f4343e6c82034958ffb48c14a2cb0c85928be7283103ce17da00c6d5a7b10',
};

export async function ensureAuthlibInjector(dataDir: string, fetchFn?: typeof fetch) {
  const dest = join(
    dataDir,
    'authlib-injector',
    `authlib-injector-${AUTHLIB_INJECTOR.version}.jar`,
  );
  await downloadAll([{ url: AUTHLIB_INJECTOR.url, dest, sha256: AUTHLIB_INJECTOR.sha256 }], {
    fetchFn,
  });
  return dest;
}
