import { z } from 'zod';
import { completeAd } from '@/server/domain/game';
import { customerRoute } from '@/server/http';
import type { AdCompleteDto } from '@/lib/contracts/game';

const params = z.object({ id: z.uuid() });

/** The ad was watched to the end: pays the bonus once, if its full length has passed. */
export const POST = customerRoute({ params }, async ({ customer, params: p }): Promise<AdCompleteDto> => completeAd({ customerId: customer.customerId, viewId: p.id }));
