import { createAd, listAds } from '@/server/domain/admin-ads';
import { staffContext } from '@/server/domain/audit';
import { created, staffRoute } from '@/server/http';
import { adSave } from '@/lib/contracts/schemas';

/** A poster is up to 400 KB, about 550 KB as base64 in the JSON body. */
const maxBody = 700 * 1024;
import type { AdminAdDto } from '@/lib/contracts/game';

/** Every poster ad that is not deleted, with how often each was shown and watched. */
export const GET = staffRoute({ permission: 'ads.manage' }, async (): Promise<AdminAdDto[]> => listAds());

/** A new poster ad. */
export const POST = staffRoute({ permission: 'ads.manage', body: adSave, maxBody }, async ({ staff, body, requestId }) => created(await createAd({ data: body, ctx: staffContext(staff, requestId) })));
