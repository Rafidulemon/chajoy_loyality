import 'server-only';
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual, type BinaryLike, type ScryptOptions } from 'node:crypto';
import { CODE_ALPHABET } from '@/lib/domain/codes';
import { passwordProblem } from '@/lib/domain/password';
import { env } from './env';

const scryptAsync = (password: BinaryLike, salt: BinaryLike, keylen: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key))));

export const sha256 = (data: string) => createHash('sha256').update(data).digest('hex');

/**
 * Keyed hash with a label, so a value hashed for one purpose can never be replayed for another
 * (an OTP hash is not a valid QR signature). The key is AUTH_SECRET.
 */
export function hmac(label: string, data: string): string {
  return createHmac('sha256', env().AUTH_SECRET).update(`${label}\0${data}`).digest('hex');
}

/** Compares two strings without leaking where they differ or how long they are. */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** A random bearer token, 256 bits, URL safe. Only its SHA-256 is stored (see auth/session.ts). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** A random numeric code such as an OTP, zero padded. */
export const randomDigits = (n: number) => String(randomInt(0, 10 ** n)).padStart(n, '0');

/** A random first password, easy to read out ("7KQ4MXH2TR", about 50 bits). For the setup script; screens let people type one. */
export function generatePassword(): string {
  for (;;) {
    const password = Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    if (!passwordProblem(password)) return password;
  }
}

/** "CJ-4F7K-92QH" from the unambiguous alphabet: 32^8 (about 10^12) possibilities, so a guess practically never hits. */
export function generateVoucherCode(): string {
  const pick = (n: number) => Array.from({ length: n }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  return `CJ-${pick(4)}-${pick(4)}`;
}

// ---------------------------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------------------------
// People pick weak passwords, and staff who joined earlier still use a 6-digit PIN as theirs. So a password is first run
// through HMAC with AUTH_SECRET (a pepper), which a leaked table alone cannot brute force, and then through scrypt with its
// own salt. Guessing at the sign-in screen is stopped by the lockout after wrong tries (auth/staff.ts, auth/customer.ts).

/** The label keeps its first name on purpose: changing it would make every stored hash stop matching. */
const pepper = (password: string) => hmac('pin', password.normalize('NFKC'));

const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keylen: 32 } as const;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pepper(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT_MAXMEM });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) {
    // Spend about the same time as a real check, so "no such account" is not visible in the response time.
    await scryptAsync(pepper(password), 'dummy-salt-dummy', SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT_MAXMEM });
    return false;
  }
  const [scheme, n, r, p, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !n || !r || !p || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await scryptAsync(pepper(password), Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT_MAXMEM });
  return key.length === expected.length && timingSafeEqual(key, expected);
}
