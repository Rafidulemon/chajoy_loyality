'use client';

import { Trophy } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { errorText } from '@/lib/api/messages';
import type { LeaderboardDto, LeaderboardRowDto } from '@/lib/contracts/game';
import { daysUntil } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { CoinIcon } from './penguin-run';

/** Gold, silver and bronze for the first three places. */
const MEDALS = ['#F5C518', '#C3CAD0', '#D9935A'];

/** Who collected the most coins in Penguin Run this week, with the customer's own place. This list starts again from 0 every Sunday. */
export function Leaderboard({ data, error, onRetry }: { data?: LeaderboardDto; error?: unknown; onRetry: () => void }) {
  const { tx, l, n } = useI18n();
  const left = data ? daysUntil(Date.parse(data.weekEnd)) : 0;
  const inTop = data?.top.some((r) => r.you) ?? false;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Trophy size={20} aria-hidden="true" className="shrink-0 text-brand-ink" />
          {tx('এই সপ্তাহের সেরা', 'Top scorers this week')}
        </h2>
        {data && (
          <span className="shrink-0 rounded-full bg-surface2 px-2.5 py-1 text-[12.5px] font-bold text-muted">
            {left <= 1 ? tx('আজই শেষ দিন', 'Last day') : tx(`${n(left)} দিন বাকি`, `${n(left)} days left`)}
          </span>
        )}
      </div>

      {error && !data ? (
        <div className="flex flex-col items-center gap-3 py-3 text-center">
          <p role="alert" className="text-[15px] font-semibold text-danger">{l(errorText(error))}</p>
          <Button variant="secondary" size="sm" onClick={onRetry}>{tx('আবার চেষ্টা করুন', 'Try again')}</Button>
        </div>
      ) : !data ? (
        <p role="status" className="py-4 text-center text-[15px] text-muted">{tx('তালিকা আনছি…', 'Getting the leaderboard…')}</p>
      ) : !data.top.length ? (
        <p className="rounded-2xl bg-surface2 px-4 py-5 text-center text-[15px] text-muted">{tx('এই সপ্তাহে এখনো কেউ খেলেননি। প্রথম স্থানটি আপনারই হোক!', 'Nobody has scored yet this week. First place is yours to take!')}</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {data.top.map((r) => <Row key={r.rank} row={r} />)}
          {!inTop && data.you.rank !== null && (
            <>
              <li aria-hidden="true" className="py-0.5 text-center font-bold leading-none text-muted">···</li>
              <Row row={{ rank: data.you.rank, name: null, coins: data.you.coins, you: true }} />
            </>
          )}
        </ol>
      )}

      {data && (
        <p className="text-[13px] text-muted">
          {data.top.length > 0 && data.you.rank === null && `${tx('রানে কয়েন তুললেই তালিকায় আপনার জায়গা হবে।', 'Collect coins in a run to get your place on the list.')} `}
          {tx('এই তালিকা প্রতি রবিবার আবার শূন্য থেকে শুরু হয়। আপনার জমানো কয়েন ঠিকই থাকে।', 'This list starts again from 0 each Sunday. The coins you have saved stay.')}
        </p>
      )}
    </Card>
  );
}

function Row({ row }: { row: LeaderboardRowDto }) {
  const { tx, n } = useI18n();
  const medal = MEDALS[row.rank - 1];
  return (
    <li className={cn('flex min-h-12 items-center gap-3 rounded-2xl px-3 py-1.5', row.you ? 'bg-brand-soft' : 'odd:bg-surface2')}>
      <span className={cn('flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1.5 font-display text-[16px] font-bold', medal ? 'text-[#171717]' : 'text-muted')} style={medal ? { background: medal } : undefined}>
        {n(row.rank)}
      </span>
      <span className={cn('min-w-0 flex-1 truncate text-[15.5px]', row.you ? 'font-bold text-brand-ink' : 'font-semibold')}>
        {row.you ? tx('আপনি', 'You') : (row.name ?? tx('ChaJoy বন্ধু', 'ChaJoy friend'))}
      </span>
      <span className="flex shrink-0 items-center gap-1.5 font-display text-[18px] font-bold tabular-nums"><CoinIcon size={17} />{n(row.coins)}</span>
    </li>
  );
}
