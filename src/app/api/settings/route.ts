import { readSettings } from '@/server/domain/settings';
import { publicRoute } from '@/server/http';
import { publicPart, type PublicSettings } from '@/lib/domain/settings';

/** What customers and the counter need from the admin's settings: contact details, links and the undo window. */
export const GET = publicRoute({}, async (): Promise<PublicSettings> => publicPart(await readSettings()));
