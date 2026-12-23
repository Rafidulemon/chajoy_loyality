/**
 * What a password must be, for customers and staff alike. The apps check it while typing and the server checks it again.
 * Length does most of the work; the rest only removes the first things somebody guessing would try. (The lockout after five
 * wrong tries is the other half of the protection.)
 */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 100;

export type PasswordProblem = 'short' | 'long' | 'easy';

const COMMON = new Set(['password', 'passw0rd', 'password1', 'password12', 'password123', 'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfghjk', 'iloveyou', '11223344', '12344321', 'abcd1234', '1234abcd', 'abc12345', 'admin123', 'bangladesh', 'bangladesh1', 'chajoy123', 'chajoy1234', 'welcome1', 'welcome123']);

const codes = (s: string) => [...s].map((c) => c.codePointAt(0)!);

/** What is wrong with a new password, or null when it is fine. `phone` (any form) also refuses the person's own number. */
export function passwordProblem(password: string, phone?: string | null): PasswordProblem | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN) return 'short';
  if (length > PASSWORD_MAX) return 'long';
  const p = password.toLowerCase();
  if (COMMON.has(p)) return 'easy';
  const c = codes(p);
  if (new Set(c).size <= 2) return 'easy'; // 00000000, 12121212
  if (c.every((x, i) => i === 0 || x === c[i - 1] + 1) || c.every((x, i) => i === 0 || x === c[i - 1] - 1)) return 'easy'; // 12345678, 87654321
  if (/^(.{1,4})\1+$/u.test(p)) return 'easy'; // 12341234, abcabcabc
  if (p === '1234567890' || p === '0123456789' || p === '0987654321') return 'easy';
  const national = phone?.replace(/\D/g, '').slice(-10);
  if (national && national.length === 10 && p.replace(/\D/g, '').includes(national)) return 'easy';
  return null;
}
