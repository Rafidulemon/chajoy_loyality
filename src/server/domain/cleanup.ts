import 'server-only';
import { db } from '../db';

const DAY = 86_400_000;
/** One-time codes are kept a day after they expire: the sign-in rate limits look back an hour, and a day helps look into a problem. */
const OTP_KEEP_MS = DAY;
/** Sessions are kept 30 days after they expire or are signed out, for "was this device signed in?" questions. */
const SESSION_KEEP_MS = 30 * DAY;

/**
 * Deletes sign-in rows nobody can use any more, so the two busiest tables do not grow for ever. Called daily by
 * /api/cron/cleanup. Never touches the ledger, vouchers or the audit log.
 */
export async function purgeStaleSignIns(now = new Date()): Promise<{ otpChallenges: number; sessions: number }> {
  const otpBefore = new Date(now.getTime() - OTP_KEEP_MS);
  const sessionBefore = new Date(now.getTime() - SESSION_KEEP_MS);
  const otp = await db().otpChallenge.deleteMany({ where: { expiresAt: { lt: otpBefore } } });
  const sessions = await db().session.deleteMany({ where: { OR: [{ expiresAt: { lt: sessionBefore } }, { revokedAt: { lt: sessionBefore } }] } });
  return { otpChallenges: otp.count, sessions: sessions.count };
}
