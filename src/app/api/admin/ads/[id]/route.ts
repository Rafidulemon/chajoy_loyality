import { z } from 'zod';
import { deleteAd, updateAd } from '@/server/domain/admin-ads';
import { staffContext } from '@/server/domain/audit';
import { staffRoute } from '@/server/http';
import { adSave } from '@/lib/contracts/schemas';

/** A poster is up to 400 KB, about 550 KB as base64 in the JSON body. */
const maxBody = 700 * 1024;
import type { AdminAdDto } from '@/lib/contracts/game';

const params = z.object({ id: z.uuid() });

/** Edit a poster ad, pause or resume it. Leaving the picture out keeps the current one. */
export const PUT = staffRoute({ permission: 'ads.manage', params, body: adSave, maxBody }, async ({ staff, params: p, body, requestId }): Promise<AdminAdDto> =>
  updateAd({ id: p.id, data: body, ctx: staffContext(staff, requestId) }));

/** Delete a poster ad: it stops at once; its figures stay. */
export const DELETE = staffRoute({ permission: 'ads.manage', params }, async ({ staff, params: p, requestId }) => {
  await deleteAd({ id: p.id, ctx: staffContext(staff, requestId) });
  return undefined;
});
