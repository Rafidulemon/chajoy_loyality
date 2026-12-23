import { db } from '@/server/db';
import { createStaff, listStaff } from '@/server/domain/admin-staff';
import { staffContext } from '@/server/domain/audit';
import { created, staffManager, staffRoute } from '@/server/http';
import { staffCreate } from '@/lib/contracts/schemas';
import type { StaffRowDto } from '@/lib/contracts/admin';

/** The accounts this person may see (MG-17): all of them for an admin, their own outlets' cashiers for a branch owner. */
export const GET = staffRoute({ permission: 'staff.manage' }, async ({ staff }): Promise<StaffRowDto[]> => listStaff(db(), staffManager(staff), new Date()));

/** Add an account with a first password, which the person replaces when they first sign in. */
export const POST = staffRoute({ permission: 'staff.manage', body: staffCreate }, async ({ staff, body, requestId }) =>
  created(await createStaff({ data: body, ctx: staffContext(staff, requestId), by: staffManager(staff) })));
