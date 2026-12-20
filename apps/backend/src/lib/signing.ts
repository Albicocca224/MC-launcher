import { createPrivateKey, createPublicKey, createSign, type KeyObject } from 'node:crypto';

/**
 * Signs Minecraft profile properties (like "textures") so the game server can trust them.
 * authlib-injector reads our public key from the metadata endpoint and checks the signatures.
 */
export class Signer {
  private readonly privateKey: KeyObject;
  readonly publicKeyPem: string;

  constructor(privateKeyPem: string) {
    this.privateKey = createPrivateKey(privateKeyPem);
    this.publicKeyPem = createPublicKey(this.privateKey)
      .export({ type: 'spki', format: 'pem' })
      .toString();
  }

  /** Minecraft expects SHA1withRSA signatures, base64-encoded. */
  sign(data: string): string {
    return createSign('RSA-SHA1').update(data).sign(this.privateKey, 'base64');
  }
}
