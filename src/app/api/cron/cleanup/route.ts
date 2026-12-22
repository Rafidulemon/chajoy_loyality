import { env } from '@/server/env';
import { safeEqual } from '@/server/crypto';
import { fail } from '@/server/errors';
import { purgeStaleSignIns } from '@/server/domain/cleanup';
import { publicRoute } from '@/server/http';

/**
 * Called by the scheduler once a day: deletes expired one-time codes and old sessions (see purgeStaleSignIns). Off unless
 * CRON_SECRET is set, and then it needs `Authorization: Bearer <CRON_SECRET>`, like /api/cron/sms.
 */
export const POST = publicRoute({}, async ({ req }) => {
  const secret = env().CRON_SECRET;
  if (!secret) throw fail.notFound('This route');
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!safeEqual(given, secret)) throw fail.unauthenticated();
  return purgeStaleSignIns();
});

/** Vercel Cron sends GET requests. */
export const GET = POST;
