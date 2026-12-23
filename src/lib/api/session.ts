'use client';

import useSWR, { mutate } from 'swr';
import type { SessionDto } from '@/lib/contracts/dto';
import { signInPath } from '@/lib/domain/url';
import { disablePush } from '../push';
import { api } from './client';

export const SESSION_KEY = '/api/auth/session';

/**
 * Who is signed in on this browser: a customer, staff, both or neither. Loading until the first answer. `error` is set when
 * the question itself failed (no connection, server down): that is not the same as being signed out, so screens should
 * offer a retry instead of sending the person to sign in.
 */
export function useSession() {
  const { data, error, isLoading, mutate } = useSWR<SessionDto>(SESSION_KEY, { revalidateOnFocus: false });
  return { customer: data?.customer ?? null, staff: data?.staff ?? null, /** A Google sign-up waiting for a phone number. */ google: data?.google ?? null, loading: isLoading, error, refresh: mutate };
}

/**
 * Call after any successful sign-in. A browser is signed in as one person at a time, so whatever the last one had on screen is
 * dropped before asking who is signed in now.
 */
export async function newSession(): Promise<SessionDto | undefined> {
  await mutate((key) => key !== SESSION_KEY, undefined, { revalidate: false });
  return mutate<SessionDto>(SESSION_KEY);
}

/** Signs out and goes to the right sign-in screen. `everywhere` also ends every other device's session (MG-21). */
export async function signOut(scope: 'customer' | 'staff', everywhere = false) {
  try {
    // This browser stops getting this person's notifications before the session ends (it needs the session to say so).
    if (scope === 'customer') await disablePush().catch(() => undefined);
    await api.post('/api/auth/logout', { scope, everywhere });
  } finally {
    window.location.assign(scope === 'customer' ? '/auth/login' : signInPath(window.location.pathname.startsWith('/cashier') ? '/cashier' : '/admin'));
  }
}
