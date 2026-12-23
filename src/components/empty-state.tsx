import type { ReactNode } from 'react';
import { BrandPenguin } from './brand';
import { cn } from '@/lib/cn';

/** "Nothing here yet", said by the ChaJoy penguin. `plain` drops the dashed frame for use inside a card. */
export function EmptyState({ children, action, plain = false, size = 88, className }: { children: ReactNode; action?: ReactNode; plain?: boolean; size?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-3 text-center', plain ? 'py-3' : 'rounded-card border border-dashed border-line2 px-6 py-7', className)}>
      <BrandPenguin size={size} />
      <div className="max-w-[320px] text-[15px] text-muted">{children}</div>
      {action}
    </div>
  );
}
