import { verifyPhone } from '@/server/auth/customer';
import { forgetPendingGoogle, readPendingGoogle } from '@/server/auth/google';
import { AppError } from '@/server/errors';
import { publicRoute } from '@/server/http';
import { customerOtpVerify } from '@/lib/contracts/schemas';

/**
 * Step two of signing up: confirm the code. Signs the customer in (cookie) and opens a card if this number has none. With
 * `google` it also links the Google account waiting in this browser; without it, one left over from an earlier try is dropped.
 */
export const POST = publicRoute({ body: customerOtpVerify }, async ({ body, ipHash, userAgent }) => {
  const google = body.google ? await readPendingGoogle() : null;
  if (body.google && !google) throw new AppError('BAD_REQUEST', 400, 'The Google sign-up has run out. Start again');
  const { isNew, setupComplete } = await verifyPhone({ challengeId: body.challengeId, code: body.code, language: body.language, google, ipHash, userAgent });
  await forgetPendingGoogle();
  return { isNew, setupComplete };
});
