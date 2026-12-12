/**
 * Secrets: Argon2id for PINs, passwords and recovery codes; SHA-256 for random
 * tokens (they are already unguessable); AES-256-GCM for authenticator secrets,
 * which must be readable again to check codes.
 */
import { hash, verify } from '@node-rs/argon2';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** OWASP 2024 minimum for Argon2id: 19 MiB, 2 passes, 1 lane. */
const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashSecret = (secret: string) => hash(secret, ARGON);
export const verifySecret = async (stored: string | null | undefined, secret: string) => {
  if (!stored) return false;
  try {
    return await verify(stored, secret);
  } catch {
    return false;
  }
};

/** Used when the username does not exist, so a wrong username takes as long as a wrong PIN. */
let dummy: Promise<string> | null = null;
export const burnTime = async (secret: string) => {
  dummy ??= hashSecret('not-a-real-secret');
  await verifySecret(await dummy, secret);
};

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Six digits, not a run like 111111 or 123456. */
export function tempPin(): string {
  for (;;) {
    const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
    if (!/^(\d)\1{5}$/.test(pin) && !['123456', '654321', '012345'].includes(pin)) return pin;
  }
}

const WORDS_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const pick = (alphabet: string, n: number) => Array.from({ length: n }, () => alphabet[randomInt(alphabet.length)]).join('');

/** 3 groups of 5 easy-to-read characters: 17 chars, meets the 12-character rule. */
export const tempPassword = () => `${pick(WORDS_ALPHABET, 5)}-${pick(WORDS_ALPHABET, 5)}-${pick(WORDS_ALPHABET, 5)}`;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const recoveryCode = () => `${pick(CODE_ALPHABET, 4)}-${pick(CODE_ALPHABET, 4)}`;

/** AES-256-GCM: iv.tag.ciphertext, base64url. */
export function encrypt(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function decrypt(key: Buffer, sealed: string): string {
  const [iv, tag, data] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
  if (!iv || !tag || !data) throw new Error('Bad sealed value');
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
