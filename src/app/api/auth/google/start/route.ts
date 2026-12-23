import { NextResponse } from 'next/server';
import { googleConfigured, startGoogle } from '@/server/auth/google';
import { publicRoute, requestOrigin } from '@/server/http';
import { googleStart } from '@/lib/contracts/schemas';

/** "Continue with Google": sends the browser to Google. A plain link, not a fetch. */
export const GET = publicRoute({ query: googleStart }, async ({ req, query }) => {
  const origin = requestOrigin(req);
  return NextResponse.redirect(googleConfigured() ? await startGoogle({ origin, next: query.next }) : `${origin}/auth/login?google=off`);
});
