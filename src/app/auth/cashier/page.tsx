'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { CupSoda, IceCreamCone } from 'lucide-react';
import { StaffSignIn } from '@/components/auth/staff-sign-in';
import { BrandLogo, BrandPenguin } from '@/components/brand';
import { Toggles } from '@/components/toggles';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

const STRIPES = Array.from({ length: 9 }, (_, i) => i);

/** The top of the ChaJoy stall: a striped awning, and the penguin at work under it. The sign-in form below is its counter. */
function Stall() {
  return (
    <div aria-hidden="true">
      <div className="relative z-10 -mx-2.5 flex sm:-mx-4">
        {STRIPES.map((i) => (
          <span key={i} className={cn('h-12 flex-1 rounded-b-full shadow-[0_5px_0_rgba(23,23,23,0.16)] sm:h-14', i % 2 ? 'bg-white' : 'bg-[#97C334]', i === 0 && 'rounded-tl-[20px]', i === STRIPES.length - 1 && 'rounded-tr-[20px]')} />
        ))}
      </div>
      <div className="relative -mt-6 h-[136px] overflow-hidden border-x-[10px] border-[#171717] bg-[#C5E47D] sm:h-[156px]">
        {/* The shelf at the back, with what is on the menu. */}
        <span className="absolute inset-x-0 bottom-[46px] h-1.5 bg-[#97C334]" />
        <span className="absolute bottom-[52px] left-[7%] flex items-end gap-2 text-[#171717] sm:left-[9%]">
          <IceCreamCone size={34} strokeWidth={2} />
          <IceCreamCone size={28} strokeWidth={2} />
        </span>
        <span className="absolute bottom-[52px] right-[7%] flex items-end gap-2 text-[#171717] sm:right-[9%]">
          <CupSoda size={28} strokeWidth={2} />
          <CupSoda size={34} strokeWidth={2} />
        </span>
        <BrandPenguin priority size={190} className="absolute -bottom-[58px] left-1/2 h-[164px] w-auto -translate-x-1/2 sm:-bottom-[64px] sm:h-[186px]" />
      </div>
    </div>
  );
}

/** The cashier sign-in: the ChaJoy stall, with the form as its counter. Branch owners and admins can sign in here too, to work the counter. */
export default function CashierSignInPage() {
  const { tx } = useI18n();
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#F5D900] text-[#171717] dark:bg-[#171717] dark:text-white">
      <span aria-hidden="true" className="absolute -left-28 bottom-[-140px] size-[340px] rounded-full bg-[#97C334] dark:opacity-25 md:size-[460px]" />
      <span aria-hidden="true" className="absolute -right-24 top-[90px] size-[260px] rounded-full bg-white/35 dark:bg-[#F5D900]/15 md:size-[380px]" />

      <header className="relative mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-4 py-4 md:px-10">
        <BrandLogo href="/auth/cashier" />
        <Toggles />
      </header>

      <main className="relative mx-auto flex w-full max-w-[500px] flex-1 flex-col justify-center px-5 pb-8 sm:px-6">
        <Stall />
        <div className="rounded-b-[28px] border-t-[12px] border-[#171717] bg-surface px-5 pb-6 pt-5 text-ink shadow-[0_18px_40px_rgba(23,23,23,0.22)] dark:border-t-[#97C334] sm:px-7 sm:pb-7">
          {/* The form reads ?next=, which needs a Suspense boundary so the page can still be built. */}
          <Suspense>
            <StaffSignIn door="cashier" title={tx('ক্যাশিয়ার লগইন', 'Cashier sign-in')} subtitle={tx('কাউন্টারে স্ট্যাম্প ও রিওয়ার্ড দিতে লগইন করুন।', 'Sign in to give stamps and rewards at the counter.')} />
          </Suspense>
        </div>
        <div className="mt-5 flex flex-col gap-1.5 text-center font-medium">
          <p className="text-[14px]">{tx('পাসওয়ার্ড ভুলে গেলে ব্রাঞ্চ ওনার বা অ্যাডমিনকে রিসেট করতে বলুন।', 'Forgot your password? Ask your branch owner or an admin to reset it.')}</p>
          <p className="text-[15px]">
            {tx('ব্রাঞ্চ ওনার বা অ্যাডমিন?', 'Branch owner or admin?')}{' '}
            <Link href="/auth/admin" className="font-bold underline underline-offset-4">{tx('ম্যানেজমেন্ট লগইন', 'Management sign-in')}</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
