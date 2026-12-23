import { changeOwnPassword } from '@/server/auth/staff';
import { staffRoute } from '@/server/http';
import { passwordChange } from '@/lib/contracts/schemas';

/** A staff member sets their own password: the first time they sign in, or any time later. Other devices are signed out. */
export const POST = staffRoute({ body: passwordChange, firstPasswordOk: true }, async ({ staff, body }) => {
  await changeOwnPassword({ staffId: staff.staff.id, sessionId: staff.sessionId, ...body });
  return { ok: true };
});
