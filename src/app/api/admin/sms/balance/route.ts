import { setSmsBalance } from '@/server/domain/admin-sms';
import { staffContext } from '@/server/domain/audit';
import { staffRoute } from '@/server/http';
import { smsBalanceSet } from '@/lib/contracts/schemas';

/** Set the SMS balance to what the SMS gateway account holds (admins only). */
export const PUT = staffRoute({ permission: 'sms.balance', body: smsBalanceSet }, async ({ staff, body, requestId }): Promise<{ balance: number }> => ({
  balance: await setSmsBalance({ balance: body.balance, ctx: staffContext(staff, requestId) }),
}));
