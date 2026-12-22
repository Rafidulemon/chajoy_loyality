import { claimGameReward } from '@/server/domain/game';
import { created, customerRoute } from '@/server/http';

/** Spends the coin target on the game reward voucher. */
export const POST = customerRoute({}, async ({ customer }) => created(await claimGameReward({ customerId: customer.customerId })));
