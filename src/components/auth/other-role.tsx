'use client';

import { UserRound } from 'lucide-react';
import { ROLE_TEXT } from '@/lib/api/admin-customers';
import { useSession } from '@/lib/api/session';
import { useI18n } from '@/lib/i18n';

/**
 * A browser is signed in as one person in one role. On a sign-in page for the other kind of account, says who is signed in now
 * and that signing in here signs them out. Shows nothing when nobody is.
 */
export function OtherRoleNotice({ here }: { here: 'customer' | 'staff' }) {
  const { tx, l } = useI18n();
  const { customer, staff } = useSession();
  const who = here === 'customer' ? staff : customer;
  if (!who) return null;
  const role = here === 'customer' && staff ? ROLE_TEXT[staff.role] : { bn: 'গ্রাহক', en: 'Customer' };
  const name = who.name || l(role);
  return (
    <p className="flex items-start gap-2.5 rounded-2xl bg-tangerine-soft px-4 py-3 text-[15px] font-semibold text-warn">
      <UserRound size={20} className="mt-px shrink-0" aria-hidden="true" />
      {tx(`এই ব্রাউজারে এখন ${name} (${role.bn}) লগইন আছেন। এখানে লগইন করলে তিনি লগআউট হয়ে যাবেন।`, `${name} (${role.en}) is signed in on this browser. Signing in here signs them out.`)}
    </p>
  );
}
