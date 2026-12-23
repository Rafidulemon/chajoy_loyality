import 'server-only';
import { db, type Tx } from '../db';
import { fail } from '../errors';
import { dhakaDayStart, dhakaWeekEnd, dhakaWeekStart } from '@/lib/domain/time';
import {
  AD_SLACK_MS,
  LEADERBOARD_SIZE,
  MAX_AD_BONUSES_PER_DAY,
  gameSettingsFrom,
  hasReward,
  maxOutlets,
  missCharge,
  publicName,
  runCredit,
  runSeconds,
  type GameSettings,
} from '@/lib/domain/game';
import type { AdCompleteDto, AdStartDto, GameAdDto, GameClaimDto, GameStateDto, LeaderboardDto, RunResultDto, RunStartDto } from '@/lib/contracts/game';
import { writeAudit, type RequestContext } from './audit';
import { toVoucherDto } from './dto';
import { issueGameVoucher } from './ledger';

/**
 * Penguin Run on the server: runs, ad views and the coin ledger. The app reports what happened in a run; the server
 * times the run and caps what it credits (see src/lib/domain/game.ts), so a tampered app cannot earn more than playing
 * could. Every change to a balance locks the customer's row first, and the balance is always the sum of the ledger.
 */

const KEY = 'game';

export async function readGameSettings(tx: Tx = db()): Promise<GameSettings> {
  const row = await tx.setting.findUnique({ where: { key: KEY } });
  return gameSettingsFrom(row?.value);
}

/** Saves the game settings (admins only). The audit log gets the fields that changed, before and after. */
export async function saveGameSettings(input: { data: GameSettings; ctx: RequestContext }): Promise<GameSettings> {
  return db().$transaction(async (tx) => {
    const before = await readGameSettings(tx);
    const after = gameSettingsFrom(input.data);
    const changed = (Object.keys(after) as (keyof GameSettings)[]).filter((k) => before[k] !== after[k]);
    if (!changed.length) return before;
    await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: after }, update: { value: after } });
    await writeAudit(tx, input.ctx, {
      action: 'game.update',
      entityType: 'Setting',
      entityId: KEY,
      before: Object.fromEntries(changed.map((k) => [k, before[k]])),
      after: Object.fromEntries(changed.map((k) => [k, after[k]])),
    });
    return after;
  });
}

// ---------------------------------------------------------------------------------------------
// Balances
// ---------------------------------------------------------------------------------------------

/** Holds the customer's row for the rest of the transaction, so two changes to one balance happen one after the other. */
async function lockCoins(tx: Tx, customerId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Customer" WHERE "id" = ${customerId}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
  if (!rows.length) throw fail.notFound('Customer');
}

export async function coinBalance(tx: Tx, customerId: string): Promise<number> {
  const sum = await tx.coinEntry.aggregate({ where: { customerId }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}

/** Coins from the road credited since the start of today in Dhaka. */
async function earnedToday(tx: Tx, customerId: string, at: Date): Promise<number> {
  const sum = await tx.coinEntry.aggregate({ where: { customerId, kind: 'RUN', createdAt: { gte: dhakaDayStart(at) } }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}

const adBonusesToday = (tx: Tx, customerId: string, at: Date) => tx.coinEntry.count({ where: { customerId, kind: 'AD', createdAt: { gte: dhakaDayStart(at) } } });

// ---------------------------------------------------------------------------------------------
// Ads as the game shows them
// ---------------------------------------------------------------------------------------------

/** Ads that can be shown now: switched on, started, not ended, not deleted. */
export const liveAdWhere = (at: Date) => ({ active: true, deletedAt: null, startsAt: { lte: at }, OR: [{ endsAt: null }, { endsAt: { gt: at } }] });

/** Every column but the picture itself, which is served on its own. */
export const AD_FIELDS = {
  id: true,
  titleBn: true,
  titleEn: true,
  bodyBn: true,
  bodyEn: true,
  bg: true,
  fg: true,
  imageType: true,
  durationSec: true,
  active: true,
  startsAt: true,
  endsAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

type AdRow = { id: string; titleBn: string; titleEn: string; bodyBn: string; bodyEn: string; bg: string; fg: string; imageType: string | null; durationSec: number; updatedAt: Date };

export const toGameAdDto = (a: AdRow): GameAdDto => ({
  id: a.id,
  title: { bn: a.titleBn, en: a.titleEn },
  body: { bn: a.bodyBn, en: a.bodyEn },
  bg: a.bg,
  fg: a.fg,
  // The version in the address lets the picture be cached for good: a new picture gets a new address.
  imageUrl: a.imageType ? `/api/ads/${a.id}/image?v=${a.updatedAt.getTime()}` : null,
  durationSec: a.durationSec,
});

// ---------------------------------------------------------------------------------------------
// The customer's side
// ---------------------------------------------------------------------------------------------

/** The game's home screen: balance, reward, today's limits. Read outside a transaction, so the queries run together. */
export async function gameState(customerId: string, at = new Date()): Promise<GameStateDto> {
  const [settings, balance, today, bonuses, liveAds, best] = await Promise.all([
    readGameSettings(),
    coinBalance(db(), customerId),
    earnedToday(db(), customerId, at),
    adBonusesToday(db(), customerId, at),
    db().ad.count({ where: liveAdWhere(at) }),
    db().gameRun.aggregate({ where: { customerId }, _max: { distance: true } }),
  ]);
  const reward = hasReward(settings) ? { bn: settings.rewardBn, en: settings.rewardEn } : null;
  return {
    enabled: settings.enabled,
    balance,
    target: settings.coinTarget,
    reward,
    rewardValidDays: settings.rewardValidDays,
    adBonus: settings.adBonus,
    missPenalty: settings.missPenalty,
    dailyCap: settings.dailyCoinCap,
    earnedToday: today,
    adBonusesLeft: Math.max(0, MAX_AD_BONUSES_PER_DAY - bonuses),
    adsAvailable: liveAds > 0,
    best: best._max.distance ?? 0,
    canClaim: settings.enabled && !!reward && balance >= settings.coinTarget,
  };
}

/** Starts a run. A run the app left open (closed tab, lost signal) is closed first, with nothing credited. */
export async function startRun(input: { customerId: string; at?: Date }): Promise<RunStartDto> {
  const at = input.at ?? new Date();
  const settings = await readGameSettings();
  if (!settings.enabled) throw fail.unprocessable('GAME_OFF', 'The game is switched off');
  return db().$transaction(async (tx) => {
    await tx.gameRun.updateMany({ where: { customerId: input.customerId, finishedAt: null }, data: { finishedAt: at } });
    const run = await tx.gameRun.create({ data: { customerId: input.customerId, startedAt: at } });
    return { runId: run.id, startedAt: run.startedAt.toISOString() };
  });
}

async function openRun(tx: Tx, customerId: string, runId: string) {
  const run = await tx.gameRun.findFirst({ where: { id: runId, customerId } });
  if (!run) throw fail.notFound('Run');
  if (run.finishedAt) throw fail.conflict('RUN_NOT_OPEN', 'The run has already ended');
  return run;
}

/**
 * Ends a run: credits the road coins within the caps, then takes the penalty for missed outlets (never below 0).
 * The ad bonuses were credited as they were earned.
 */
export async function finishRun(input: { customerId: string; runId: string; data: { coins: number; missed: number; distance: number }; at?: Date }): Promise<RunResultDto> {
  const at = input.at ?? new Date();
  return db().$transaction(async (tx) => {
    await lockCoins(tx, input.customerId);
    const run = await openRun(tx, input.customerId, input.runId);
    const settings = await readGameSettings(tx);
    const seconds = runSeconds(run.startedAt, at);
    const { credited, capped } = runCredit({ reported: input.data.coins, seconds, earnedToday: await earnedToday(tx, input.customerId, at), dailyCap: settings.dailyCoinCap });
    if (credited > 0) await tx.coinEntry.create({ data: { customerId: input.customerId, amount: credited, kind: 'RUN', runId: run.id, createdAt: at } });

    const missed = Math.min(input.data.missed, maxOutlets(seconds));
    const penalty = missCharge(missed, settings.missPenalty, await coinBalance(tx, input.customerId));
    if (penalty > 0) await tx.coinEntry.create({ data: { customerId: input.customerId, amount: -penalty, kind: 'MISS', runId: run.id, createdAt: at } });

    const ads = await tx.coinEntry.aggregate({ where: { runId: run.id, kind: 'AD' }, _sum: { amount: true } });
    const before = await tx.gameRun.aggregate({ where: { customerId: input.customerId, id: { not: run.id } }, _max: { distance: true } });
    await tx.gameRun.update({
      where: { id: run.id },
      data: { finishedAt: at, reported: input.data.coins, coins: credited, missed, distance: input.data.distance },
    });
    const previousBest = before._max.distance ?? 0;
    const week = await standings(tx, input.customerId, at, 0);
    return {
      reported: input.data.coins,
      credited,
      adCoins: ads._sum.amount ?? 0,
      missed,
      penalty,
      balance: await coinBalance(tx, input.customerId),
      capped,
      distance: input.data.distance,
      best: Math.max(previousBest, input.data.distance),
      newBest: input.data.distance > previousBest,
      weekCoins: week.you.coins,
      weekRank: week.you.rank,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// The weekly leaderboard
// ---------------------------------------------------------------------------------------------

type Standing = { customerId: string; name: string | null; coins: number; rank: number; players: number };

/**
 * The coins each customer earned this week, best first: the top `size`, and the customer asking wherever they are. Two
 * players with the same are placed by who got there first. They are added up from the week's part of the coin ledger every
 * time (what was picked up and watched, less misses; spending on a reward does not count against anyone), so nothing has to
 * be reset: when a new week starts there is simply nothing in it yet. Customers who deleted their account are left out.
 */
async function standings(tx: Tx, customerId: string, at: Date, size: number): Promise<{ top: Standing[]; you: LeaderboardDto['you']; players: number }> {
  const rows = await tx.$queryRaw<Standing[]>`
    WITH week AS (
      SELECT e."customerId", c."name", SUM(e."amount") AS coins, MAX(e."createdAt") AS reached
      FROM "CoinEntry" e JOIN "Customer" c ON c."id" = e."customerId"
      WHERE e."kind" IN ('RUN', 'AD', 'MISS') AND e."createdAt" >= ${dhakaWeekStart(at)} AND e."createdAt" < ${dhakaWeekEnd(at)} AND c."deletedAt" IS NULL
      GROUP BY e."customerId", c."name" HAVING SUM(e."amount") > 0
    ), ranked AS (
      SELECT "customerId", "name", coins,
        ROW_NUMBER() OVER (ORDER BY coins DESC, reached, "customerId") AS rank, COUNT(*) OVER () AS players
      FROM week
    )
    SELECT "customerId", "name", coins::float8 AS coins, rank::int AS rank, players::int AS players
    FROM ranked WHERE rank <= ${size} OR "customerId" = ${customerId}::uuid ORDER BY rank
  `;
  const mine = rows.find((r) => r.customerId === customerId);
  return {
    top: rows.filter((r) => r.rank <= size),
    you: { rank: mine?.rank ?? null, coins: mine?.coins ?? 0 },
    // With nobody in the top list and no coins of their own there is no row to read the count from, and then it is 0.
    players: rows[0]?.players ?? 0,
  };
}

/** The leaderboard as the customer app shows it. Other players are a shortened name and their coins, nothing more. */
export async function leaderboard(customerId: string, at = new Date()): Promise<LeaderboardDto> {
  const { top, you, players } = await standings(db(), customerId, at, LEADERBOARD_SIZE);
  return {
    weekStart: dhakaWeekStart(at).toISOString(),
    weekEnd: dhakaWeekEnd(at).toISOString(),
    top: top.map((r) => ({ rank: r.rank, name: publicName(r.name), coins: r.coins, you: r.customerId === customerId })),
    you,
    players,
  };
}

/**
 * The penguin walked into an outlet: picks an ad to show (not the one shown last in this run, when there is a choice)
 * and starts its clock. Null when there is no live ad, or the run has already shown as many as its length allows.
 */
export async function startAd(input: { customerId: string; runId: string; at?: Date }): Promise<AdStartDto> {
  const at = input.at ?? new Date();
  return db().$transaction(async (tx) => {
    const run = await openRun(tx, input.customerId, input.runId);
    const shown = await tx.adView.findMany({ where: { runId: run.id }, orderBy: { startedAt: 'desc' }, select: { adId: true } });
    if (shown.length >= maxOutlets(runSeconds(run.startedAt, at))) return null;
    const ads = await tx.ad.findMany({ where: liveAdWhere(at), select: AD_FIELDS, orderBy: { createdAt: 'asc' } });
    if (!ads.length) return null;
    const fresh = ads.filter((a) => a.id !== shown[0]?.adId);
    const pool = fresh.length ? fresh : ads;
    const ad = pool[Math.floor(Math.random() * pool.length)];
    const view = await tx.adView.create({ data: { adId: ad.id, customerId: input.customerId, runId: run.id, startedAt: at } });
    const settings = await readGameSettings(tx);
    const bonus = (await adBonusesToday(tx, input.customerId, at)) < MAX_AD_BONUSES_PER_DAY ? settings.adBonus : 0;
    return { viewId: view.id, ad: toGameAdDto(ad), bonus };
  });
}

/**
 * The ad was watched to the end: pays the bonus once, if the ad's full length has really passed since it started and
 * today's ad bonuses are not used up. Asking again for the same view pays nothing more.
 */
export async function completeAd(input: { customerId: string; viewId: string; at?: Date }): Promise<AdCompleteDto> {
  const at = input.at ?? new Date();
  return db().$transaction(async (tx) => {
    await lockCoins(tx, input.customerId);
    const view = await tx.adView.findFirst({ where: { id: input.viewId, customerId: input.customerId }, include: { ad: { select: { durationSec: true } }, run: { select: { finishedAt: true } } } });
    if (!view) throw fail.notFound('Ad view');
    if (view.completedAt) return { coins: 0, balance: await coinBalance(tx, input.customerId) };
    if (view.run.finishedAt) throw fail.conflict('RUN_NOT_OPEN', 'The run has already ended');
    if (at.getTime() - view.startedAt.getTime() + AD_SLACK_MS < view.ad.durationSec * 1000) throw fail.unprocessable('AD_NOT_FINISHED', 'The ad has not played to the end');
    await tx.adView.update({ where: { id: view.id }, data: { completedAt: at } });
    const settings = await readGameSettings(tx);
    let coins = 0;
    if (settings.adBonus > 0 && (await adBonusesToday(tx, input.customerId, at)) < MAX_AD_BONUSES_PER_DAY) {
      coins = settings.adBonus;
      await tx.coinEntry.create({ data: { customerId: input.customerId, amount: coins, kind: 'AD', runId: view.runId, adViewId: view.id, createdAt: at } });
    }
    return { coins, balance: await coinBalance(tx, input.customerId) };
  });
}

/** Spends the coin target on the game reward: a voucher like any other, redeemed at the counter. */
export async function claimGameReward(input: { customerId: string; at?: Date }): Promise<GameClaimDto> {
  const at = input.at ?? new Date();
  return db().$transaction(async (tx) => {
    const settings = await readGameSettings(tx);
    if (!settings.enabled) throw fail.unprocessable('GAME_OFF', 'The game is switched off');
    if (!hasReward(settings)) throw fail.unprocessable('NO_GAME_REWARD', 'No game reward is set');
    await lockCoins(tx, input.customerId);
    const balance = await coinBalance(tx, input.customerId);
    if (balance < settings.coinTarget) throw fail.unprocessable('NOT_ENOUGH_COINS', 'Not enough coins for the reward', { balance, target: settings.coinTarget });
    const voucher = await issueGameVoucher(tx, { customerId: input.customerId, title: { bn: settings.rewardBn, en: settings.rewardEn }, validDays: settings.rewardValidDays, at });
    await tx.coinEntry.create({ data: { customerId: input.customerId, amount: -settings.coinTarget, kind: 'CLAIM', voucherId: voucher.id, createdAt: at } });
    return { voucher: toVoucherDto(voucher, at), balance: balance - settings.coinTarget };
  });
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

export type CoinViolation = { customerId: string; problem: string };

/**
 * The coin ledger's rules, for the tests and `npm run db:verify`: no balance below 0, every claim has its game voucher,
 * every ad bonus belongs to a watched view, and no run was credited more than it reported.
 */
export async function verifyCoins(tx: Tx): Promise<CoinViolation[]> {
  const rows = await tx.$queryRaw<CoinViolation[]>`
    SELECT "customerId", 'balance ' || SUM("amount") || ' is below 0' AS problem
    FROM "CoinEntry" GROUP BY "customerId" HAVING SUM("amount") < 0
    UNION ALL
    SELECT e."customerId", 'claim ' || e."id" || ' has no game voucher' FROM "CoinEntry" e
    LEFT JOIN "Voucher" v ON v."id" = e."voucherId" WHERE e."kind" = 'CLAIM' AND (v."id" IS NULL OR v."source" <> 'GAME')
    UNION ALL
    SELECT e."customerId", 'ad bonus ' || e."id" || ' is for a view that was not watched' FROM "CoinEntry" e
    JOIN "AdView" a ON a."id" = e."adViewId" WHERE e."kind" = 'AD' AND a."completedAt" IS NULL
    UNION ALL
    SELECT r."customerId", 'run ' || r."id" || ' credited ' || COALESCE(SUM(e."amount"), 0) || ' but recorded ' || r."coins" FROM "GameRun" r
    LEFT JOIN "CoinEntry" e ON e."runId" = r."id" AND e."kind" = 'RUN' GROUP BY r."id" HAVING COALESCE(SUM(e."amount"), 0) <> r."coins"
  `;
  return rows;
}
