/** Only follow a "?next=" that stays on this site, so a crafted link cannot send someone elsewhere after they sign in. */
export function safeNext(next: string | null | undefined, fallback: string): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : fallback;
}
