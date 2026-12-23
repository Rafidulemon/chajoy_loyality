'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { errorText, isSignedOut } from '@/lib/api/messages';
import { cn } from '@/lib/cn';
import { signInPath } from '@/lib/domain/url';
import { clock } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Button } from './ui';

/** A grey pulsing block for where data is still loading. Size it with `className`; it is rounded unless the class names its own radius. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse bg-line', !className?.includes('rounded') && 'rounded-xl', className)} />;
}

/** The look of a small secondary button, for a plain link that has to be an <a> (a file download, a sign-in page in a new tab). */
export const linkButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-line2 bg-surface px-4 text-[15px] font-bold text-ink transition hover:bg-surface2 active:translate-y-px';

/**
 * A failed request: what went wrong in both languages (never the server's own text), with a button to try again.
 * When the session has ended, trying again cannot work, so it offers the sign-in page in a new tab instead: whatever was typed
 * here stays on this page, and once signed in over there, the same button can be pressed again.
 */
export function LoadError({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const { tx, l } = useI18n();
  const path = usePathname();
  return (
    <div role="alert" className={cn('flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-danger', className)}>
      <p className="min-w-0 flex-1 text-[15px] font-bold">{l(errorText(error))}</p>
      {isSignedOut(error) ? (
        <a href={`${signInPath(path)}?next=${encodeURIComponent(path)}`} target="_blank" rel="noreferrer" className={linkButtonClass}>
          {tx('লগইন করুন', 'Sign in')}
        </a>
      ) : (
        onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {tx('আবার চেষ্টা করুন', 'Try again')}
          </Button>
        )
      )}
    </div>
  );
}

/**
 * "Updated 11:00 AM [Refresh]": management screens never reload on their own, so this is how someone gets the latest. `data`
 * is what the screen shows (undefined until the first load); each time it arrives the time moves on. `busy` is true while
 * the screen is already loading something (another filter, say). The button waits for `onRefresh` to finish.
 */
export function RefreshButton({ onRefresh, data, busy = false, className }: { onRefresh: () => Promise<unknown>; data: unknown; busy?: boolean; className?: string }) {
  const { tx, l } = useI18n();
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (data !== undefined && !busy) setUpdatedAt(Date.now());
  }, [data, busy]);
  const working = busy || asked;
  const refresh = () => {
    setAsked(true);
    void onRefresh().finally(() => {
      setAsked(false);
      setUpdatedAt(Date.now());
    });
  };
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <span role="status" className="text-[13px] font-semibold text-muted">
        {working ? tx('আপডেট হচ্ছে…', 'Updating…') : updatedAt ? tx(`আপডেট: ${l(clock(updatedAt))}`, `Updated ${l(clock(updatedAt))}`) : ''}
      </span>
      <button
        type="button"
        onClick={refresh}
        disabled={working}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line2 bg-surface px-3.5 text-[14px] font-semibold text-ink hover:bg-surface2 disabled:cursor-wait disabled:opacity-70"
      >
        <RefreshCw size={17} strokeWidth={2.2} aria-hidden="true" className={cn(working && 'animate-spin')} />
        {tx('রিফ্রেশ', 'Refresh')}
      </button>
    </div>
  );
}
