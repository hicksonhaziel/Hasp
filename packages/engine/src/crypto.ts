import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface EncryptedPreimage {
  paymentHash: `0x${string}`;
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  keyVersion: string;
}

/** Generate a fresh 32-byte preimage and its SHA-256 payment_hash (0x-prefixed). */
export function generatePreimageAndHash(): {
  preimageHex: `0x${string}`;
  paymentHash: `0x${string}`;
} {
  const preimage = randomBytes(32);
  const hash = createHash('sha256').update(preimage).digest('hex');
  return {
    preimageHex: `0x${preimage.toString('hex')}`,
    paymentHash: `0x${hash}`,
  };
}

/**
 * Encrypt a 32-byte preimage using AES-256-GCM envelope encryption.
 * Returns the public paymentHash alongside ciphertext fields; never returns plaintext preimage.
 */
export function encryptPreimage(
  preimageHex: `0x${string}`,
  masterKeyHex: string,
  keyVersion = 'v1',
): EncryptedPreimage {
  const key = Buffer.from(masterKeyHex.replace(/^0x/, ''), 'hex');
  if (key.length !== 32) {
    throw new RangeError('Master encryption key must be 32 bytes (64 hex chars)');
  }
  const plaintext = Buffer.from(preimageHex.replace(/^0x/, ''), 'hex');
  if (plaintext.length !== 32) {
    throw new RangeError('Preimage must be 32 bytes (64 hex chars)');
  }
  const iv = randomBytes(12);
  const paymentHash = `0x${createHash('sha256').update(plaintext).digest('hex')}` as const;

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(paymentHash, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    paymentHash,
    ciphertextB64: ciphertext.toString('base64'),
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    keyVersion,
  };
}

/** Decrypt a stored preimage and verify its SHA-256 matches paymentHash. */
export function decryptPreimage(
  encrypted: EncryptedPreimage,
  masterKeyHex: string,
): `0x${string}` {
  const key = Buffer.from(masterKeyHex.replace(/^0x/, ''), 'hex');
  if (key.length !== 32) {
    throw new RangeError('Master encryption key must be 32 bytes (64 hex chars)');
  }
  const iv = Buffer.from(encrypted.ivB64, 'base64');
  const authTag = Buffer.from(encrypted.authTagB64, 'base64');
  const ciphertext = Buffer.from(encrypted.ciphertextB64, 'base64');

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(encrypted.paymentHash, 'utf8'));
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const recomputedHash = `0x${createHash('sha256').update(plaintext).digest('hex')}`;
  if (recomputedHash !== encrypted.paymentHash) {
    throw new Error('Decrypted preimage does not match paymentHash');
  }
  return `0x${plaintext.toString('hex')}`;
}
