import { db } from '@/server/db';
import { activityLog } from '@/server/domain/activity-log';
import { staffRoute } from '@/server/http';
import { activityLogQuery } from '@/lib/contracts/schemas';
import type { ActivityLogDto } from '@/lib/contracts/admin';

/**
 * The activity log (MG-23): counter work and management changes, newest first. An owner sees every outlet, or one with
 * `?branch=`; a manager sees their own outlets (one of them with `?branch=`) and their own changes.
 */
export const GET = staffRoute({ permission: 'audit.view', query: activityLogQuery }, async ({ staff, query }): Promise<ActivityLogDto> => {
  const own = staff.allowedBranchIds;
  const branchIds =
    staff.staff.role === 'OWNER'
      ? query.branch
        ? [query.branch]
        : null
      : query.branch
        ? own.filter((b) => b === query.branch)
        : own;
  return activityLog(db(), {
    kind: query.kind,
    branchIds,
    selfId: staff.staff.id,
    staffId: query.staff,
    before: query.before ? new Date(query.before) : undefined,
    limit: query.limit,
  });
});
