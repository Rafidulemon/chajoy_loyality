import { NextResponse, type NextRequest } from 'next/server';
import { signInPath } from '@/lib/domain/url';

/**
 * A first, cheap gate: someone with no session cookie never sees the inside of an app, only its sign-in screen.
 * This only checks that a cookie exists. It cannot say whether the session is still valid (that needs the database,
 * which middleware cannot reach): every API call checks that for real, and the apps send a 401 back to sign-in.
 */
const production = process.env.NODE_ENV === 'production';
const CUSTOMER_COOKIE = production ? '__Host-cj_c' : 'cj_c';
/** A Google sign-up that still needs a phone number (src/server/auth/google.ts): it may open the first-time setup before there is a session. */
const GOOGLE_COOKIE = production ? '__Host-cj_g' : 'cj_g';
const STAFF_COOKIE = production ? '__Host-cj_s' : 'cj_s';

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const signIn = signInPath(pathname);
  const staffArea = signIn !== '/auth/login';
  const hasCookie = req.cookies.has(staffArea ? STAFF_COOKIE : CUSTOMER_COOKIE) || (pathname === '/setup' && req.cookies.has(GOOGLE_COOKIE));
  if (hasCookie) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = signIn;
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/cards/:path*', '/rewards/:path*', '/offers/:path*', '/outlets/:path*', '/history/:path*', '/notifications/:path*', '/profile/:path*', '/setup/:path*', '/cashier/:path*', '/admin/:path*'],
};
