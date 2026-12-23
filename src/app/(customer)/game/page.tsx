'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, ArrowUp, Gift, Play, Store, TriangleAlert, Trophy } from 'lucide-react';
import { BrandPenguin } from '@/components/brand';
import { EmptyState } from '@/components/empty-state';
import { Leaderboard } from '@/components/game/leaderboard';
import { CoinIcon, PenguinRun } from '@/components/game/penguin-run';
import { sounds } from '@/components/game/sounds';
import { PenguinLoader } from '@/components/penguin-loader';
import { Button, Card } from '@/components/ui';
import { useGame, useLeaderboard, gameApi } from '@/lib/api/game';
import { errorText } from '@/lib/api/messages';
import type { VoucherDto } from '@/lib/contracts/dto';
import { COIN_VALUES, rewardProgress } from '@/lib/domain/game';
import { useI18n, type Text } from '@/lib/i18n';
import { useWallet } from '@/lib/wallet';

/**
 * Penguin Run's home screen: the button to play, the customer's coins and how far they are from the reward, the reward to
 * claim once there are enough, this week's leaderboard, and how to play. The run itself opens full screen over this page.
 */
export default function GamePage() {
  const { tx, l, n } = useI18n();
  const { data: game, error, isLoading, mutate } = useGame();
  const board = useLeaderboard();
  const { refresh } = useWallet();
  const [playing, setPlaying] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState<VoucherDto | null>(null);
  const [claimError, setClaimError] = useState<Text | null>(null);

  if (isLoading) return <PenguinLoader className="py-16" label={tx('গেম লোড হচ্ছে…', 'Loading the game…')} />;
  if (error || !game) {
    return (
      <EmptyState action={<Button variant="secondary" onClick={() => void mutate()}>{tx('আবার চেষ্টা করুন', 'Try again')}</Button>}>
        <p className="font-bold">{l(errorText(error))}</p>
      </EmptyState>
    );
  }
  if (!game.enabled) {
    return (
      <EmptyState>
        <p className="font-bold">{tx('পেঙ্গুইন এখন বিশ্রামে আছে', 'The penguin is resting right now')}</p>
        <p className="text-[15px] text-muted">{tx('গেমটি শিগগিরই আবার চালু হবে। আপনার কয়েন জমা থাকবে।', 'The game will be back soon. Your coins are kept safe.')}</p>
      </EmptyState>
    );
  }

  const progress = rewardProgress(game.balance, game.target);
  const toGo = Math.max(0, game.target - game.balance);

  const claim = async () => {
    if (claiming) return;
    setClaiming(true);
    setClaimError(null);
    try {
      const r = await gameApi.claim();
      setClaimed(r.voucher);
      void mutate();
      void refresh();
    } catch (e) {
      setClaimError(errorText(e));
    } finally {
      setClaiming(false);
    }
  };

  const rules = [
    { Icon: ArrowLeftRight, text: tx('বাঁ-ডানে সোয়াইপ বা ট্যাপ করে লেন বদলান, রাস্তার কয়েন তুলুন।', 'Swipe or tap left and right to change lanes and pick up coins.') },
    { Icon: ArrowUp, text: tx('চলন্ত রিকশা, সিএনজি, বাস, রাস্তা পার হওয়া মানুষ আর গরু পাশ কাটান। গর্ত আর রাস্তার কাজের বোর্ড উপরে সোয়াইপ করে লাফিয়ে পার হন।', 'Run around moving rickshaws, CNGs and buses, people crossing, and cows. Swipe up to jump over potholes and road works.') },
    { Icon: Store, text: tx(`ChaJoy আউটলেটের সামনে সবুজ ম্যাটে পা দিন, পোস্টার দেখুন: +${n(game.adBonus)} কয়েন।`, `Step on the lime mat at a ChaJoy outlet and watch the poster: +${game.adBonus} coins.`) },
    { Icon: TriangleAlert, text: tx(`আউটলেট মিস করলে −${n(game.missPenalty)} কয়েন।`, `Miss an outlet and lose ${game.missPenalty} coins.`) },
    { Icon: Trophy, text: tx('কয়েনই আপনার পয়েন্ট। জমিয়ে রিওয়ার্ড নিন, আর সপ্তাহের সেরাদের তালিকায় উঠুন!', 'Coins are your points. Save them up for the reward, and climb the weekly leaderboard.') },
  ];

  return (
    <>
      <section className="relative overflow-hidden rounded-card bg-[#3B3E44] px-5 pb-5 pt-6 text-white">
        {/* A slice of road behind the title. */}
        <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 bg-[repeating-linear-gradient(to_bottom,rgba(255,255,255,0.7)_0_18px,transparent_18px_36px)]" />
        <div aria-hidden="true" className="absolute inset-y-0 left-3 w-1 bg-[#F5D900]" />
        <div aria-hidden="true" className="absolute inset-y-0 right-3 w-1 bg-[#F5D900]" />
        <div className="relative flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-wide text-[#F5D900]">{tx('খেলুন আর জিতুন', 'Play and win')}</p>
            <h1 className="font-display text-[34px] font-bold leading-none">{tx('পেঙ্গুইন রান', 'Penguin Run')}</h1>
            <p className="mt-2 max-w-[260px] text-[15px] text-white/85">{tx('ঢাকার রাস্তায় দৌড়ান, কয়েন জমান, ChaJoy-তে ঢুকে বোনাস নিন।', 'Run through Dhaka, collect coins, pop into ChaJoy for a bonus.')}</p>
          </div>
          <BrandPenguin size={110} priority className="shrink-0 drop-shadow-[0_6px_0_rgba(0,0,0,0.25)] motion-safe:animate-waddle" />
        </div>
        <Button size="lg" onClick={() => { sounds.unlock(); setPlaying(true); }} className="relative mt-5 w-full">
          <Play size={22} aria-hidden="true" />
          {tx('খেলা শুরু করুন', 'Play now')}
        </Button>
        {!game.adsAvailable && <p className="relative mt-2 text-center text-[13px] text-white/75">{tx('আজ রাস্তায় কোনো ChaJoy আউটলেট নেই, শুধু কয়েন!', 'No ChaJoy outlets on the road today, just coins!')}</p>}
      </section>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[14px] font-semibold text-muted">{tx('আপনার কয়েন', 'Your coins')}</p>
            <p className="flex items-center gap-2 font-display text-[36px] font-bold leading-none"><CoinIcon size={32} />{n(game.balance)}</p>
          </div>
          <div className="shrink-0 text-right text-[13px] text-muted">
            <p>{tx(`সেরা রান: ${n(game.best)} মি`, `Best run: ${n(game.best)} m`)}</p>
            {game.dailyCap > 0 && <p>{tx(`আজ রাস্তা থেকে: ${n(game.earnedToday)} / ${n(game.dailyCap)}`, `From the road today: ${n(game.earnedToday)} / ${n(game.dailyCap)}`)}</p>}
          </div>
        </div>

        {game.reward ? (
          <>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[14px]">
                <span className="flex min-w-0 items-center gap-1.5 font-bold"><Gift size={17} aria-hidden="true" className="shrink-0 text-brand-ink" /><span className="truncate">{l(game.reward)}</span></span>
                <span className="shrink-0 font-semibold text-muted">{n(Math.min(game.balance, game.target))} / {n(game.target)}</span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={game.target} aria-valuenow={Math.min(game.balance, game.target)} aria-label={tx('রিওয়ার্ডের দিকে অগ্রগতি', 'Progress to the reward')}>
                <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
              </div>
              <p className="mt-1.5 text-[13px] text-muted">
                {game.canClaim ? tx('যথেষ্ট কয়েন হয়েছে! রিওয়ার্ড নিন।', 'You have enough coins! Claim your reward.') : tx(`আর ${n(toGo)} কয়েন লাগবে`, `${n(toGo)} coins to go`)}
              </p>
            </div>
            {claimed ? (
              <div role="status" className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
                <p className="font-bold">{tx('রিওয়ার্ড আপনার! কাউন্টারে এই কোডটি দেখান।', 'The reward is yours! Show this code at the counter.')}</p>
                <p className="font-display text-[22px] font-bold tracking-wide">{claimed.code}</p>
                <Link href="/rewards" className="font-bold text-brand-ink underline underline-offset-2">{tx('রিওয়ার্ডে দেখুন', 'See it in Rewards')}</Link>
              </div>
            ) : (
              game.canClaim && (
                <Button onClick={() => void claim()} disabled={claiming}>
                  <Gift size={19} aria-hidden="true" />
                  {claiming ? tx('নেওয়া হচ্ছে…', 'Claiming…') : tx(`${n(game.target)} কয়েন দিয়ে রিওয়ার্ড নিন`, `Claim it for ${n(game.target)} coins`)}
                </Button>
              )
            )}
            {claimError && <p role="alert" className="text-[14px] font-semibold text-danger">{l(claimError)}</p>}
          </>
        ) : (
          <p className="text-[14px] text-muted">{tx('রিওয়ার্ড শিগগিরই ঘোষণা হবে। ততক্ষণ কয়েন জমাতে থাকুন!', 'The reward will be announced soon. Keep collecting coins!')}</p>
        )}
      </Card>

      <Leaderboard data={board.data} error={board.error} onRetry={() => void board.mutate()} />

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">{tx('কীভাবে খেলবেন', 'How to play')}</h2>
        <ul className="flex flex-col gap-3">
          <li className="flex items-center gap-3 rounded-2xl bg-surface2 px-3 py-2.5 text-[15px]">
            <span className="flex shrink-0 items-center gap-1">{COIN_VALUES.map((v) => <CoinIcon key={v} value={v} size={v === 1 ? 22 : v === 5 ? 26 : 30} />)}</span>
            <span>{tx(`সোনালি কয়েন ${n(1)}, সবুজ ${n(5)} আর গোলাপি ${n(10)} কয়েনের সমান।`, 'Gold coins are worth 1, green 5 and pink 10.')}</span>
          </li>
          {rules.map(({ Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-[15px]">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink"><Icon size={18} aria-hidden="true" /></span>
              <span className="pt-1.5">{text}</span>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-muted">{tx(`কয়েন জমতে থাকে, প্রতি সপ্তাহে মুছে যায় না। রিওয়ার্ড নেওয়ার পর ${n(game.rewardValidDays)} দিনের মধ্যে ব্যবহার করুন।`, `Your coins add up from run to run and do not start again each week. Use the reward within ${game.rewardValidDays} days of claiming it.`)}</p>
      </Card>

      {playing && (
        <PenguinRun
          state={game}
          onClose={() => {
            setPlaying(false);
            void mutate();
            void board.mutate();
          }}
        />
      )}
    </>
  );
}
