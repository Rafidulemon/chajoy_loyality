'use client';

import type { ReactNode } from 'react';
import { IceCreamCone } from 'lucide-react';
import { BrandPenguin } from '@/components/brand';
import { usePublicSettings } from '@/lib/api/settings';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

/** The ChaJoy penguin in its yellow sun, next to a stamp card filling up: the brand and the promise in one picture. */
function HeroArt() {
  return (
    <div aria-hidden="true" className="relative min-h-[200px] flex-1 basis-[320px] overflow-hidden rounded-hero bg-[#97C334] md:min-h-[340px]">
      <span className="absolute -bottom-[30%] -left-[6%] aspect-square h-[105%] rounded-full bg-[#F5D900]" />
      <span className="absolute -right-6 -top-8 size-[110px] rounded-full bg-white/25" />
      <BrandPenguin priority size={300} className="absolute bottom-[-4%] left-[6%] h-[96%] w-auto" />
      <MiniCard className="right-[6%] top-[16%] w-[48%] rotate-[7deg]" />
    </div>
  );
}
function MiniCard({ className }: { className: string }) {
  return (
    <div className={cn('absolute flex max-w-[250px] aspect-[1.6] flex-col justify-between rounded-[18px] bg-white p-3 shadow-[0_12px_28px_rgba(23,23,23,0.28)]', className)}>
      <span className="h-2 w-[46%] rounded-full bg-[#171717]" />
      <div className="grid grid-cols-4 gap-1.5">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <span key={i} className={cn('flex aspect-square items-center justify-center rounded-full', i < 5 ? 'bg-[#171717] text-[#F5D900]' : 'border-2 border-dashed border-[#171717]/35')}>
            {i < 5 && <IceCreamCone className="size-[55%]" strokeWidth={2.6} />}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The frame of the sign-in, sign-up and forgotten-password screens: the picture beside (or above) the form. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-wrap items-stretch gap-[clamp(20px,4vw,48px)] pt-1">
      <HeroArt />
      <div className="flex flex-1 basis-[340px] flex-col justify-center gap-6">{children}</div>
    </div>
  );
}

/** A link to one of ChaJoy's pages once an admin has set it (Settings), plain words until then. */
function LegalLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-2">{children}</a>;
}

/** "By continuing you agree to…", under the buttons that open an account. */
export function LegalNote() {
  const { tx } = useI18n();
  const links = usePublicSettings();
  return (
    <p className="text-center text-[13px] text-muted">
      {tx('চালিয়ে গেলে আপনি আমাদের ', 'By continuing you agree to our ')}
      <LegalLink href={links.termsUrl}>{tx('শর্তাবলী', 'Terms')}</LegalLink>
      {tx(' ও ', ' and ')}
      <LegalLink href={links.privacyUrl}>{tx('প্রাইভেসি পলিসি', 'Privacy policy')}</LegalLink>
      {tx('-তে সম্মত হচ্ছেন', '.')}
    </p>
  );
}
