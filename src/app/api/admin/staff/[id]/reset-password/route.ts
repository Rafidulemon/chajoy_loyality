import { z } from 'zod';
import { resetStaffPassword } from '@/server/domain/admin-staff';
import { staffContext } from '@/server/domain/audit';
import { staffManager, staffRoute } from '@/server/http';
import { staffPasswordReset } from '@/lib/contracts/schemas';
import type { StaffRowDto } from '@/lib/contracts/admin';

/** A forgotten password: sets a new first password, clears a lockout and signs the person out everywhere. */
export const POST = staffRoute({ permission: 'staff.manage', params: z.object({ id: z.uuid() }), body: staffPasswordReset }, async ({ staff, params, body, requestId }): Promise<StaffRowDto> =>
  resetStaffPassword({ id: params.id, password: body.password, ctx: staffContext(staff, requestId), by: staffManager(staff) }));
