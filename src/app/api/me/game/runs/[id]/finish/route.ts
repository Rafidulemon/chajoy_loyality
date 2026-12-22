import { z } from 'zod';
import { finishRun } from '@/server/domain/game';
import { customerRoute } from '@/server/http';
import { runFinish } from '@/lib/contracts/schemas';
import type { RunResultDto } from '@/lib/contracts/game';

const params = z.object({ id: z.uuid() });

/** Ends a run: credits the road coins (within the caps) and takes the penalty for missed outlets. */
export const POST = customerRoute({ params, body: runFinish }, async ({ customer, params: p, body }): Promise<RunResultDto> =>
  finishRun({ customerId: customer.customerId, runId: p.id, data: body }));
