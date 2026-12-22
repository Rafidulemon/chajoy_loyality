'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { BrandPenguin } from '@/components/brand';
import { useGame } from '@/lib/api/game';
import { useI18n } from '@/lib/i18n';
import { CoinIcon } from './penguin-run';

/** The way into Penguin Run from the card page, with the coin balance. Hidden while the game is switched off. */
export function GameBanner() {
  const { tx, n } = useI18n();
  const { data: game } = useGame();
  if (game && !game.enabled) return null;
  return (
    <Link href="/game" className="relative flex items-center gap-3 overflow-hidden rounded-[20px] bg-[#3B3E44] p-3.5 pr-3 text-white hover:brightness-110">
      <span aria-hidden="true" className="absolute inset-y-0 left-[68px] w-1 bg-[repeating-linear-gradient(to_bottom,rgba(255,255,255,0.55)_0_12px,transparent_12px_24px)]" />
      <BrandPenguin size={58} className="relative shrink-0 motion-safe:animate-waddle" />
      <span className="relative min-w-0 flex-1">
        <span className="block text-[12.5px] font-bold uppercase tracking-wide text-[#F5D900]">{tx('খেলুন আর জিতুন', 'Play and win')}</span>
        <span className="block font-display text-[22px] font-bold leading-tight">{tx('পেঙ্গুইন রান', 'Penguin Run')}</span>
        <span className="flex items-center gap-1.5 text-[13.5px] text-white/85">
          {game ? <><CoinIcon size={16} />{tx(`${n(game.balance)} কয়েন`, `${n(game.balance)} coins`)}{game.reward ? tx(` · লক্ষ্য ${n(game.target)}`, ` · goal ${n(game.target)}`) : ''}</> : tx('কয়েন জমিয়ে রিওয়ার্ড জিতুন', 'Collect coins, win a reward')}
        </span>
      </span>
      <ChevronRight size={22} className="relative shrink-0 text-white/80" aria-hidden="true" />
    </Link>
  );
}
