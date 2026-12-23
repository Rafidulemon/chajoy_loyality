import 'server-only';
import { db } from '../db';
import { AppError, fail } from '../errors';
import { hashPassword, verifyPassword } from '../crypto';
import { log, maskPhone } from '../log';
import { createCustomer } from '../domain/customers';
import { isSetUp } from '../domain/dto';
import type { Customer } from '@/generated/prisma/client';
import type { GoogleProfile } from './google';
import { consumeOtp, issueOtp, type IssuedOtp } from './otp';
import { assertGoodPassword, assertNotLocked, LOCK_MS, MAX_FAILURES } from './password';
import { startCustomerSession } from './session';

/**
 * Customer accounts (CU-01, BR-16). One phone number is one card.
 *
 * - Sign up: prove the number with a code (verifyPhone), then finish the first-time setup (completeSetup in domain/customers):
 *   name, date of birth, password. Someone who came from Google proves a number the same way and the Google account is
 *   linked to the card. Someone a cashier added already has a card: the same steps lead them to it.
 * - Sign in: number and password, or Google. Five wrong passwords lock password sign-in for 15 minutes.
 * - Forgotten (or never set) password: a code to the number, and a new password with it.
 *
 * Asking for a code and a wrong password get the same answer whether or not the number has a card.
 */

type Meta = { ipHash: string | null; userAgent: string | null };
export type SignedIn = { customerId: string; setupComplete: boolean };

const byPhone = async (phone: string): Promise<Customer | null> => {
  const customer = await db().customer.findUnique({ where: { phone } });
  return customer && !customer.deletedAt ? customer : null;
};

async function open(customer: Customer, meta: Meta, now?: Date): Promise<SignedIn> {
  await startCustomerSession(customer.id, meta, now);
  return { customerId: customer.id, setupComplete: isSetUp(customer) };
}

export async function requestCustomerCode(input: { phone: string; ipHash: string | null }): Promise<IssuedOtp> {
  return issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: input.phone, ipHash: input.ipHash });
}

/**
 * Confirms a number and signs its owner in, opening a card if the number has none (no welcome stamp: they signed up
 * themself, BR-17). With `google`, the Google account is linked to that card, new or old.
 */
export async function verifyPhone(input: { challengeId: string; code: string; language?: 'bn' | 'en'; google?: GoogleProfile | null } & Meta): Promise<SignedIn & { isNew: boolean }> {
  const { google } = input;
  const { phone } = await consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId: input.challengeId, code: input.code });

  if (google) {
    const owner = await db().customer.findUnique({ where: { googleSub: google.sub }, select: { phone: true } });
    if (owner && owner.phone !== phone) throw fail.conflict('GOOGLE_TAKEN', 'That Google account already belongs to another card');
  }

  let customer = await byPhone(phone);
  let isNew = false;
  if (!customer) {
    try {
      const made = await db().$transaction((tx) =>
        createCustomer(tx, { phone, name: google?.name, googleSub: google?.sub, joinedVia: 'SELF', language: input.language === 'bn' ? 'BN' : 'EN' }),
      );
      customer = made.customer;
      isNew = true;
    } catch (e) {
      // Another request created the same number a moment ago: use that card.
      if (e instanceof AppError && e.code === 'PHONE_TAKEN') customer = await byPhone(phone);
      else throw e;
    }
  }
  if (!customer) throw new AppError('INTERNAL', 500, 'Could not open the card');

  if (google && customer.googleSub !== google.sub) {
    // Only an unlinked card can be linked, checked in the same statement that writes.
    const linked = await db().customer.updateMany({ where: { id: customer.id, googleSub: null }, data: { googleSub: google.sub } });
    if (linked.count === 0) throw fail.conflict('GOOGLE_TAKEN', 'This number already signs in with another Google account');
  }
  return { ...(await open(customer, input)), isNew };
}

/** Signs in the card a Google account belongs to, or answers null when it belongs to none yet. */
export async function signInWithGoogle(profile: GoogleProfile, meta: Meta): Promise<SignedIn | null> {
  const customer = await db().customer.findUnique({ where: { googleSub: profile.sub } });
  return customer && !customer.deletedAt ? open(customer, meta) : null;
}

export async function signInWithPassword(input: { phone: string; password: string; now?: Date } & Meta): Promise<SignedIn> {
  const now = input.now ?? new Date();
  const customer = await byPhone(input.phone);
  if (customer) assertNotLocked(customer.lockedUntil, now);

  // Without an account or a password this still costs as much as a real check, so the time taken says nothing.
  if (!(await verifyPassword(input.password, customer?.passwordHash ?? null)) || !customer) {
    if (customer?.passwordHash) await recordFailure(customer.id, now);
    log.warn('customer.login_failed', { to: maskPhone(input.phone) });
    throw fail.unprocessable('INVALID_CREDENTIALS', 'Wrong phone number or password');
  }
  if (customer.failedLogins > 0) await db().customer.update({ where: { id: customer.id }, data: { failedLogins: 0 } });
  return open(customer, input, now);
}

async function recordFailure(customerId: string, now: Date) {
  const { failedLogins } = await db().customer.update({ where: { id: customerId }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
  if (failedLogins >= MAX_FAILURES) await db().customer.update({ where: { id: customerId }, data: { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MS) } });
}

/**
 * Sets a new password with a code sent to the number, clears a lockout, signs the person out everywhere else and in here.
 * The password is judged before the code is used up, so a weak one does not cost them the code.
 */
export async function resetPassword(input: { challengeId: string; code: string; newPassword: string; now?: Date } & Meta): Promise<SignedIn> {
  const now = input.now ?? new Date();
  const challenge = await db().otpChallenge.findUnique({ where: { id: input.challengeId }, select: { phone: true } });
  assertGoodPassword(input.newPassword, challenge?.phone);
  const { phone } = await consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId: input.challengeId, code: input.code, now: input.now });
  const customer = await byPhone(phone);
  // They have just proved the number is theirs, so this tells nobody else anything.
  if (!customer) throw fail.unprocessable('ACCOUNT_NOT_FOUND', 'There is no card with this number yet');

  const passwordHash = await hashPassword(input.newPassword);
  const [updated] = await db().$transaction([
    db().customer.update({ where: { id: customer.id }, data: { passwordHash, passwordChangedAt: now, failedLogins: 0, lockedUntil: null } }),
    db().session.updateMany({ where: { customerId: customer.id, revokedAt: null }, data: { revokedAt: now } }),
  ]);
  return open(updated, input);
}

/** A signed-in customer changes their password. Needs the current one, counted like a sign-in. Other devices are signed out. */
export async function changePassword(input: { customerId: string; sessionId: string; currentPassword: string; newPassword: string; now?: Date }): Promise<void> {
  const now = input.now ?? new Date();
  const customer = await db().customer.findUniqueOrThrow({ where: { id: input.customerId }, select: { phone: true, passwordHash: true, lockedUntil: true } });
  assertNotLocked(customer.lockedUntil, now);
  assertGoodPassword(input.newPassword, customer.phone);
  if (!(await verifyPassword(input.currentPassword, customer.passwordHash))) {
    await recordFailure(input.customerId, now);
    throw fail.unprocessable('INVALID_CREDENTIALS', 'The current password is not right');
  }
  const passwordHash = await hashPassword(input.newPassword);
  await db().$transaction([
    db().customer.update({ where: { id: input.customerId }, data: { passwordHash, passwordChangedAt: now, failedLogins: 0 } }),
    db().session.updateMany({ where: { customerId: input.customerId, revokedAt: null, id: { not: input.sessionId } }, data: { revokedAt: now } }),
  ]);
}
