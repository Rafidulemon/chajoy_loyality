import 'server-only';
import { AppError, fail } from '../errors';
import { passwordProblem } from '@/lib/domain/password';

/** Five wrong passwords in a row lock the account for 15 minutes, for customers and staff alike. */
export const MAX_FAILURES = 5;
export const LOCK_MS = 15 * 60_000;

/** Refuses while an account is locked, saying how long is left. */
export function assertNotLocked(lockedUntil: Date | null, now: Date) {
  if (lockedUntil && lockedUntil > now) {
    throw fail.rateLimited('ACCOUNT_LOCKED', Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000), 'Too many wrong passwords. Try again later');
  }
}

/** Refuses a new password that is too short, too long or easy to guess (the person's own number counts as easy). */
export function assertGoodPassword(password: string, phone?: string | null) {
  const problem = passwordProblem(password, phone);
  if (problem) throw new AppError('PASSWORD_WEAK', 422, 'Choose a password of 8 or more characters that is hard to guess', { problem });
}
