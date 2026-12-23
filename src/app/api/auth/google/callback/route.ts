import { NextResponse } from 'next/server';
import { signInWithGoogle } from '@/server/auth/customer';
import { finishGoogle, googleConfigured, rememberPendingGoogle } from '@/server/auth/google';
import { publicRoute, requestOrigin } from '@/server/http';
import { googleCallback } from '@/lib/contracts/schemas';

/**
 * Where Google sends the browser back to. A Google account that belongs to a card is signed in; a new one goes to the
 * first-time setup, which asks for a phone number before anything is saved.
 */
export const GET = publicRoute({ query: googleCallback }, async ({ req, query, ipHash, userAgent }) => {
  const origin = requestOrigin(req);
  const to = (path: string) => NextResponse.redirect(`${origin}${path}`);
  if (query.error) return to(`/auth/login?google=${query.error === 'access_denied' ? 'cancelled' : 'failed'}`);
  if (!googleConfigured() || !query.code || !query.state) return to('/auth/login?google=failed');

  const result = await finishGoogle({ origin, code: query.code, state: query.state });
  if (!result) return to('/auth/login?google=failed');
  const signedIn = await signInWithGoogle(result.profile, { ipHash, userAgent });
  if (signedIn) return to(signedIn.setupComplete ? result.next : '/setup');
  await rememberPendingGoogle(result.profile);
  return to('/setup');
});
