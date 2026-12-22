'use client';

import { BrandPenguin } from './brand';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';

export type PosterAdView = { title: Text; body: Text; bg: string; fg: string; imageUrl: string | null };

/**
 * A poster ad as customers see it inside an outlet in Penguin Run, and as management previews it: a portrait poster on
 * the ad's colour, never cropped. An ad without a picture falls back to a designed card with its headline and text.
 * The headline is the poster's description for screen readers.
 */
export function PosterAd({ ad, className }: { ad: PosterAdView; className?: string }) {
  const { l } = useI18n();
  const body = l(ad.body).trim();
  return (
    <div className={cn('relative aspect-[9/16] w-full overflow-hidden rounded-[20px]', className)} style={{ background: ad.bg, color: ad.fg }}>
      {ad.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded poster (or a data URL while editing), not a static asset
        <img src={ad.imageUrl} alt={l(ad.title)} className="absolute inset-0 h-full w-full object-contain" draggable={false} />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <BrandPenguin size={110} />
          <p className="font-display text-[clamp(22px,7cqw,34px)] font-bold leading-tight">{l(ad.title)}</p>
          {body && <p className="text-[15px] font-semibold leading-snug opacity-85">{body}</p>}
          <p className="mt-2 font-display text-[18px] font-extrabold tracking-wide opacity-80">ChaJoy</p>
        </div>
      )}
    </div>
  );
}
