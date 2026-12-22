import { z } from 'zod';
import { startAd } from '@/server/domain/game';
import { customerRoute } from '@/server/http';
import type { AdStartDto } from '@/lib/contracts/game';

const params = z.object({ id: z.uuid() });

/** The penguin entered an outlet: an ad to show, or null when there is none. */
export const POST = customerRoute({ params }, async ({ customer, params: p }): Promise<{ show: AdStartDto }> => ({ show: await startAd({ customerId: customer.customerId, runId: p.id }) }));
