import { resetPassword } from '@/server/auth/customer';
import { publicRoute } from '@/server/http';
import { customerPasswordReset } from '@/lib/contracts/schemas';

/** A forgotten password, or a first one for a customer from before passwords: the code from /api/auth/otp/request and a new password. */
export const POST = publicRoute({ body: customerPasswordReset }, async ({ body, ipHash, userAgent }) => {
  const { setupComplete } = await resetPassword({ ...body, ipHash, userAgent });
  return { setupComplete };
});
