'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, CreditCard, Gift, MapPin, RefreshCw, Tag, User } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { BrandLogo } from './brand';
import { PenguinLoader } from './penguin-loader';
import { OfferBar } from './offer-bar';
import { Toggles } from './toggles';
import { WalletEvents } from './wallet-events';
import { useNotifications } from '@/lib/api/notifications';
import { useI18n } from '@/lib/i18n';
import { dropForeignSubscription } from '@/lib/push';
import { useWallet } from '@/lib/wallet';
import { cn } from '@/lib/cn';

const NAV = [
  { href: '/cards', bn: 'কার্ড', en: 'Card', Icon: CreditCard },
  { href: '/rewards', bn: 'রিওয়ার্ড', en: 'Rewards', Icon: Gift },
  { href: '/offers', bn: 'অফার', en: 'Offers', Icon: Tag },
  { href: '/outlets', bn: 'আউটলেট', en: 'Outlets', Icon: MapPin },
  { href: '/profile', bn: 'প্রোফাইল', en: 'Profile', Icon: User },
];

export function CustomerShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { tx, n } = useI18n();
  const { ready, me, readyVouchers, unclaimed, refresh } = useWallet();
  // The app never checks for news on its own, so this is how a customer gets a new stamp, offer or notification.
  const [refreshing, setRefreshing] = useState(false);
  const reload = () => {
    setRefreshing(true);
    void refresh().finally(() => setRefreshing(false));
  };
  const { unread } = useNotifications();
  // A phone shared between people: notifications someone else turned on for this browser must not show this person's stamps.
  useEffect(() => {
    if (me?.id) void dropForeignSubscription(me.id).catch(() => undefined);
  }, [me?.id]);
  // The first-time setup comes first, also for someone a cashier added and for customers from before passwords existed.
  const router = useRouter();
  const needsSetup = !!me && !me.setupComplete;
  useEffect(() => {
    if (needsSetup) router.replace('/setup');
  }, [needsSetup, router]);
  // Kept here, not in the bar, so hiding it survives visiting the Offers page where the bar is not shown.
  const [barHidden, setBarHidden] = useState(false);
  const isActive = (href: string) => path === href || path.startsWith(href + '/');
  /** Small count bubbles: rewards ready to use and offers not claimed yet. */
  const counts: Record<string, number> = { '/rewards': readyVouchers.length, '/offers': unclaimed };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-bg pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-4 py-3 md:px-10">
          <BrandLogo href="/cards" />
          <nav aria-label={tx('প্রধান মেনু', 'Main menu')} className="hidden gap-1 md:flex">
            {NAV.map((item) => {
              const count = counts[item.href] ?? 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={cn('flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold', isActive(item.href) ? 'bg-brand-soft font-bold text-brand-ink' : 'text-muted hover:text-ink')}
                >
                  {tx(item.bn, item.en)}
                  {count > 0 && <span aria-label={tx(`${n(count)}টি নতুন`, `${count} new`)} className="rounded-full bg-rose px-1.5 text-[12px] font-extrabold leading-[18px] text-[#171717]">{n(count)}</span>}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            {/* Language and theme are set once, so on a phone they live in Profile and the header keeps room for the logo. */}
            <div className="hidden md:flex">
              <Toggles />
            </div>
            <button
              type="button"
              onClick={reload}
              disabled={refreshing || !ready}
              aria-label={refreshing ? tx('রিফ্রেশ হচ্ছে…', 'Refreshing…') : tx('রিফ্রেশ', 'Refresh')}
              title={tx('রিফ্রেশ', 'Refresh')}
              className="flex size-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-surface2 disabled:cursor-wait"
            >
              <RefreshCw size={20} aria-hidden="true" className={cn(refreshing && 'animate-spin')} />
            </button>
            <Link href="/notifications" aria-label={tx('নোটিফিকেশন', 'Notifications')} className="relative flex size-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-surface2">
              <Bell size={20} aria-hidden="true" />
              {unread > 0 && <span aria-label={tx(`${n(unread)}টি নতুন`, `${unread} new`)} className="absolute right-2.5 top-2.5 size-2.5 rounded-full border-2 border-surface bg-rose" />}
            </Link>
          </div>
        </div>
      </header>

      {ready && !needsSetup && !barHidden && path !== '/offers' && <OfferBar onDismiss={() => setBarHidden(true)} />}

      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-[18px] px-4 pb-8 pt-4 md:px-10">
        {ready && !needsSetup ? (
          children
        ) : (
          // Wait for the wallet so no screen ever shows an empty card, "0 rewards" or "voucher not found" for a moment.
          <PenguinLoader size="lg" label={tx('আপনার কার্ড আনছি…', 'Getting your card…')} className="min-h-[55vh]" />
        )}
      </main>

      <nav aria-label={tx('প্রধান মেনু', 'Main menu')} className="sticky bottom-0 z-20 flex border-t border-line bg-surface px-1.5 pb-[max(14px,env(safe-area-inset-bottom))] pt-2 md:hidden">
        {NAV.map(({ href, bn, en, Icon }) => {
          const on = isActive(href);
          const count = counts[href] ?? 0;
          return (
            <Link key={href} href={href} aria-current={on ? 'page' : undefined} className={cn('flex min-h-11 min-w-0 flex-1 flex-col items-center gap-0.5 pt-1 text-[12px]', on ? 'font-bold text-brand-ink' : 'font-semibold text-muted')}>
              <span className={cn('relative flex rounded-full px-3.5 py-0.5', on && 'bg-brand-soft')}>
                <Icon size={22} aria-hidden="true" />
                {count > 0 && <span aria-label={tx(`${n(count)}টি নতুন`, `${count} new`)} className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-rose px-1 text-center text-[11px] font-extrabold leading-[18px] text-[#171717]">{n(count)}</span>}
              </span>
              <span className="max-w-full truncate">{tx(bn, en)}</span>
            </Link>
          );
        })}
      </nav>
      <WalletEvents />
    </div>
  );
}
