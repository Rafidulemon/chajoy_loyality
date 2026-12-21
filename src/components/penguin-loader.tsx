'use client';

import { BrandPenguin } from './brand';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

const SIZES = { sm: 44, md: 72, lg: 120 } as const;

/**
 * The ChaJoy loading spinner, drawn like the round badge: the penguin in its yellow sun, waddling, inside a lime ring
 * that spins. `lg` is for a whole screen, `md` for a section, `sm` for inline use. With reduced motion turned on the
 * global rule in globals.css stops both animations, so it shows the badge standing still.
 */
export function PenguinLoader({ size = 'md', label, className }: { size?: keyof typeof SIZES; label?: string; className?: string }) {
  const { tx } = useI18n();
  const px = SIZES[size];
  const text = label ?? tx('লোড হচ্ছে…', 'Loading…');
  const ring = size === 'sm' ? 3.5 : 3;

  return (
    <div role="status" aria-live="polite" aria-label={text} className={cn('flex flex-col items-center justify-center gap-3', className)}>
      <span aria-hidden="true" className="relative block" style={{ width: px, height: px }}>
        {/* Lime ring with a spinning arc, like the badge's green border. */}
        <svg viewBox="0 0 48 48" className="absolute inset-0 size-full animate-spin-ring">
          <circle cx="24" cy="24" r={24 - ring} fill="none" stroke="var(--brand-soft)" strokeWidth={ring * 2 - 1} />
          <circle cx="24" cy="24" r={24 - ring} fill="none" stroke="#97C334" strokeWidth={ring * 2 - 1} strokeLinecap="round" strokeDasharray="34 200" />
        </svg>
        {/* The yellow sun, with the penguin waddling on its shadow. */}
        <span className="absolute overflow-hidden rounded-full bg-[#F5D900]" style={{ inset: ring * (px / 48) * 2 }}>
          <span className="absolute bottom-[6%] left-1/2 h-[7%] w-[52%] -translate-x-1/2">
            <span className="block size-full animate-waddle-shadow rounded-[50%] bg-[#171717]" />
          </span>
          <span className="absolute inset-x-0 bottom-[8%] flex justify-center">
            <span className="block origin-bottom animate-waddle">
              <BrandPenguin size={Math.round(px * 0.7)} priority />
            </span>
          </span>
        </span>
      </span>
      {size !== 'sm' && <span className="text-sm font-semibold text-muted">{text}</span>}
    </div>
  );
}
