import { db } from '@/server/db';
import { dashboardFor } from '@/server/domain/dashboard';
import { staffRoute } from '@/server/http';
import { outletScope } from '@/lib/domain/permissions';
import { dashboardQuery } from '@/lib/contracts/schemas';
import type { DashboardDays, DashboardDto } from '@/lib/contracts/admin';

/**
 * The dashboard (MG-01, MG-02) over the last 7, 30 or 90 days (`?days=`). An admin sees all outlets, or one with `?branch=`;
 * a manager or branch owner sees their own outlets, or one of them with `?branch=`.
 */
export const GET = staffRoute({ permission: 'dashboard.view', query: dashboardQuery }, async ({ staff, query }): Promise<DashboardDto> => {
  const branchIds = outletScope(staff.staff.role, staff.allowedBranchIds, query.branch);
  return dashboardFor(db(), { branchIds, now: new Date(), days: query.days as DashboardDays });
});
