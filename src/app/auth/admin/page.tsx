'use client';

import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Building2, ShieldCheck, Store, type LucideIcon } from 'lucide-react';
import { StaffSignIn } from '@/components/auth/staff-sign-in';
import { BrandPenguin } from '@/components/brand';
import { Toggles } from '@/components/toggles';
import { useI18n, type Text } from '@/lib/i18n';

const ROLES: { Icon: LucideIcon; chip: string; name: Text; sees: Text }[] = [
  { Icon: Store, chip: '#FF8A9A', name: { bn: 'ব্রাঞ্চ ওনার', en: 'Branch owner' }, sees: { bn: 'নিজের আউটলেটের গ্রাহক, স্ট্যাম্প, রিওয়ার্ড ও ক্যাশিয়ার', en: 'Customers, stamps, rewards and cashiers of your outlets' } },
  { Icon: Building2, chip: '#97C334', name: { bn: 'অ্যাডমিন', en: 'Admin' }, sees: { bn: 'সব আউটলেট, লয়্যালটি কার্ড, অফার, SMS ও স্টাফ', en: 'Every outlet, the loyalty card, offers, SMS and staff' } },
  { Icon: ShieldCheck, chip: '#F5D900', name: { bn: 'সুপার অ্যাডমিন', en: 'Super admin' }, sees: { bn: 'সবকিছু, সাথে অ্যাডমিন অ্যাকাউন্ট', en: 'Everything, plus the admin accounts' } },
];

/** The dark brand side: who this door is for and what each of them finds behind it. On a phone it shrinks to a short band. */
function BrandSide() {
  const { tx, l } = useI18n();
  return (
    <aside className="relative flex shrink-0 flex-col overflow-hidden bg-[#171717] px-5 pb-6 pt-5 text-white lg:w-[46%] lg:max-w-[640px] lg:justify-between lg:px-12 lg:py-10">
      <span aria-hidden="true" className="absolute -bottom-16 -right-12 size-[190px] rounded-full bg-[#F5D900] lg:-bottom-28 lg:-right-20 lg:size-[400px]" />
      <span aria-hidden="true" className="absolute -right-10 -top-16 size-[130px] rounded-full bg-[#97C334]/25 lg:-right-16 lg:-top-24 lg:size-[280px]" />
      <BrandPenguin priority size={330} className="absolute -bottom-3 right-1 h-[128px] w-auto lg:-bottom-6 lg:right-6 lg:h-[300px]" />

      <Link href="/auth/admin" aria-label="ChaJoy" className="relative self-start">
        {/* Always the white lettering: this side is dark in both themes. */}
        <Image src="/brand/chajoy-logo-white.png" alt="" width={541} height={160} priority className="h-9 w-auto lg:h-12" />
      </Link>

      <div className="relative mt-5 max-w-[62%] lg:mb-auto lg:mt-16 lg:max-w-[460px]">
        <h2 className="font-display text-[24px] font-extrabold leading-[1.15] lg:text-[46px]">{tx('সব আউটলেটের খবর, এক প্যানেলে', 'Your outlets, all in one panel')}</h2>
        <p className="mt-2 text-[14px] text-white/75 lg:mt-4 lg:text-lg">{tx('আপনার ভূমিকা অনুযায়ী পাতা খুলবে।', 'You see the pages your role needs.')}</p>
      </div>

      <ul className="relative hidden max-w-[330px] flex-col gap-3 lg:flex">
        {ROLES.map(({ Icon, chip, name, sees }) => (
          <li key={name.en} className="flex items-start gap-3.5 rounded-[20px] border border-white/10 bg-[#222222] p-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] text-[#171717]" style={{ background: chip }}><Icon size={20} strokeWidth={2.3} aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block font-bold">{l(name)}</span>
              <span className="block text-[13.5px] leading-snug text-white/70">{l(sees)}</span>
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** The sign-in for the management panel: branch owners, admins and super admins. What they see after it depends on their role. */
export default function AdminSignInPage() {
  const { tx } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <BrandSide />
      <main className="flex min-w-0 flex-1 flex-col border-line px-5 py-5 dark:lg:border-l lg:px-10 lg:py-8">
        <div className="flex justify-end"><Toggles /></div>
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-7 py-6">
          <Suspense>
            <StaffSignIn door="admin" title={tx('ম্যানেজমেন্ট লগইন', 'Management sign-in')} subtitle={tx('ব্রাঞ্চ ওনার, অ্যাডমিন ও সুপার অ্যাডমিনদের জন্য।', 'For branch owners, admins and super admins.')} />
          </Suspense>
          <p className="border-t border-line pt-5 text-[15px] text-muted">
            {tx('ক্যাশিয়ার?', 'Cashier?')}{' '}
            <Link href="/auth/cashier" className="font-bold text-ink underline underline-offset-4">{tx('ক্যাশিয়ার লগইনে যান', 'Go to the cashier sign-in')}</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
