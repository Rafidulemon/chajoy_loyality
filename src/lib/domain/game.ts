/**
 * Penguin Run, the customer app's mini game: the rules both sides share. The penguin runs down a Dhaka road picking up
 * coins; ChaJoy outlets appear by the road, and running into one shows an ad that pays a bonus when watched to the end.
 * Running past one costs coins. Enough coins buy the game reward.
 *
 * The owner's settings live in one JSON value in the Setting table (key "game"); anything missing or out of range falls
 * back to the default. The caps below are not settings: they are what the game itself can produce, so the server never
 * credits more than a real run could have earned, whatever the app reports.
 */

export type GameSettings = {
  /** Off hides the game from customers. Coins already earned stay. */
  enabled: boolean;
  /** Coins needed for the reward. */
  coinTarget: number;
  /** Coins for watching an ad to the end. */
  adBonus: number;
  /** Coins taken for running past an outlet. A balance never goes below 0. */
  missPenalty: number;
  /** Most coins from the road one customer can earn in a day (Asia/Dhaka). Ad bonuses do not count towards it. */
  dailyCoinCap: number;
  /** The reward, as the voucher will say it. Empty means no reward is set yet, and nothing can be claimed. */
  rewardBn: string;
  rewardEn: string;
  /** How long the reward voucher can be used. */
  rewardValidDays: number;
};

export const GAME_LIMITS = {
  coinTarget: { min: 100, max: 1_000_000 },
  adBonus: { min: 0, max: 100 },
  missPenalty: { min: 0, max: 100 },
  dailyCoinCap: { min: 50, max: 100_000 },
  rewardValidDays: { min: 1, max: 365 },
} as const;

export const DEFAULT_GAME: GameSettings = {
  enabled: true,
  coinTarget: 10_000,
  adBonus: 10,
  missPenalty: 5,
  dailyCoinCap: 1_000,
  rewardBn: 'একটি ফ্রি আইসক্রিম স্কুপ',
  rewardEn: 'A free scoop of ice cream',
  rewardValidDays: 14,
};

const within = (v: unknown, key: keyof typeof GAME_LIMITS, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= GAME_LIMITS[key].min && v <= GAME_LIMITS[key].max ? v : fallback;
const words = (v: unknown, fallback: string) => (typeof v === 'string' ? v.trim().slice(0, 80) : fallback);

/** Reads a stored value, keeping what is valid and defaulting the rest. */
export function gameSettingsFrom(value: unknown): GameSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const d = DEFAULT_GAME;
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : d.enabled,
    coinTarget: within(v.coinTarget, 'coinTarget', d.coinTarget),
    adBonus: within(v.adBonus, 'adBonus', d.adBonus),
    missPenalty: within(v.missPenalty, 'missPenalty', d.missPenalty),
    dailyCoinCap: within(v.dailyCoinCap, 'dailyCoinCap', d.dailyCoinCap),
    rewardBn: words(v.rewardBn, d.rewardBn),
    rewardEn: words(v.rewardEn, d.rewardEn),
    rewardValidDays: within(v.rewardValidDays, 'rewardValidDays', d.rewardValidDays),
  };
}

export const hasReward = (s: GameSettings) => s.rewardBn.length > 0 && s.rewardEn.length > 0;

// ---------------------------------------------------------------------------------------------
// What a run can produce (the game is built to stay under these)
// ---------------------------------------------------------------------------------------------

/** The game never lays out more than about two coins a second, so three a second is a generous ceiling. */
export const MAX_COINS_PER_SECOND = 3;
/** A run that lasts longer than this is credited as if it had stopped here. */
export const MAX_RUN_SECONDS = 20 * 60;
/** Outlets are at least this far apart in time, so a run cannot show more ads than its length allows. */
export const MIN_OUTLET_GAP_SECONDS = 8;
/** A customer can earn the ad bonus at most this many times a day. */
export const MAX_AD_BONUSES_PER_DAY = 30;
/** Network time allowed between the ad ending on the phone and the server hearing about it. */
export const AD_SLACK_MS = 1500;

/** Whole seconds between two moments, at least 0 and at most a run's longest length. */
export const runSeconds = (startedAt: Date, at: Date) => Math.max(0, Math.min(MAX_RUN_SECONDS, Math.floor((at.getTime() - startedAt.getTime()) / 1000)));

/** The coins from the road a run can be credited: what it reported, within what its length allows and what is left of today's cap. */
export function runCredit(input: { reported: number; seconds: number; earnedToday: number; dailyCap: number }): { credited: number; capped: boolean } {
  const possible = Math.min(Math.max(0, Math.floor(input.reported)), input.seconds * MAX_COINS_PER_SECOND);
  const left = Math.max(0, input.dailyCap - input.earnedToday);
  return { credited: Math.min(possible, left), capped: possible > left };
}

/** How many outlets a run of this length can have passed. */
export const maxOutlets = (seconds: number) => Math.floor(seconds / MIN_OUTLET_GAP_SECONDS) + 1;

/** The penalty for missed outlets, never taking a balance below 0. */
export const missCharge = (missed: number, perMiss: number, balance: number) => Math.max(0, Math.min(missed * perMiss, balance));

/** How far along the reward a balance is, 0 to 1. */
export const rewardProgress = (balance: number, target: number) => (target > 0 ? Math.max(0, Math.min(1, balance / target)) : 0);
