'use client';

import Link from 'next/link';
import { ArrowLeft, ChevronRight, CupSoda, IceCreamCone, MapPin, Milk } from 'lucide-react';
import { LoyaltyCard } from '@/components/loyalty-card';
import { ActivityBadge } from '@/components/activity-badge';
import { ShowQrButton } from '@/components/qr-sheet';
import { Card, CardTitle } from '@/components/ui';
import { PenguinLoader } from '@/components/penguin-loader';
import { useBranches } from '@/lib/api/branches';
import { useHistory } from '@/lib/api/history';
import { useProgram } from '@/lib/api/program';
import { useI18n } from '@/lib/i18n';
import { useCardView, useMemberQr, useWallet } from '@/lib/wallet';

const TILE = [
  { bg: 'var(--brand-soft)', chip: '#97C334' },
  { bg: 'var(--tangerine-soft)', chip: '#F5D900' },
  { bg: 'var(--rose-soft)', chip: '#FF8A9A' },
];

/** The closest picture for a reward item, from its English name: a cone, a shake or a cup. */
function ItemIcon({ name }: { name: string }) {
  const s = name.toLowerCase();
  const Icon = /ice ?cream|scoop|cone|sundae/.test(s) ? IceCreamCone : /shake/.test(s) ? Milk : CupSoda;
  return <Icon size={22} aria-hidden="true" />;
}

export default function CardDetailPage() {
  const { tx, l, n } = useI18n();
  const { me, memberCode } = useWallet();
  const { collected, fresh } = useCardView();
  const shop = useProgram();
  const qr = useMemberQr();
  const { branches } = useBranches();
  const { items: cardHistory, loading: historyLoading } = useHistory(8);
  const { program } = shop;

  const rules = [
    [tx('রিওয়ার্ডের জন্য', 'Stamps for a reward'), tx(`${n(shop.total)}টি স্ট্যাম্প`, `${shop.total} stamps`)],
    [tx('স্ট্যাম্প পাবেন', 'Earn a stamp'), tx(`প্রতি ৳${n(program.minPurchase)}+ কেনাকাটায়`, `Every ৳${program.minPurchase}+ purchase`)],
    [tx('দিনে সর্বোচ্চ', 'Daily limit'), program.dailyLimit === 0 ? tx('সীমা নেই', 'No limit') : tx(`${n(program.dailyLimit)}টি স্ট্যাম্প`, `${program.dailyLimit} stamp${program.dailyLimit > 1 ? 's' : ''}`)],
    [tx('স্ট্যাম্পের মেয়াদ', 'Stamps expire'), program.expiryDays === 0 ? tx('কখনো না', 'Never') : tx(`${n(program.expiryDays)} দিন`, `After ${program.expiryDays} days`)],
    [tx('কোথায় চলবে', 'Valid at'), tx('সব আউটলেটে', 'All outlets')],
  ];

  return (
    <>
      <Link href="/cards" className="inline-flex min-h-10 items-center gap-1.5 self-start text-[15px] font-bold">
        <ArrowLeft size={18} aria-hidden="true" />
        {tx('আমার কার্ডে ফিরুন', 'Back to my card')}
      </Link>
      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="flex min-w-0 flex-[3_1_340px] flex-col gap-[18px]">
          <LoyaltyCard shop={shop} collected={collected} fresh={fresh} memberName={me?.name ?? undefined} memberId={memberCode} qrValue={qr} />
          <Card>
            <CardTitle>{tx('রিওয়ার্ড অপশন', 'Reward options')}</CardTitle>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5">
              {shop.rewardItems.map((item, i) => (
                <div key={i} className="flex flex-col gap-2.5 rounded-[18px] p-4" style={{ background: TILE[i % 3].bg }}>
                  <span className="flex size-10 items-center justify-center rounded-[13px] text-navy" style={{ background: TILE[i % 3].chip }}>
                    <ItemIcon name={item.en} />
                  </span>
                  <span className="font-bold">{l(item)}</span>
                  <span className="text-[13px] text-muted">{tx(`${n(shop.total)}টি স্ট্যাম্প`, `${shop.total} stamps`)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="flex min-w-0 flex-[2_1_280px] flex-col gap-[18px]">
          <ShowQrButton />
          <Card>
            <CardTitle>{tx('কার্ডের নিয়ম', 'Card rules')}</CardTitle>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2.5 text-sm">
              {rules.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-right font-bold">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Link href="/outlets" className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 hover:bg-surface2">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-brand-soft text-brand-ink"><MapPin size={22} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{branches.length ? tx(`${n(branches.length)}টি আউটলেটেই চলবে`, `Valid at all ${branches.length} outlets`) : tx('সব আউটলেটে চলবে', 'Valid at all outlets')}</span>
              <span className="block text-sm text-muted">{tx('ঠিকানা ও দিকনির্দেশ দেখুন', 'See addresses and directions')}</span>
            </span>
            <ChevronRight size={20} className="text-muted" aria-hidden="true" />
          </Link>
          <Card>
            <CardTitle action={<Link href="/history" className="text-sm font-bold">{tx('সব দেখুন', 'See all')}</Link>}>{tx('এই কার্ডের ইতিহাস', 'This card’s history')}</CardTitle>
            {historyLoading ? (
              <PenguinLoader className="py-3" />
            ) : cardHistory.length === 0 ? (
              <p className="text-sm text-muted">{tx('প্রথম স্ট্যাম্প নিতে যেকোনো আউটলেটে QR দেখান।', 'Show your QR at any ChaJoy outlet to get your first stamp.')}</p>
            ) : (
              <ul>
                {cardHistory.map((h, i) => (
                  <li key={i} className="flex min-h-[52px] items-center gap-3 border-t border-line">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{l(h.detail)}</span>
                      <span className="block text-[13px] text-muted">{l(h.time)}</span>
                    </span>
                    <ActivityBadge item={h} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
