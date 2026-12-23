'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Gift, Minus, Pencil, Plus, UserPlus, type LucideIcon } from 'lucide-react';
import { LoadError, RefreshButton, Skeleton } from '@/components/owner-feedback';
import { OwnerHeader } from '@/components/owner-header';
import { Button, Card, IconChip, Segmented, inputClass } from '@/components/ui';
import { actorRole, sentenceOf, useActivityLog, type ActivityKind, type ActivitySentence } from '@/lib/api/admin-activity';
import { useAdminStaff } from '@/lib/api/admin-config';
import { ROLE_TEXT, useAdminBranches, useCan, useOpensAnyCustomer } from '@/lib/api/admin-customers';
import { useSession } from '@/lib/api/session';
import { seesAllOutlets, type StaffRole } from '@/lib/domain/permissions';
import { clock, groupLabel } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

const TONE: Record<ActivitySentence['tone'], { chip: string; Icon: LucideIcon }> = {
  stamp: { chip: '#F5D900', Icon: Plus },
  undo: { chip: '#FFD0D6', Icon: Minus },
  reward: { chip: '#FF8A9A', Icon: Gift },
  join: { chip: '#C5E47D', Icon: UserPlus },
  change: { chip: '#97C334', Icon: Pencil },
};

/**
 * The activity log (MG-23): everything that happened at the counter and every change made in management, newest first, by day.
 * An admin sees all outlets and can pick one; a manager or branch owner sees their own outlets and their own changes. Whoever
 * manages staff can also pick one person.
 */
export default function ActivityPage() {
  const { tx, l, n } = useI18n();
  const can = useCan();
  const { staff: me } = useSession();
  const opensAnyCustomer = useOpensAnyCustomer();
  const managesStaff = can('staff.manage');
  const allOutlets = !!me && seesAllOutlets(me.role.toUpperCase() as StaffRole);
  const [kind, setKind] = useState<ActivityKind>('all');
  const [branch, setBranch] = useState('');
  const [staffId, setStaffId] = useState('');
  const { branches } = useAdminBranches();
  const { data: staffList } = useAdminStaff(managesStaff);
  const { items, error, loading, hasMore, loadingMore, loadMore, reload } = useActivityLog({ kind, branch, staff: staffId });

  const outlets = useMemo(() => (allOutlets ? branches : branches.filter((b) => me?.allowedBranchIds.includes(b.id))), [branches, allOutlets, me]);
  const now = Date.now();
  const rows = useMemo(() => items.map((i) => ({ i, s: sentenceOf(i), at: Date.parse(i.at) })), [items]);
  const select = `${inputClass.replace('w-full', '')} h-11 w-auto min-w-[180px] max-w-full`;

  return (
    <>
      <OwnerHeader
        title={tx('অ্যাক্টিভিটি লগ', 'Activity log')}
        subtitle={allOutlets ? tx('কাউন্টারে যা হয়েছে আর ম্যানেজমেন্টে যা বদলানো হয়েছে, নতুনটা আগে', 'What happened at the counter and what was changed in management, newest first') : tx('আপনার আউটলেটের কাজ আর আপনার করা পরিবর্তন', 'Work at your outlets and the changes you made')}
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented
          label={tx('কী দেখাবে', 'Show')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: tx('সব', 'All') },
            { value: 'counter', label: tx('কাউন্টার', 'Counter') },
            { value: 'changes', label: tx('পরিবর্তন', 'Changes') },
          ]}
        />
        {outlets.length > 1 && (
          <select aria-label={tx('আউটলেট', 'Outlet')} value={branch} onChange={(e) => setBranch(e.target.value)} className={select}>
            <option value="">{allOutlets ? tx('সব আউটলেট', 'All outlets') : tx('আমার সব আউটলেট', 'All my outlets')}</option>
            {outlets.map((b) => <option key={b.id} value={b.id}>{l(b.name)}</option>)}
          </select>
        )}
        {managesStaff && (staffList?.length ?? 0) > 0 && (
          <select aria-label={tx('স্টাফ', 'Staff')} value={staffId} onChange={(e) => setStaffId(e.target.value)} className={select}>
            <option value="">{tx('সব স্টাফ', 'All staff')}</option>
            {staffList!.map((s) => <option key={s.id} value={s.id}>{s.name} · {l(ROLE_TEXT[s.role])}</option>)}
          </select>
        )}
        <RefreshButton onRefresh={reload} data={loading ? undefined : items} busy={loading} className="ml-auto" />
      </div>

      <Card className="px-0 py-0">
        {error && !items.length ? (
          <LoadError error={error} onRetry={() => void reload()} className="m-5" />
        ) : loading ? (
          <ul aria-busy="true" role="status">
            <li className="sr-only">{tx('লোড হচ্ছে…', 'Loading…')}</li>
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <li key={k} className="flex items-center gap-3 border-b border-line px-5 py-3.5 last:border-b-0">
                <Skeleton className="size-10 shrink-0 rounded-[14px]" />
                <div className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-72 max-w-full" /><Skeleton className="h-3 w-40" /></div>
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-muted">{tx('এই ফিল্টারে কিছু নেই।', 'Nothing here for these filters.')}</p>
        ) : (
          <ul>
            {rows.map(({ i, s, at }, k) => {
              const group = groupLabel(at, now);
              const showGroup = k === 0 || groupLabel(rows[k - 1].at, now).en !== group.en;
              const { chip, Icon } = TONE[s.tone];
              const role = actorRole(i);
              const sentence = (
                <>
                  <span className="font-bold">{l(s.who)}</span> {l(s.what)}
                </>
              );
              return (
                <li key={i.id}>
                  {showGroup && <h2 className="border-b border-line bg-surface2 px-5 py-2 text-[13px] font-bold text-muted">{l(group)}</h2>}
                  <div className={cn('flex items-start gap-3 border-b border-line px-5 py-3')}>
                    <IconChip color={chip} size={38}><Icon size={18} aria-hidden="true" /></IconChip>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-snug">
                        {s.customerId && opensAnyCustomer ? <Link href={`/owner/customers/${s.customerId}`} className="hover:underline">{sentence}</Link> : sentence}
                      </p>
                      <p className="mt-0.5 text-[13px] text-muted">
                        {[role ? l(role) : null, i.branch ? l(i.branch) : null, l(clock(at))].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <span className={cn('mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold', i.source === 'counter' ? 'bg-tangerine-soft text-warn' : 'bg-brand-soft text-brand-ink')}>
                      {i.source === 'counter' ? tx('কাউন্টার', 'Counter') : tx('পরিবর্তন', 'Change')}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {hasMore && (
          <div className="flex justify-center p-4">
            <Button variant="secondary" size="sm" onClick={loadMore} disabled={loadingMore}>{loadingMore ? tx('লোড হচ্ছে…', 'Loading…') : tx('আরও দেখুন', 'Show older')}</Button>
          </div>
        )}
      </Card>
      {!loading && rows.length > 0 && <p className="text-center text-[13px] text-muted">{tx(`${n(rows.length)}টি দেখানো হচ্ছে`, `Showing ${rows.length}`)}</p>}
    </>
  );
}
