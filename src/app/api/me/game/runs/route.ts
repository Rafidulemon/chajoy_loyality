import { startRun } from '@/server/domain/game';
import { created, customerRoute } from '@/server/http';

/** Starts a run. The server times it from here. */
export const POST = customerRoute({}, async ({ customer }) => created(await startRun({ customerId: customer.customerId })));
