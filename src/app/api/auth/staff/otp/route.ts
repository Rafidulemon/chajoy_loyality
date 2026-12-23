import { completeStaffLogin } from '@/server/auth/staff';
import { publicRoute } from '@/server/http';
import { staffOtpVerify } from '@/lib/contracts/schemas';

/** Staff sign-in, step two for everyone but cashiers: the code sent after the password. */
export const POST = publicRoute({ body: staffOtpVerify }, async ({ body, ipHash, userAgent }) => {
  await completeStaffLogin({ ...body, ipHash, userAgent });
  return { status: 'ok' as const };
});
