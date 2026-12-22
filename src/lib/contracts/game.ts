/**
 * Response shapes for Penguin Run (the customer app's mini game) and the ads shown in it, for the customer app
 * (/api/me/game/*) and for management (/api/admin/game, /api/admin/ads).
 */
import type { GameSettings } from '@/lib/domain/game';
import type { Iso, TextPair, VoucherDto } from './dto';

/** An ad as the game shows it. `imageUrl` is null when the ad has no picture. */
export type GameAdDto = {
  id: string;
  title: TextPair;
  body: TextPair;
  bg: string;
  fg: string;
  imageUrl: string | null;
  durationSec: number;
};

/** Everything the game's home screen needs. */
export type GameStateDto = {
  enabled: boolean;
  balance: number;
  target: number;
  /** Null when no reward is set: coins still count, nothing can be claimed yet. */
  reward: TextPair | null;
  rewardValidDays: number;
  adBonus: number;
  missPenalty: number;
  dailyCap: number;
  /** Coins from the road credited today (Asia/Dhaka). */
  earnedToday: number;
  /** Ad bonuses left today. */
  adBonusesLeft: number;
  /** When false there is no ad to show, so the game puts no outlets on the road. */
  adsAvailable: boolean;
  /** Longest run in metres. */
  best: number;
  canClaim: boolean;
};

export type RunStartDto = { runId: string; startedAt: Iso };

export type RunResultDto = {
  /** Coins the app counted on the road, and what was credited after the caps. */
  reported: number;
  credited: number;
  /** Ad bonuses earned in this run. */
  adCoins: number;
  missed: number;
  /** Coins taken for the missed outlets (never more than the balance). */
  penalty: number;
  balance: number;
  /** True when today's cap stopped some of the road coins. */
  capped: boolean;
  distance: number;
  best: number;
  newBest: boolean;
};

/** An ad started in an outlet, or null when there is none to show (no penalty for that outlet). */
export type AdStartDto = { viewId: string; ad: GameAdDto; bonus: number } | null;

export type AdCompleteDto = { coins: number; balance: number };

export type GameClaimDto = { voucher: VoucherDto; balance: number };

// ---------------------------------------------------------------------------------------------
// Management
// ---------------------------------------------------------------------------------------------

export type AdminAdDto = GameAdDto & {
  active: boolean;
  /** Live right now: active, started, not ended. */
  live: boolean;
  startsAt: Iso;
  endsAt: Iso | null;
  createdAt: Iso;
  /** Shown and watched to the end, all time and in the last 7 days. */
  views: number;
  watched: number;
  viewsWeek: number;
  watchedWeek: number;
};

export type AdminGameDto = {
  settings: GameSettings;
  stats: {
    /** Customers who played in the last 7 days. */
    playersWeek: number;
    runsToday: number;
    runsWeek: number;
    /** Coins credited from the road and from ads in the last 7 days. */
    coinsWeek: number;
    adViewsWeek: number;
    adWatchedWeek: number;
    rewardsClaimed: number;
    rewardsWeek: number;
    /** Customers who have enough coins for the reward right now. */
    readyToClaim: number;
  };
};
