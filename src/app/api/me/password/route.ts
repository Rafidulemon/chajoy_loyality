import { changePassword } from '@/server/auth/customer';
import { customerRoute } from '@/server/http';
import { passwordChange } from '@/lib/contracts/schemas';

/** A customer changes their password. Needs the current one; other devices are signed out. */
export const POST = customerRoute({ body: passwordChange }, async ({ customer, body }) => {
  await changePassword({ customerId: customer.customerId, sessionId: customer.sessionId, ...body });
  return { ok: true };
});
