import { db } from '@/server/db';
import { activityLog } from '@/server/domain/activity-log';
import { staffRoute } from '@/server/http';
import { outletScope } from '@/lib/domain/permissions';
import { activityLogQuery } from '@/lib/contracts/schemas';
import type { ActivityLogDto } from '@/lib/contracts/admin';

/**
 * The activity log (MG-23): counter work and management changes, newest first. An admin sees every outlet, or one with
 * `?branch=`; a manager or branch owner sees their own outlets (one of them with `?branch=`) and their own changes.
 */
export const GET = staffRoute({ permission: 'audit.view', query: activityLogQuery }, async ({ staff, query }): Promise<ActivityLogDto> => {
  const branchIds = outletScope(staff.staff.role, staff.allowedBranchIds, query.branch);
  return activityLog(db(), {
    kind: query.kind,
    branchIds,
    selfId: staff.staff.id,
    staffId: query.staff,
    before: query.before ? new Date(query.before) : undefined,
    limit: query.limit,
  });
});
