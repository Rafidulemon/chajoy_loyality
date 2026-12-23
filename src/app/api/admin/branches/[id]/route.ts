import { z } from 'zod';
import { staffContext } from '@/server/domain/audit';
import { updateBranch } from '@/server/domain/admin-branches';
import { staffRoute } from '@/server/http';
import { branchUpdate } from '@/lib/contracts/schemas';
import type { BranchDto } from '@/lib/contracts/dto';

/**
 * Change an outlet's name, address, map pin or opening hours (MG-18, BR-26). Only the fields sent change. Customers see the
 * new details and open or closed to match as soon as their app reloads. Admins only.
 */
export const PATCH = staffRoute({ permission: 'outlets.manage', params: z.object({ id: z.uuid() }), body: branchUpdate }, async ({ staff, params, body, requestId }): Promise<BranchDto> =>
  updateBranch({ id: params.id, data: body, ctx: staffContext(staff, requestId) }),
);
