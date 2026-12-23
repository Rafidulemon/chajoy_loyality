import 'server-only';
import { db, isUniqueViolation, type Prisma, type Tx } from '../db';
import { fail } from '../errors';
import { generatePassword, hashPassword } from '../crypto';
import { assertGoodPassword } from '../auth/password';
import { revokeAllSessions } from '../auth/session';
import { manageableRoles, seesAllOutlets, type StaffRole } from '@/lib/domain/permissions';
import { dhakaDayEnd, dhakaDayStart } from '@/lib/domain/time';
import type { Branch, Staff } from '@/generated/prisma/client';
import type { StaffRowDto } from '@/lib/contracts/admin';
import type { StaffCreate, StaffUpdate } from '@/lib/contracts/schemas';
import { writeAudit, type RequestContext } from './audit';

/**
 * Staff accounts (MG-17). Whose accounts a person may see and change is one rule, `reach`: a super admin everyone but other
 * super admins, an admin everyone below them, a branch owner the cashiers of their own outlets. Anyone outside it is "not
 * found". Super admins are made only by the setup script (ensureSuperAdmin).
 */

/** The person using the Staff screen, and the outlets on their account. */
export type StaffManager = { id: string; role: StaffRole; branchIds: string[] };

type StaffWithBranches = Staff & { branches: { branch: Branch }[] };

function toRow(s: StaffWithBranches, stampsToday: number): StaffRowDto {
  return {
    id: s.id,
    name: s.name,
    phone: s.phone,
    email: s.email,
    role: s.role.toLowerCase() as StaffRowDto['role'],
    active: s.active,
    branches: s.branches.map((b) => ({ id: b.branch.id, name: { bn: b.branch.nameBn, en: b.branch.nameEn } })),
    lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
    mustChangePassword: s.mustChangePassword,
    stampsToday: seesAllOutlets(s.role) ? null : stampsToday,
  };
}

const include = { branches: { include: { branch: true } } } as const;

/** The stamps counted as "given today" on the staff screen: added at the counter for a purchase, on this Dhaka day. */
const givenTodayWhere = (now: Date) => ({ source: 'PURCHASE' as const, count: { gt: 0 }, createdAt: { gte: dhakaDayStart(now), lt: dhakaDayEnd(now) } });

async function stampsGivenToday(tx: Tx, staffId: string, now: Date): Promise<number> {
  const sum = await tx.stampEntry.aggregate({ _sum: { count: true }, where: { staffId, ...givenTodayWhere(now) } });
  return sum._sum.count ?? 0;
}

/** The accounts `by` may change. A branch owner's reach is by outlet as well as by role. */
const reach = (by: StaffManager): Prisma.StaffWhereInput => ({
  role: { in: [...manageableRoles(by.role)] },
  ...(seesAllOutlets(by.role) ? {} : { branches: { some: { branchId: { in: by.branchIds } } } }),
});

async function reachable(id: string, by: StaffManager): Promise<StaffWithBranches> {
  const target = await db().staff.findFirst({ where: { id, ...reach(by) }, include });
  if (!target) throw fail.notFound('Staff member');
  return target;
}

/**
 * Everyone with an account, with the outlets they work at and the stamps they gave today. An admin sees all accounts (also
 * the ones they may not change); a branch owner only the cashiers of their own outlets.
 */
export async function listStaff(tx: Tx, by: StaffManager, now: Date): Promise<StaffRowDto[]> {
  const [staff, today] = await Promise.all([
    // The enum runs from least to most access, so descending puts the super admin first and the cashiers last.
    tx.staff.findMany({ where: seesAllOutlets(by.role) ? {} : reach(by), include, orderBy: [{ role: 'desc' }, { createdAt: 'asc' }] }),
    tx.stampEntry.groupBy({ by: ['staffId'], where: givenTodayWhere(now), _sum: { count: true } }),
  ]);
  const given = new Map(today.map((t) => [t.staffId, t._sum.count ?? 0]));
  return staff.map((s) => toRow(s, given.get(s.id) ?? 0));
}

const badBranches = (message: string) => fail.validation({ issues: [{ path: 'branchIds', message }] });

/** Checks the outlets for a role, and that `by` may give both. */
async function checkScope(role: StaffRole, branchIds: string[], by: StaffManager): Promise<string[]> {
  if (!manageableRoles(by.role).includes(role)) throw fail.forbidden('You cannot give that role');
  const unique = [...new Set(branchIds)];
  if (seesAllOutlets(role)) {
    if (unique.length) throw badBranches('An admin works across all outlets, so none is picked');
    return [];
  }
  if (!unique.length) throw badBranches('Pick an outlet');
  if (role === 'CASHIER' && unique.length !== 1) throw badBranches('A cashier works at exactly one outlet');
  if (!seesAllOutlets(by.role) && unique.some((b) => !by.branchIds.includes(b))) throw fail.forbidden('That is not one of your outlets');
  const found = await db().branch.count({ where: { id: { in: unique }, active: true } });
  if (found !== unique.length) throw badBranches('One of those outlets does not exist or is closed');
  return unique;
}

/** A change to one outlet's staff is logged against that outlet, so its branch owner and managers see it in the activity log. */
const auditBranch = (branchIds: string[]) => (branchIds.length === 1 ? branchIds[0] : null);

/**
 * Adds an account. Whoever adds it chooses the first password and hands it over; the person must set their own when they
 * first sign in. Only its salted hash is stored, and the audit log never sees it.
 */
export async function createStaff(input: { data: StaffCreate; ctx: RequestContext; by: StaffManager }): Promise<StaffRowDto> {
  const { data, ctx, by } = input;
  const role = data.role.toUpperCase() as StaffRole;
  const branchIds = await checkScope(role, data.branchIds, by);
  assertGoodPassword(data.password, data.phone);
  const passwordHash = await hashPassword(data.password);
  try {
    return await db().$transaction(async (tx) => {
      const created = await tx.staff.create({
        data: {
          phone: data.phone,
          name: data.name,
          email: data.email ?? null,
          role,
          passwordHash,
          mustChangePassword: true,
          branches: { create: branchIds.map((branchId) => ({ branchId })) },
        },
        include,
      });
      await writeAudit(tx, ctx, { action: 'staff.create', entityType: 'Staff', entityId: created.id, after: { name: created.name, role: data.role, branchIds }, branchId: auditBranch(branchIds) });
      return toRow(created, 0);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw fail.conflict('PHONE_TAKEN', 'A staff member with this number already exists');
    throw e;
  }
}

/**
 * Changes a staff member's name, email, role or outlets, or switches the account on or off. Nobody can change their own role or
 * lock themselves out. Any change to role, outlets or active status signs the person out, so the new scope applies at once.
 */
export async function updateStaff(input: { id: string; data: StaffUpdate; ctx: RequestContext; by: StaffManager; now?: Date }): Promise<StaffRowDto> {
  const { id, data, ctx, by } = input;
  if (id === by.id) throw fail.forbidden('You cannot change your own account here');
  const target = await reachable(id, by);

  const role = (data.role?.toUpperCase() as StaffRole | undefined) ?? target.role;
  const before = target.branches.map((b) => b.branch.id);
  const rescoped = data.role !== undefined || data.branchIds !== undefined;
  // Becoming an admin drops the outlets; leaving that role needs some to be picked.
  const checked = rescoped ? await checkScope(role, data.branchIds ?? (seesAllOutlets(role) ? [] : before), by) : undefined;

  const updated = await db().$transaction(async (tx) => {
    await tx.staff.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.email !== undefined ? { email: data.email } : {}),
        ...(data.role !== undefined ? { role } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(checked ? { branches: { deleteMany: {}, create: checked.map((branchId) => ({ branchId })) } } : {}),
      },
    });
    const after = await tx.staff.findUniqueOrThrow({ where: { id }, include });
    const branchIds = after.branches.map((b) => b.branch.id);
    await writeAudit(tx, ctx, {
      action: data.active === false ? 'staff.deactivate' : data.active === true ? 'staff.activate' : 'staff.update',
      entityType: 'Staff',
      entityId: id,
      before: { name: target.name, role: target.role, active: target.active, branchIds: before },
      after: { name: after.name, role: after.role, active: after.active, branchIds },
      branchId: auditBranch(branchIds),
    });
    return after;
  });
  if (rescoped || data.active === false) await revokeAllSessions({ staffId: id });
  return toRow(updated, await stampsGivenToday(db(), id, input.now ?? new Date()));
}

/** A forgotten password: sets a new first password to hand over, clears a lockout and signs the person out everywhere. */
export async function resetStaffPassword(input: { id: string; password: string; ctx: RequestContext; by: StaffManager; now?: Date }): Promise<StaffRowDto> {
  if (input.id === input.by.id) throw fail.forbidden('Change your own password from the menu instead');
  const target = await reachable(input.id, input.by);
  assertGoodPassword(input.password, target.phone);
  const passwordHash = await hashPassword(input.password);
  const updated = await db().$transaction(async (tx) => {
    const row = await tx.staff.update({ where: { id: target.id }, data: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null }, include });
    await writeAudit(tx, input.ctx, { action: 'staff.reset_password', entityType: 'Staff', entityId: target.id, branchId: auditBranch(target.branches.map((b) => b.branch.id)) });
    return row;
  });
  await revokeAllSessions({ staffId: target.id });
  return toRow(updated, await stampsGivenToday(db(), target.id, input.now ?? new Date()));
}

/**
 * The first super admin, or a new password for one who has forgotten theirs. Used by the setup script (scripts/create-admin.ts)
 * and by nothing else: this is the root of every other account, so no screen or request can make one. Returns the password
 * once; only its salted hash is stored. With `promote` an existing admin becomes the super admin and keeps their password.
 */
export async function ensureSuperAdmin(input: { phone: string; name?: string; resetPassword?: boolean; promote?: boolean }): Promise<{ outcome: 'created' | 'reset' | 'promoted'; name: string; password: string | null }> {
  const ctx: RequestContext = { actor: { type: 'SYSTEM', id: null } };
  const existing = await db().staff.findUnique({ where: { phone: input.phone }, select: { id: true, role: true, name: true, active: true } });

  if (existing && input.promote && existing.role === 'ADMIN') {
    await db().$transaction(async (tx) => {
      await tx.staff.update({ where: { id: existing.id }, data: { role: 'SUPER_ADMIN' } });
      await writeAudit(tx, ctx, { action: 'staff.update', entityType: 'Staff', entityId: existing.id, before: { role: 'ADMIN' }, after: { role: 'SUPER_ADMIN' } });
    });
    await revokeAllSessions({ staffId: existing.id });
    return { outcome: 'promoted', name: existing.name, password: null };
  }

  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  if (existing) {
    if (existing.role !== 'SUPER_ADMIN') throw fail.forbidden('That number belongs to another staff account. Only super admins are managed here');
    if (!input.resetPassword) throw fail.conflict('PHONE_TAKEN', 'That number is already a super admin');
    await db().$transaction(async (tx) => {
      await tx.staff.update({ where: { id: existing.id }, data: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null, active: true } });
      await writeAudit(tx, ctx, { action: 'staff.reset_password', entityType: 'Staff', entityId: existing.id });
    });
    await revokeAllSessions({ staffId: existing.id });
    return { outcome: 'reset', name: existing.name, password };
  }

  const name = (input.name ?? '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 80) throw fail.validation({ issues: [{ path: 'name', message: 'Give the super admin’s name, 2 to 80 characters' }] });
  try {
    await db().$transaction(async (tx) => {
      const created = await tx.staff.create({ data: { phone: input.phone, name, role: 'SUPER_ADMIN', passwordHash, mustChangePassword: true } });
      await writeAudit(tx, ctx, { action: 'staff.create', entityType: 'Staff', entityId: created.id, after: { name, role: 'super_admin', branchIds: [] } });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw fail.conflict('PHONE_TAKEN', 'A staff member with this number already exists');
    throw e;
  }
  return { outcome: 'created', name, password };
}
