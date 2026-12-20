/**
 * Prints a new RSA key for signing Minecraft profiles, base64-encoded on one line.
 * Put the output in SIGNING_PRIVATE_KEY (in .env or GitHub Secrets). Run it ONCE:
 * changing the key later means the Minecraft server must restart to fetch the new one.
 *
 *   pnpm --filter @mc/backend generate-key
 */
import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 4096,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
console.log(Buffer.from(privateKey).toString('base64'));
