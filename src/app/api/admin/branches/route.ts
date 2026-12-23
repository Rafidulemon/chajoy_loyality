import { db } from '@/server/db';
import { createBranch } from '@/server/domain/admin-branches';
import { staffContext } from '@/server/domain/audit';
import { toBranchDto } from '@/server/domain/dto';
import { staffRoute } from '@/server/http';
import { can } from '@/lib/domain/permissions';
import { branchCreate } from '@/lib/contracts/schemas';
import type { AdminBranchDto } from '@/lib/contracts/admin';
import type { BranchDto } from '@/lib/contracts/dto';

/** Add an outlet (MG-18). Admins only. */
export const POST = staffRoute({ permission: 'outlets.manage', body: branchCreate }, async ({ staff, body, requestId }): Promise<BranchDto> =>
  createBranch({ data: body, ctx: staffContext(staff, requestId) }),
);

/** The outlets for management, with how many staff work at each and how many customers joined there. A branch owner gets their own. */
export const GET = staffRoute({ permission: 'dashboard.view' }, async ({ staff: me }): Promise<AdminBranchDto[]> => {
  const where = can(me.staff.role, 'company.view') ? {} : { id: { in: me.allowedBranchIds } };
  const [branches, staff, joined] = await Promise.all([
    db().branch.findMany({ where, orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }] }),
    db().staffBranch.groupBy({ by: ['branchId'], where: { staff: { active: true } }, _count: { _all: true } }),
    db().customer.groupBy({ by: ['joinedBranchId'], where: { deletedAt: null, joinedBranchId: { not: null } }, _count: { _all: true } }),
  ]);
  return branches.map((b) => ({
    ...toBranchDto(b),
    staffCount: staff.find((s) => s.branchId === b.id)?._count._all ?? 0,
    customerCount: joined.find((j) => j.joinedBranchId === b.id)?._count._all ?? 0,
  }));
});
