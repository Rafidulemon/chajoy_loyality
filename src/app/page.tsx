import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cookieName } from '@/server/auth/session';

/** The site address opens the customer app. Someone signed in as staff in this browser goes to their own pages instead. */
export default async function Home() {
  redirect((await cookies()).has(cookieName('staff')) ? '/auth/admin' : '/auth/login');
}
