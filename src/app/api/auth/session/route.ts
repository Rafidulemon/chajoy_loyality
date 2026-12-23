import { db } from '@/server/db';
import { readPendingGoogle } from '@/server/auth/google';
import { readCustomerSession, readStaffSession } from '@/server/auth/session';
import { staffMe } from '@/server/auth/staff-view';
import { toMeDto } from '@/server/domain/dto';
import { publicRoute } from '@/server/http';
import type { SessionDto } from '@/lib/contracts/dto';

/** Who is signed in on this browser, as a customer and/or as staff, and a Google sign-up still waiting for a phone number. */
export const GET = publicRoute({}, async (): Promise<SessionDto> => {
  const [c, s] = await Promise.all([readCustomerSession(), readStaffSession()]);
  const customer = c ? await db().customer.findUnique({ where: { id: c.customerId } }) : null;
  const google = customer ? null : await readPendingGoogle();
  return { customer: customer ? toMeDto(customer) : null, staff: s ? await staffMe(s) : null, google: google ? { name: google.name } : null };
});
