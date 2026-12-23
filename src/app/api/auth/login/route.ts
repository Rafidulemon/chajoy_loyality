import { signInWithPassword } from '@/server/auth/customer';
import { publicRoute } from '@/server/http';
import { customerLogin } from '@/lib/contracts/schemas';

/** Customer sign-in with phone number and password. A wrong number and a wrong password get the same answer. */
export const POST = publicRoute({ body: customerLogin }, async ({ body, ipHash, userAgent }) => {
  const { setupComplete } = await signInWithPassword({ ...body, ipHash, userAgent });
  return { setupComplete };
});
