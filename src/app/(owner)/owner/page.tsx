'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Download, History, MapPin, MessageSquare, Minus, MoreHorizontal, Printer, ScanLine, Tag, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { ColumnChart, RankBars, Sparkline, TableView, type Column } from '@/components/charts';
import { LoadError, RefreshButton, Skeleton } from '@/components/owner-feedback';
import { OwnerHeader } from '@/components/owner-header';
import { Badge, ButtonLink, Card, CardTitle, IconChip, Segmented, inputClass, type Tone } from '@/components/ui';
import { adminCustomersExportHref, dayOf, useAdminBranches, useAdminDashboard, useCan, useOpensAnyCustomer, weekdayOf } from '@/lib/api/admin-customers';
import { toFeedLine } from '@/lib/api/adapters';
import { useProgram } from '@/lib/api/program';
import { useSession } from '@/lib/api/session';
import type { DashboardDays, DashboardDto } from '@/lib/contracts/admin';
import type { ActivityType } from '@/lib/data';
import { seesAllOutlets, type Permission, type StaffRole } from '@/lib/domain/permissions';
import { avatarColor, initialOf } from '@/lib/format';
import { hour12 } from '@/lib/hours';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { REWARD_ITEMS } from '@/lib/program';

const ACTIVITY_TONE: Record<ActivityType, Tone> = { stamp: 'brand', reward: 'rose', join: 'brand' };
const t = (bn: string, en: string): Text => ({ bn, en });

/** The colour a reward item already has in the program catalogue (its chip), so a bar matches the item it stands for. */
const rewardColor = (id: string) => REWARD_ITEMS.find((i) => i.id === id)?.chip ?? 'var(--brand)';

/** The four daily series the trend chart can show, one at a time (one axis, one unit). */
type Metric = 'visits' | 'stamps' | 'rewards' | 'newCustomers';
const METRIC: Record<Metric, { label: Text; unit: Text }> = {
  visits: { label: t('ভিজিট', 'Visits'), unit: t('ভিজিট', 'visits') },
  stamps: { label: t('স্ট্যাম্প', 'Stamps'), unit: t('স্ট্যাম্প', 'stamps') },
  rewards: { label: t('রিওয়ার্ড', 'Rewards'), unit: t('রিওয়ার্ড', 'rewards') },
  newCustomers: { label: t('নতুন গ্রাহক', 'New customers'), unit: t('নতুন গ্রাহক', 'new customers') },
};
/** Bangladesh's week, Saturday first. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];
const WEEKDAY: Text[] = [t('রবি', 'Sun'), t('সোম', 'Mon'), t('মঙ্গল', 'Tue'), t('বুধ', 'Wed'), t('বৃহঃ', 'Thu'), t('শুক্র', 'Fri'), t('শনি', 'Sat')];

type Trend = { pill: string; tone: 'up' | 'down' | 'flat' | 'new'; label: string };

/**
 * The change against the same length of time just before: a small pill ("+12%", "−40%", "New") and, under the number, what
 * it is compared with ("vs 110 in the previous 30 days"), so a fall to zero reads as a fact, not an alarm. Up is good for
 * every figure here.
 */
function useTrend(days: number) {
  const { tx, n } = useI18n();
  return (cur: number, prev: number): Trend => {
    const label = tx(`আগের ${n(days)} দিনে ${n(prev)}`, `vs ${n(prev)} in the previous ${days} days`);
    if (prev === 0) return cur === 0 ? { pill: '0%', tone: 'flat', label } : { pill: tx('নতুন', 'New'), tone: 'new', label };
    const pct = Math.round(((cur - prev) / prev) * 100);
    if (pct === 0) return { pill: '0%', tone: 'flat', label };
    return { pill: `${pct > 0 ? '+' : '−'}${n(Math.abs(pct))}%`, tone: pct > 0 ? 'up' : 'down', label };
  };
}

const PILL: Record<Trend['tone'], { cls: string; Icon: LucideIcon }> = {
  up: { cls: 'bg-brand-soft text-brand-ink', Icon: ArrowUpRight },
  new: { cls: 'bg-brand-soft text-brand-ink', Icon: ArrowUpRight },
  down: { cls: 'bg-danger-soft text-danger', Icon: ArrowDownRight },
  flat: { cls: 'bg-surface2 text-muted', Icon: Minus },
};

function DashboardSkeleton() {
  const { tx } = useI18n();
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-[22px]">
      <span className="sr-only">{tx('লোড হচ্ছে…', 'Loading…')}</span>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[150px] rounded-card" />)}
      </div>
      <div className="flex flex-wrap gap-4">
        <Skeleton className="h-[340px] min-w-0 flex-[999_1_440px] rounded-card" />
        <Skeleton className="h-[340px] min-w-0 flex-[1_1_300px] rounded-card" />
      </div>
      <Skeleton className="h-[300px] rounded-card" />
    </div>
  );
}

type Action = { href: string; label: string; Icon: LucideIcon; show: Permission; newTab?: boolean; download?: boolean };

/**
 * The quick ways into the most common jobs: one primary action, a few everyday ones, and the rest under "More". Each shows
 * only to people who may do it. Compact, single-line buttons that wrap tidily on narrow screens.
 */
function QuickActions() {
  const { tx } = useI18n();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  // The one thing to do most: adding a customer, or for a branch owner (whose customers are added at the counter) a cashier.
  const primary: Action = can('customers.edit')
    ? { href: '/owner/customers?add=1', label: tx('গ্রাহক যোগ করুন', 'Add customer'), Icon: UserPlus, show: 'customers.edit' }
    : { href: '/owner/staff?add=1', label: tx('ক্যাশিয়ার যোগ করুন', 'Add cashier'), Icon: UserPlus, show: 'staff.manage' };
  const everyday: Action[] = [
    { href: '/owner/outlets?add=1', label: tx('আউটলেট যোগ করুন', 'Add outlet'), Icon: MapPin, show: 'outlets.manage' },
    { href: '/owner/offers?add=1', label: tx('নতুন অফার', 'New offer'), Icon: Tag, show: 'offers.manage' },
    { href: '/owner/sms', label: tx('SMS পাঠান', 'Send SMS'), Icon: MessageSquare, show: 'sms.send' },
    { href: '/standee?size=a5', label: tx('QR পোস্টার', 'QR poster'), Icon: Printer, show: 'company.view', newTab: true },
  ].filter((a) => can(a.show as Permission)) as Action[];
  const more: Action[] = [
    { href: '/cashier/scan', label: tx('কাউন্টারে স্ক্যান', 'Scan at counter'), Icon: ScanLine, show: 'counter.work' },
    { href: '/owner/staff?add=1', label: tx('স্টাফ যোগ করুন', 'Add staff'), Icon: Users, show: 'staff.manage' },
    { href: adminCustomersExportHref({ segment: 'all', q: '' }), label: tx('গ্রাহক তালিকা ডাউনলোড (CSV)', 'Download customers (CSV)'), Icon: Download, show: 'customers.export', download: true },
    { href: '/owner/activity', label: tx('অ্যাক্টিভিটি লগ', 'Activity log'), Icon: History, show: 'audit.view' },
  ].filter((a) => can(a.show as Permission) && a.href !== primary.href) as Action[];

  const link = (a: Action, cls: string, onClick?: () => void) => {
    const body = (
      <>
        <a.Icon size={17} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
        <span className="whitespace-nowrap">{a.label}</span>
      </>
    );
    return a.download || a.newTab ? (
      <a key={a.href} href={a.href} onClick={onClick} className={cls} {...(a.newTab ? { target: '_blank', rel: 'noreferrer' } : {})}>{body}</a>
    ) : (
      <Link key={a.href} href={a.href} onClick={onClick} className={cls}>{body}</Link>
    );
  };
  const secondary = 'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-line2 bg-surface px-3.5 text-[14px] font-semibold text-ink hover:bg-surface2';

  return (
    <nav aria-label={tx('দ্রুত কাজ', 'Quick actions')} className="flex flex-wrap items-center gap-2">
      {can(primary.show) && link(primary, 'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-brand px-4 text-[14px] font-bold text-brand-on shadow-[0_2px_0_var(--brand-dark)] hover:brightness-105')}
      {everyday.map((a) => link(a, secondary))}
      {more.length > 0 && (
        <div ref={menuRef} className="relative shrink-0">
          <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={secondary}>
            <MoreHorizontal size={17} strokeWidth={2.2} aria-hidden="true" />
            {tx('আরও', 'More')}
          </button>
        </div>
      )}
      {open && (
        <MoreMenu anchor={menuRef} onClose={() => setOpen(false)}>
          {more.map((a) => link(a, 'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[14px] font-semibold text-ink hover:bg-surface2', () => setOpen(false)))}
        </MoreMenu>
      )}
    </nav>
  );
}

/** The "More" list, placed under its button with fixed positioning so no card can clip it. */
function MoreMenu({ anchor, onClose, children }: { anchor: React.RefObject<HTMLDivElement | null>; onClose: () => void; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return onClose();
      setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 248)) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, onClose]);
  if (!pos) return null;
  return (
    <div role="menu" className="fixed z-40 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-[0_12px_32px_rgba(23,23,23,0.16)]" style={pos} onPointerDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/**
 * One headline figure: what it is, the number, how it moved against the previous period, and a quiet trend line when there
 * is something to draw. Every card has the same surface and the same rows, so they line up.
 */
function StatCard({ label, value, trend, note, spark, className }: { label: string; value: ReactNode; trend?: Trend; note?: string; spark?: number[]; className?: string }) {
  const pill = trend ? PILL[trend.tone] : null;
  const hasSpark = !!spark && spark.some((v) => v > 0);
  return (
    <div className={cn('flex min-w-0 flex-col rounded-card border border-line bg-surface p-4', className)}>
      <span className="text-[13.5px] font-semibold leading-snug text-muted">{label}</span>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-display text-[30px] font-bold leading-none">{value}</span>
        {trend && pill && (
          <span className={cn('inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[12px] font-bold', pill.cls)}>
            <pill.Icon size={13} strokeWidth={2.6} aria-hidden="true" />
            {trend.pill}
          </span>
        )}
      </div>
      <p className="mt-1.5 min-h-[18px] text-[12.5px] leading-snug text-muted">{note ?? trend?.label}</p>
      {/* Same height whether or not there is a line, so the cards stay level. */}
      <div className="mt-auto h-7 pt-1">{hasSpark && <Sparkline values={spark!} className="text-ink" />}</div>
    </div>
  );
}

/** A customer's name in a list: a link to their page for those who may open anyone's, plain otherwise. */
function CustomerLink({ id, link, className, children }: { id: string; link: boolean; className: string; children: ReactNode }) {
  return link ? <Link href={`/owner/customers/${id}`} className={className}>{children}</Link> : <div className={className}>{children}</div>;
}

function Overview({ d, canEditProgram, onPickOutlet }: { d: DashboardDto; canEditProgram: boolean; onPickOutlet: (id: string) => void }) {
  const { tx, l, n } = useI18n();
  const can = useCan();
  const opensAnyCustomer = useOpensAnyCustomer();
  const shop = useProgram();
  const { program } = shop;
  const compare = useTrend(d.days);
  const tt = d.totals;
  const [metric, setMetric] = useState<Metric>('visits');
  const [outletMetric, setOutletMetric] = useState<Metric>('visits');
  const [allOutlets, setAllOutlets] = useState(false);
  const period = tx(`গত ${n(d.days)} দিন`, `Last ${d.days} days`);

  const feed = useMemo(() => {
    const now = Date.now();
    return d.recent.map((f) => ({ f, line: toFeedLine(f, now) }));
  }, [d.recent]);

  const trend: Column[] = d.daily.map((row) => ({
    key: row.day,
    axis: d.days === 7 ? weekdayOf(row.day) : dayOf(row.day),
    title: { bn: `${weekdayOf(row.day).bn}, ${dayOf(row.day).bn}`, en: `${weekdayOf(row.day).en}, ${dayOf(row.day).en}` },
    value: row[metric],
  }));

  // Opening hours sit in the evening; show 8 AM to midnight, wider only if something happened outside it.
  const busy = d.hours.filter((h) => h.count > 0).map((h) => h.hour);
  const from = Math.min(8, ...busy);
  const to = Math.max(23, ...busy);
  const hours: Column[] = d.hours.slice(from, to + 1).map((h) => ({
    key: String(h.hour),
    axis: { bn: n(hour12(h.hour * 60)), en: hour12(h.hour * 60) },
    title: { bn: `${n(hour12(h.hour * 60))} – ${n(hour12(((h.hour + 1) % 24) * 60))}`, en: `${hour12(h.hour * 60)} – ${hour12(((h.hour + 1) % 24) * 60)}` },
    value: h.count,
  }));
  const weekdays: Column[] = WEEK.map((w) => ({ key: String(w), axis: WEEKDAY[w], title: WEEKDAY[w], value: d.weekdays.find((x) => x.weekday === w)?.visits ?? 0 }));

  const ranked = [...d.outlets].sort((a, b) => b[outletMetric] - a[outletMetric]);
  const rankedShown = allOutlets ? ranked : ranked.slice(0, 10);
  const topReward = Math.max(1, ...d.popularRewards.map((r) => r.count));
  const sms = d.sms;
  const smsPool = sms.balance + sms.usedThisMonth;
  const metricTabs = (Object.keys(METRIC) as Metric[]).map((m) => ({ value: m, label: l(METRIC[m].label) }));

  return (
    <>
      <section aria-label={tx('মূল পরিসংখ্যান', 'Key numbers')} className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <StatCard label={tx('ভিজিট', 'Visits')} value={n(tt.visits)} trend={compare(tt.visits, tt.visitsPrevious)} spark={d.daily.map((x) => x.visits)} />
        <StatCard label={tx('দেওয়া স্ট্যাম্প', 'Stamps given')} value={n(tt.stamps)} trend={compare(tt.stamps, tt.stampsPrevious)} spark={d.daily.map((x) => x.stamps)} />
        <StatCard label={tx('রিডিম হওয়া রিওয়ার্ড', 'Rewards redeemed')} value={n(tt.rewardsRedeemed)} trend={compare(tt.rewardsRedeemed, tt.rewardsPrevious)} spark={d.daily.map((x) => x.rewards)} />
        <StatCard
          label={tx('নতুন গ্রাহক', 'New customers')}
          value={n(tt.newCustomers)}
          trend={compare(tt.newCustomers, tt.newCustomersPrevious)}
          spark={d.daily.map((x) => x.newCustomers)}
        />
        <StatCard
          className="col-span-2 md:col-span-1"
          label={tx('ফিরে আসার হার', 'Return rate')}
          value={tt.activeMembers === 0 ? <span className="text-[20px] text-muted">{tx('এখনো নেই', 'No visits yet')}</span> : `${n(Math.round(tt.returnRate * 100))}%`}
          note={
            tt.activeMembers === 0
              ? tx('এই সময়ে কেউ আসেননি', 'Nobody visited in this period')
              : tx(`${n(tt.activeMembers)} জন সক্রিয় সদস্যের মধ্যে ${n(Math.round(tt.returnRate * tt.activeMembers))} জন ২+ বার এসেছেন`, `${n(Math.round(tt.returnRate * tt.activeMembers))} of ${n(tt.activeMembers)} active members came 2+ times`)
          }
        />
      </section>
      <p className="-mt-2 text-[12.5px] text-muted">
        {d.branchIds && d.branchIds.length === 1
          ? tx(`এই আউটলেটে যোগ দেওয়া গ্রাহক: ${n(tt.customers)}`, `Customers who joined at this outlet: ${n(tt.customers)}`)
          : tx(`মোট সদস্য: ${n(tt.customers)}`, `Members in total: ${n(tt.customers)}`)}
      </p>

      <div className="flex flex-wrap gap-4">
        <Card className="min-w-0 flex-[999_1_440px]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">{tx('দিনে দিনে', 'Day by day')}</h2>
              <p className="text-[13px] text-muted">{period}</p>
            </div>
            <Segmented label={tx('কী দেখাবে', 'Show')} value={metric} onChange={setMetric} options={metricTabs} />
          </div>
          <ColumnChart data={trend} label={`${l(METRIC[metric].label)} · ${period}`} unit={METRIC[metric].unit} labelEvery={d.days === 7 ? 1 : d.days === 30 ? 5 : 15} height={210} />
        </Card>

        <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{tx('চলমান প্রোগ্রাম', 'Active program')}</h2><Badge tone="brand">{tx('চালু', 'Live')}</Badge></div>
          <div className="relative overflow-hidden rounded-[18px] p-4" style={{ background: shop.color, color: shop.fg }}>
            <span aria-hidden="true" className="absolute -right-8 -top-8 size-[100px] rounded-full" style={{ background: shop.deco1 }} />
            <p className="relative pr-12 font-display text-lg font-bold">{tx(`${n(shop.total)}টি স্ট্যাম্প = ${shop.reward.bn}`, `${shop.total} stamps = ${shop.reward.en}`)}</p>
            <div className="relative mt-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.min(shop.total, 10)}, minmax(0, 1fr))` }}>
              {Array.from({ length: shop.total }, (_, i) => {
                const last = i === shop.total - 1;
                // The card's shape only: empty slots and the reward, not a made-up customer's progress.
                return <span key={i} className={`aspect-square rounded-full ${last ? 'bg-white' : 'border-2 border-dashed'}`} style={!last ? { borderColor: shop.dash } : undefined} />;
              })}
            </div>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">{tx('ন্যূনতম কেনাকাটা', 'Minimum purchase')}</dt><dd className="text-right font-bold">৳{n(program.minPurchase)}</dd>
            <dt className="text-muted">{tx('প্রতি দিনে', 'Per day')}</dt><dd className="text-right font-bold">{program.dailyLimit === 0 ? tx('সীমা নেই', 'No limit') : tx(`সর্বোচ্চ ${n(program.dailyLimit)}টি স্ট্যাম্প`, `Max ${program.dailyLimit} stamp${program.dailyLimit > 1 ? 's' : ''}`)}</dd>
            <dt className="text-muted">{tx('স্ট্যাম্পের মেয়াদ', 'Stamp expiry')}</dt><dd className="text-right font-bold">{program.expiryDays === 0 ? tx('কখনো না', 'Never') : tx(`${n(program.expiryDays)} দিন`, `${program.expiryDays} days`)}</dd>
            <dt className="text-muted">{tx('সক্রিয় সদস্য', 'Active members')}</dt><dd className="text-right font-bold">{n(tt.activeMembers)}</dd>
          </dl>
          {can('company.view') && <ButtonLink href="/owner/program" variant="secondary" size="sm" className="mt-auto">{canEditProgram ? tx('প্রোগ্রাম এডিট করুন', 'Edit program') : tx('প্রোগ্রাম দেখুন', 'View program')}</ButtonLink>}
        </Card>
      </div>

      <div className="flex flex-wrap gap-4">
        <Card className="min-w-0 flex-[3_1_420px]">
          <h2 className="text-lg font-bold">{tx('কোন সময়ে সবচেয়ে ব্যস্ত', 'Busiest hours')}</h2>
          <p className="mb-4 text-[13px] text-muted">{tx(`কাউন্টারে স্ট্যাম্প ও রিওয়ার্ড, ঘণ্টা অনুযায়ী · ${period}`, `Stamps and rewards at the counter, by hour · ${period}`)}</p>
          <ColumnChart data={hours} label={tx('ঘণ্টা অনুযায়ী কাউন্টারের কাজ', 'Counter work by hour')} unit={t('বার', 'times')} labelEvery={3} height={170} />
        </Card>
        <Card className="min-w-0 flex-[2_1_300px]">
          <h2 className="text-lg font-bold">{tx('সপ্তাহের কোন দিন', 'Busiest days of the week')}</h2>
          <p className="mb-4 text-[13px] text-muted">{tx(`বার অনুযায়ী ভিজিট · ${period}`, `Visits by weekday · ${period}`)}</p>
          <ColumnChart data={weekdays} label={tx('বার অনুযায়ী ভিজিট', 'Visits by weekday')} unit={METRIC.visits.unit} height={170} />
        </Card>
      </div>

      {d.outlets.length > 1 && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">{tx('আউটলেট তুলনা', 'Outlets compared')}</h2>
              <p className="text-[13px] text-muted">{tx(`${period} · কোনো আউটলেটে চাপলে শুধু তার হিসাব দেখাবে`, `${period} · Pick an outlet to see only its figures`)}</p>
            </div>
            <Segmented label={tx('কী দিয়ে সাজাবে', 'Rank by')} value={outletMetric} onChange={setOutletMetric} options={metricTabs} />
          </div>
          <RankBars
            rows={rankedShown.map((o) => ({ id: o.id, name: o.name, value: o[outletMetric], chip: o.chip }))}
            unit={METRIC[outletMetric].unit}
            onPick={onPickOutlet}
            pickLabel={(name) => tx(`শুধু ${name}-এর হিসাব দেখুন`, `Show only ${name}`)}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {ranked.length > 10 && (
              <button type="button" onClick={() => setAllOutlets((v) => !v)} className="min-h-9 text-[13px] font-bold underline underline-offset-4">
                {allOutlets ? tx('প্রথম ১০টি দেখুন', 'Show the top 10') : tx(`সব ${n(ranked.length)}টি দেখুন`, `Show all ${ranked.length}`)}
              </button>
            )}
            <div className="min-w-0 flex-1">
              <TableView
                caption={tx('আউটলেট তুলনা', 'Outlets compared')}
                head={[tx('আউটলেট', 'Outlet'), `${l(METRIC.visits.label)} · ${l(METRIC.stamps.label)} · ${l(METRIC.rewards.label)} · ${l(METRIC.newCustomers.label)}`]}
                rows={ranked.map((o) => [l(o.name), `${n(o.visits)} · ${n(o.stamps)} · ${n(o.rewards)} · ${n(o.newCustomers)}`])}
              />
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-4">
        <Card className="min-w-0 flex-[999_1_440px]">
          <CardTitle action={can('audit.view') && <Link href="/owner/activity" className="text-sm font-bold">{tx('সব দেখুন', 'See all')}</Link>}>{tx('সাম্প্রতিক কার্যকলাপ', 'Recent activity')}</CardTitle>
          {feed.length === 0 ? (
            <p className="py-8 text-center text-muted">{tx(`${period}-এ কোনো কার্যকলাপ নেই।`, `No activity in the ${period.toLowerCase()}.`)}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-muted">
                    <th className="border-b border-line px-2 py-2.5 font-semibold">{tx('গ্রাহক', 'Customer')}</th>
                    <th className="border-b border-line px-2 py-2.5 font-semibold">{tx('কার্যকলাপ', 'Activity')}</th>
                    <th className="border-b border-line px-2 py-2.5 font-semibold">{tx('স্টাফ', 'Staff')}</th>
                    <th className="border-b border-line px-2 py-2.5 text-right font-semibold">{tx('সময়', 'Time')}</th>
                  </tr>
                </thead>
                <tbody>
                  {feed.map(({ f, line }) => (
                    <tr key={line.id}>
                      <td className="border-b border-line px-2 py-3">
                        <CustomerLink id={line.customerId} link={opensAnyCustomer} className="flex items-center gap-2.5 text-ink">
                          <IconChip color={avatarColor(line.customerId)} size={34} className="rounded-xl">{l(initialOf(f.customer.name))}</IconChip>
                          <span className="min-w-0">
                            <span className="block font-bold">{l(line.customerName)}</span>
                            {f.branch && <span className="block text-[13px] text-muted">{l(f.branch)}</span>}
                          </span>
                        </CustomerLink>
                      </td>
                      <td className="border-b border-line px-2 py-3"><Badge wrap tone={ACTIVITY_TONE[line.type]}>{l(line.action)}</Badge></td>
                      <td className="border-b border-line px-2 py-3">{l(line.staff)}</td>
                      <td className="whitespace-nowrap border-b border-line px-2 py-3 text-right text-muted">{l(line.time)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <Card className="flex flex-col gap-3.5">
            <div><h2 className="text-lg font-bold">{tx('জনপ্রিয় রিওয়ার্ড', 'Popular rewards')}</h2><p className="text-[13px] text-muted">{tx(`গ্রাহকরা কোন ফ্রি আইটেম বেছে নেন · ${period}`, `Which free items customers choose · ${period}`)}</p></div>
            {d.popularRewards.length === 0 ? (
              <p className="text-sm text-muted">{tx('এই সময়ে কোনো রিওয়ার্ড নেওয়া হয়নি।', 'No rewards were redeemed in this period.')}</p>
            ) : (
              d.popularRewards.map((r) => (
                <div key={r.id} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-2 text-sm"><span className="font-bold">{l(r.name)}</span><span className="font-semibold text-muted">{tx(`${n(r.count)} বার`, `${n(r.count)} ${r.count === 1 ? 'time' : 'times'}`)}</span></div>
                  <div className="h-3 overflow-hidden rounded-full bg-surface2"><div className="h-3 rounded-full" style={{ width: `${(r.count / topReward) * 100}%`, background: rewardColor(r.id) }} /></div>
                </div>
              ))
            )}
          </Card>
          <Card className="flex flex-col gap-3">
            <div><h2 className="text-lg font-bold">{tx('সেরা গ্রাহক', 'Top customers')}</h2><p className="text-[13px] text-muted">{tx(`সবচেয়ে বেশি ভিজিট · ${period}`, `Most visits · ${period}`)}</p></div>
            {d.topCustomers.length === 0 && <p className="text-sm text-muted">{tx('এই সময়ে কোনো ভিজিট নেই।', 'No visits in this period.')}</p>}
            {d.topCustomers.map((c, i) => (
              <CustomerLink key={c.id} id={c.id} link={opensAnyCustomer} className="flex items-center gap-3 text-ink">
                <IconChip color={avatarColor(c.id)} size={42}>{l(initialOf(c.name))}</IconChip>
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{c.name ?? tx('গ্রাহক', 'Customer')}</span><span className="block text-[13px] text-muted">{tx(`${n(c.visits)} ভিজিট`, `${n(c.visits)} ${c.visits === 1 ? 'visit' : 'visits'}`)}</span></span>
                <span className="font-display text-xl font-extrabold text-muted">#{n(i + 1)}</span>
              </CustomerLink>
            ))}
          </Card>
          {can('offers.manage') && <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{tx('অফার', 'Offers')}</h2><Link href="/owner/offers" className="text-sm font-bold">{tx('পরিচালনা', 'Manage')}</Link></div>
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-brand text-brand-on"><Tag size={22} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{tx(`${n(d.offers.live)}টি অফার চালু`, `${n(d.offers.live)} live offer${d.offers.live === 1 ? '' : 's'}`)}</span>
                <span className="block text-[13px] text-muted">
                  {tx(`এ পর্যন্ত ${n(d.offers.claims)}টি নেওয়া হয়েছে`, `${n(d.offers.claims)} claimed so far`)}
                  {d.offers.paused > 0 && tx(` · ${n(d.offers.paused)}টি বন্ধ রাখা`, ` · ${n(d.offers.paused)} paused`)}
                </span>
              </span>
            </div>
          </Card>}
          {can('sms.send') && <section aria-label={tx('SMS ব্যবহার', 'SMS usage')} className="flex flex-col gap-2.5 rounded-card border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between gap-2"><h2 className="text-lg font-bold">{tx('SMS ব্যবহার', 'SMS usage')}</h2><span className="font-extrabold">{tx(`${n(sms.balance)}টি বাকি`, `${n(sms.balance)} left`)}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-brand-soft"><div className="h-2 rounded-full bg-brand-dark" style={{ width: `${smsPool > 0 ? (sms.usedThisMonth / smsPool) * 100 : 0}%` }} /></div>
            <p className="text-[13px] text-muted">{tx(`এই মাসে ${n(sms.usedThisMonth)}টি SMS ব্যবহার হয়েছে`, `${n(sms.usedThisMonth)} SMS used this month`)}</p>
          </section>}
        </div>
      </div>
    </>
  );
}

export default function DashboardPage() {
  const { tx, l, n } = useI18n();
  const { staff } = useSession();
  const can = useCan();
  const allOutlets = !!staff && seesAllOutlets(staff.role.toUpperCase() as StaffRole);
  const [branch, setBranch] = useState('');
  const [days, setDays] = useState<DashboardDays>(30);
  const { dashboard, error, refreshing, reload } = useAdminDashboard({ branch, days });
  const { branches } = useAdminBranches();
  // The outlets this person may look at: all of them for an admin, their own for a manager or branch owner.
  const outlets = useMemo(() => (allOutlets ? branches.filter((b) => b.active) : branches.filter((b) => staff?.allowedBranchIds.includes(b.id))), [branches, allOutlets, staff]);
  const picked = outlets.find((b) => b.id === branch);

  const scope = picked
    ? l(picked.name)
    : allOutlets
      ? outlets.length > 0
        ? tx(`সব ${n(outlets.length)}টি আউটলেট`, `All ${outlets.length} outlets`)
        : tx('সব আউটলেট', 'All outlets')
      : outlets.length === 1
        ? l(outlets[0].name)
        : tx('আপনার আউটলেট', 'Your outlets');

  const pickOutlet = (id: string) => {
    setBranch(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <OwnerHeader
        title={staff ? tx(`স্বাগতম, ${staff.name.split(' ')[0]}`, `Welcome, ${staff.name.split(' ')[0]}`) : tx('স্বাগতম', 'Welcome')}
        subtitle={`${scope} · ${tx(`গত ${n(days)} দিন`, `Last ${days} days`)}`}
      />

      {/* One row of filters above everything they scope. */}
      <div className="flex flex-wrap items-center gap-2.5">
        {outlets.length > 1 && (
          <select aria-label={tx('আউটলেট', 'Outlet')} value={branch} onChange={(e) => setBranch(e.target.value)} className={`${inputClass.replace('w-full', '')} h-11 w-auto min-w-[200px] max-w-full`}>
            <option value="">{allOutlets ? tx('সব আউটলেট', 'All outlets') : tx('আমার সব আউটলেট', 'All my outlets')}</option>
            {outlets.map((b) => <option key={b.id} value={b.id}>{l(b.name)}</option>)}
          </select>
        )}
        <Segmented
          label={tx('সময়', 'Period')}
          value={String(days) as '7' | '30' | '90'}
          onChange={(v) => setDays(Number(v) as DashboardDays)}
          options={[
            { value: '7', label: tx('৭ দিন', '7 days') },
            { value: '30', label: tx('৩০ দিন', '30 days') },
            { value: '90', label: tx('৯০ দিন', '90 days') },
          ]}
        />
        {branch && (
          <button type="button" onClick={() => setBranch('')} className="min-h-11 text-sm font-bold underline underline-offset-4">{tx('সব আউটলেট দেখুন', 'Back to all outlets')}</button>
        )}
        <RefreshButton onRefresh={reload} data={dashboard} busy={refreshing} className="ml-auto" />
      </div>

      <QuickActions />

      {dashboard ? (
        // While another outlet or period loads, the previous figures stay, dimmed, so nothing jumps.
        <div className={cn('flex flex-col gap-[18px] transition-opacity', refreshing && 'opacity-60')}>
          <Overview d={dashboard} canEditProgram={can('program.edit')} onPickOutlet={pickOutlet} />
        </div>
      ) : error ? (
        <LoadError error={error} onRetry={() => void reload()} />
      ) : (
        <DashboardSkeleton />
      )}
    </>
  );
}
