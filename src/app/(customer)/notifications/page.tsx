'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight } from 'lucide-react';
import { EmptyState } from '@/components/empty-state';
import { Button, IconChip } from '@/components/ui';
import { PenguinLoader } from '@/components/penguin-loader';
import { errorText } from '@/lib/api/messages';
import { useNotifications } from '@/lib/api/notifications';
import { useI18n, type Text } from '@/lib/i18n';
import { useWallet } from '@/lib/wallet';
import { cn } from '@/lib/cn';

export default function NotificationsPage() {
  const { tx, l, n } = useI18n();
  const { items, unread, loading, markAllRead } = useNotifications();
  const { vouchers } = useWallet();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Text | null>(null);

  const readAll = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await markAllRead();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[clamp(26px,4vw,36px)] font-bold leading-tight">{tx('নোটিফিকেশন', 'Notifications')}</h1>
          <p className="text-[15px] text-muted">{unread ? tx(`${n(unread)}টি নতুন নোটিফিকেশন`, `${unread} new notification${unread === 1 ? '' : 's'}`) : tx('সব পড়া হয়েছে', 'You’re all caught up')}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void readAll()} disabled={!unread || busy}>
          <Check size={18} aria-hidden="true" />
          {tx('সব পড়া হয়েছে', 'Mark all read')}
        </Button>
      </div>
      {problem && <p role="alert" className="text-[13px] font-semibold text-danger">{l(problem)}</p>}
      {loading ? (
        <PenguinLoader className="py-12" />
      ) : items.length === 0 ? (
        <EmptyState>{tx('এখনো কোনো নোটিফিকেশন নেই। স্ট্যাম্প, রিওয়ার্ড আর অফারের খবর এখানে আসবে।', 'No notifications yet. Stamps, rewards and offers will show up here.')}</EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-card border border-line bg-surface">
          {items.map((item) => {
            // A reward notification follows its voucher: once used or expired it says so instead of "show the voucher".
            const v = item.voucherId ? vouchers.find((x) => x.id === item.voucherId) : undefined;
            const body = !v ? item.body
              : v.status === 'used' ? { bn: `${v.usedOn?.bn ?? ''} তারিখে ব্যবহার করেছেন।`, en: `You used it on ${v.usedOn?.en ?? ''}.` }
              : v.status === 'expired' ? { bn: `${v.expires.bn} তারিখে মেয়াদ শেষ হয়েছে।`, en: `It expired on ${v.expires.en}.` }
              : { bn: `${v.expires.bn} পর্যন্ত চলবে। যেকোনো আউটলেটে ভাউচার দেখান।`, en: `Valid until ${v.expires.en}. Show the voucher at any outlet.` };
            const row = (
              <>
                <IconChip color={item.color} size={40} className={cn(v && v.status !== 'ready' && 'opacity-60')}>{item.mark}</IconChip>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="flex min-w-0 items-center gap-2 font-bold">
                      {item.unread && <span aria-label={tx('নতুন', 'New')} className="size-2 shrink-0 rounded-full bg-rose" />}
                      <span className="min-w-0">{l(item.title)}</span>
                    </h2>
                    <span className="whitespace-nowrap text-[13px] text-muted">{l(item.time)}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">{l(body)}</p>
                </div>
                {v?.status === 'ready' && <ChevronRight size={20} className="mt-2.5 shrink-0 text-muted" aria-hidden="true" />}
              </>
            );
            const cls = cn('flex items-start gap-3 px-4 py-3.5', item.unread && 'bg-brand-soft');
            return (
              <li key={item.id} className="border-b border-line last:border-b-0">
                {v?.status === 'ready' ? <Link href={`/rewards/${v.id}`} className={cn(cls, 'hover:bg-surface2')}>{row}</Link> : <div className={cls}>{row}</div>}
              </li>
            );
          })}
        </ul>
      )}
      <Link href="/profile" className="inline-flex min-h-11 items-center self-center font-bold">{tx('নোটিফিকেশন সেটিংস', 'Notification settings')}</Link>
    </>
  );
}
