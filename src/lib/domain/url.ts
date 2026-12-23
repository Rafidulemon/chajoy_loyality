/** The sign-in page for the part of the app a path belongs to: each kind of account has its own. */
export function signInPath(path: string): '/auth/login' | '/auth/cashier' | '/auth/admin' {
  if (/^\/admin(\/|$)/.test(path)) return '/auth/admin';
  if (/^\/cashier(\/|$)/.test(path)) return '/auth/cashier';
  return '/auth/login';
}

/** Only follow a "?next=" that stays on this site, so a crafted link cannot send someone elsewhere after they sign in. */
export function safeNext(next: string | null | undefined, fallback: string): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : fallback;
}

/**
 * Where to go after signing in: the page that was asked for, when it belongs to the same part of the app as this sign-in page,
 * otherwise `home`. A customer is never sent on to /admin, nor a sign-in page back to a sign-in page.
 */
export function landOn(next: string | null | undefined, home: string): string {
  const to = safeNext(next, home);
  return signInPath(to) === signInPath(home) && !to.startsWith('/auth/') ? to : home;
}
