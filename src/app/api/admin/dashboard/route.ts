import { db } from '@/server/db';
import { dashboardFor } from '@/server/domain/dashboard';
import { staffRoute } from '@/server/http';
import { dashboardQuery } from '@/lib/contracts/schemas';
import type { DashboardDays, DashboardDto } from '@/lib/contracts/admin';

/**
 * The dashboard (MG-01, MG-02) over the last 7, 30 or 90 days (`?days=`). An owner sees all outlets, or one with `?branch=`;
 * a manager sees their own outlets, or one of them with `?branch=`.
 */
export const GET = staffRoute({ permission: 'dashboard.view', query: dashboardQuery }, async ({ staff, query }): Promise<DashboardDto> => {
  const own = staff.allowedBranchIds;
  const branchIds =
    staff.staff.role === 'OWNER'
      ? query.branch
        ? [query.branch]
        : null
      : query.branch && own.includes(query.branch)
        ? [query.branch]
        : own;
  return dashboardFor(db(), { branchIds, now: new Date(), days: query.days as DashboardDays });
});
