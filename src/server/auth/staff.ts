import 'server-only';
import { db } from '../db';
import { AppError, fail } from '../errors';
import { hashPassword, verifyPassword } from '../crypto';
import { log, maskPhone } from '../log';
import { can, needsSignInCode, seesAllOutlets, type StaffRole } from '@/lib/domain/permissions';
import type { StaffActor } from '../domain/stamps';
import { consumeOtp, issueOtp } from './otp';
import { assertGoodPassword, assertNotLocked, LOCK_MS, MAX_FAILURES } from './password';
import { moveStaffSession, startStaffSession, type StaffSession } from './session';

/**
 * Staff sign-in (CA-18, MG-21).
 *
 * - A cashier signs in at /auth/cashier with phone number and password, and works at the one outlet they belong to.
 * - Everyone else signs in with phone number and password, then confirms a code sent by SMS (two steps): at /auth/admin for the
 *   management panel, or at /auth/cashier to work the counter. The door only decides where they land, never what they may do.
 * - Whoever adds an account chooses its first password. It only opens the door: until the person has set their own, every
 *   other request is refused (guard.ts).
 * - Five wrong passwords lock the account for 15 minutes. The answer to a wrong number and a wrong password is the same, and takes about as long.
 * - The same password check approves a manager override for a cashier at the counter (BR-02); wrong tries count the same way.
 */

type StaffWithBranches = { id: string; role: StaffRole; active: boolean; branches: { branchId: string }[] };
/** `remember`: "Remember me on this device" was ticked, see startStaffSession. */
type SignInOptions = { branchId?: string; remember?: boolean; ipHash: string | null; userAgent: string | null; now?: Date };

export type StaffLoginResult = { status: 'ok'; staffId: string } | { status: 'otp_required'; challengeId: string; expiresInSec: number; resendAfterSec: number };

export async function loginWithPassword(input: { phone: string; password: string; door?: 'cashier' | 'admin' } & SignInOptions): Promise<StaffLoginResult> {
  const now = input.now ?? new Date();
  const staff = await db().staff.findUnique({ where: { phone: input.phone }, include: { branches: { select: { branchId: true } } } });

  if (!staff || !staff.active) {
    await verifyPassword(input.password, null); // same cost as a real check
    throw fail.unprocessable('INVALID_CREDENTIALS', 'Wrong phone number or password');
  }
  assertNotLocked(staff.lockedUntil, now);

  if (!(await verifyPassword(input.password, staff.passwordHash))) {
    await recordFailure(staff.id, now);
    log.warn('staff.login_failed', { to: maskPhone(input.phone) });
    throw fail.unprocessable('INVALID_CREDENTIALS', 'Wrong phone number or password');
  }
  if (staff.failedLogins > 0) await db().staff.update({ where: { id: staff.id }, data: { failedLogins: 0 } });

  // Said only after the right password, so the management sign-in does not reveal which numbers are cashiers.
  if (input.door === 'admin' && !can(staff.role, 'dashboard.view')) throw new AppError('USE_CASHIER_SIGN_IN', 403, 'This is a cashier account. Sign in at /auth/cashier');

  // Fail early on a bad outlet choice, before a code is sent.
  await resolveBranch(staff, input.branchId);

  if (!needsSignInCode(staff.role)) {
    await openStaffSession(staff, input, now);
    return { status: 'ok', staffId: staff.id };
  }
  const otp = await issueOtp({ purpose: 'STAFF_LOGIN', phone: staff.phone, staffId: staff.id, ipHash: input.ipHash, now });
  return { status: 'otp_required', ...otp };
}

/** The second step, for everyone but cashiers. */
export async function completeStaffLogin(input: { challengeId: string; code: string } & SignInOptions): Promise<{ staffId: string }> {
  const now = input.now ?? new Date();
  const { staffId } = await consumeOtp({ purpose: 'STAFF_LOGIN', challengeId: input.challengeId, code: input.code, now });
  const staff = staffId ? await db().staff.findUnique({ where: { id: staffId }, include: { branches: { select: { branchId: true } } } }) : null;
  if (!staff || !staff.active) throw fail.unprocessable('INVALID_CREDENTIALS', 'This account cannot sign in');
  await openStaffSession(staff, input, now);
  return { staffId: staff.id };
}

async function openStaffSession(staff: StaffWithBranches, options: SignInOptions, now: Date) {
  const branchId = await resolveBranch(staff, options.branchId);
  await startStaffSession(staff.id, branchId, { ipHash: options.ipHash, userAgent: options.userAgent }, { remember: options.remember, now });
}

/**
 * The outlet a session works at. A cashier is tied to their own. A manager or branch owner picks among theirs. An admin may
 * pick any active outlet and defaults to the main one. Stamps and rewards are recorded against it, so it must be real.
 */
export async function resolveBranch(staff: StaffWithBranches, requested?: string): Promise<string | null> {
  const mine = staff.branches.map((b) => b.branchId);
  if (seesAllOutlets(staff.role)) {
    if (requested) {
      const branch = await db().branch.findFirst({ where: { id: requested, active: true }, select: { id: true } });
      if (!branch) throw fail.forbidden('That outlet is not available');
      return branch.id;
    }
    const main = await db().branch.findFirst({ where: { active: true }, orderBy: [{ isMain: 'desc' }, { sortOrder: 'asc' }], select: { id: true } });
    return main?.id ?? null;
  }
  if (requested && !mine.includes(requested)) throw fail.forbidden('You do not work at that outlet');
  const chosen = requested ?? mine[0] ?? null;
  if (!chosen && staff.role !== 'MANAGER') throw fail.forbidden('No outlet is assigned to this account yet');
  return chosen;
}

/**
 * Changes the outlet somebody works the counter at. An admin may stand in at any open outlet, a manager or branch owner at
 * their own; a cashier has only one, so there is nothing to change.
 */
export async function switchOutlet(session: StaffSession, branchId: string): Promise<StaffSession> {
  const { staff, allowedBranchIds } = session;
  const chosen = await resolveBranch({ id: staff.id, role: staff.role, active: true, branches: allowedBranchIds.map((id) => ({ branchId: id })) }, branchId);
  await moveStaffSession(session.sessionId, chosen!);
  return { ...session, branchId: chosen };
}

async function recordFailure(staffId: string, now: Date) {
  const { failedLogins } = await db().staff.update({ where: { id: staffId }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
  if (failedLogins >= MAX_FAILURES) await db().staff.update({ where: { id: staffId }, data: { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MS) } });
}

/**
 * A staff member sets their own password: after signing in with a first one, or whenever they like. Needs the current
 * password, counted like a sign-in. Other signed-in devices are signed out, this one stays.
 */
export async function changeOwnPassword(input: { staffId: string; sessionId: string; currentPassword: string; newPassword: string; now?: Date }): Promise<void> {
  const now = input.now ?? new Date();
  const staff = await db().staff.findUniqueOrThrow({ where: { id: input.staffId }, select: { phone: true, passwordHash: true, lockedUntil: true } });
  assertNotLocked(staff.lockedUntil, now);
  assertGoodPassword(input.newPassword, staff.phone);
  if (!(await verifyPassword(input.currentPassword, staff.passwordHash))) {
    await recordFailure(input.staffId, now);
    throw fail.unprocessable('INVALID_CREDENTIALS', 'The current password is not right');
  }
  // Keeping the first password would leave it known to whoever chose it.
  if (input.newPassword === input.currentPassword) throw fail.validation({ issues: [{ path: 'newPassword', message: 'Choose a different password' }] });
  const passwordHash = await hashPassword(input.newPassword);
  await db().$transaction([
    db().staff.update({ where: { id: input.staffId }, data: { passwordHash, passwordChangedAt: now, mustChangePassword: false, failedLogins: 0 } }),
    db().session.updateMany({ where: { staffId: input.staffId, revokedAt: null, id: { not: input.sessionId } }, data: { revokedAt: now } }),
  ]);
}

/**
 * BR-02: a manager's password lets a cashier go over the daily limit. It belongs to an active manager of this outlet or to an
 * admin, and must be one they chose themself. Guessing is limited: five wrong tries lock the cashier's account, like a wrong
 * sign-in. Returns the approver so the ledger can record who allowed it.
 */
export async function approveOverride(input: { actor: StaffActor; password: string; now?: Date }): Promise<{ approverId: string }> {
  const now = input.now ?? new Date();
  const actor = await db().staff.findUniqueOrThrow({ where: { id: input.actor.id }, select: { lockedUntil: true } });
  assertNotLocked(actor.lockedUntil, now);

  const candidates = await db().staff.findMany({
    where: {
      active: true,
      passwordHash: { not: null },
      mustChangePassword: false,
      id: { not: input.actor.id },
      OR: [{ role: { in: ['ADMIN', 'SUPER_ADMIN'] } }, ...(input.actor.branchId ? [{ role: 'MANAGER' as const, branches: { some: { branchId: input.actor.branchId } } }] : [])],
    },
    select: { id: true, passwordHash: true, lockedUntil: true },
  });

  let approverId: string | null = null;
  for (const c of candidates) {
    const ok = await verifyPassword(input.password, c.passwordHash);
    if (ok && !(c.lockedUntil && c.lockedUntil > now) && !approverId) approverId = c.id;
  }
  if (candidates.length === 0) await verifyPassword(input.password, null);

  if (!approverId) {
    await recordFailure(input.actor.id, now);
    log.warn('override.denied', { actor: input.actor.id });
    throw fail.unprocessable('OVERRIDE_NOT_APPROVED', 'That is not a manager’s password');
  }
  return { approverId };
}
