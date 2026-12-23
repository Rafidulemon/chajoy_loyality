import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { adminGame, createAd, decodeAdImage, deleteAd, listAds, updateAd } from '@/server/domain/admin-ads';
import { claimGameReward, coinBalance, completeAd, finishRun, gameState, saveGameSettings, startAd, startRun, verifyCoins } from '@/server/domain/game';
import { verifyLedger } from '@/server/domain/invariants';
import { DEFAULT_GAME, MAX_COINS_PER_SECOND, type GameSettings } from '@/lib/domain/game';
import type { AdSave } from '@/lib/contracts/schemas';
import { makeCustomer, makeStaff } from './helpers';

/**
 * Penguin Run: the server times runs and caps what it credits, ad bonuses need the ad's full length, a missed outlet
 * costs coins but never takes a balance below 0, and the reward spends the coin target on a game voucher.
 */

const NOW = new Date('2026-12-22T06:00:00Z'); // noon in Dhaka
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

let owner: Awaited<ReturnType<typeof makeStaff>>;
const ctx = () => ({ requestId: randomUUID(), actor: { type: 'STAFF' as const, id: owner.id } });
const setGame = (patch: Partial<GameSettings>) => saveGameSettings({ data: { ...DEFAULT_GAME, ...patch }, ctx: ctx() });

const AD: AdSave = { title: { bn: 'নতুন ম্যাঙ্গো লাচ্ছি', en: 'New mango lassi' }, body: { bn: 'আজই চেখে দেখুন', en: 'Try it today' }, bg: '#F5D900', fg: '#171717', durationSec: 5, active: true, runDays: null };
// The smallest valid PNG header bytes are enough for the type check.
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64')}`;

/** A run from `from` to `to` seconds that reports these coins and misses. */
async function play(customerId: string, from: number, to: number, coins: number, missed = 0) {
  const { runId } = await startRun({ customerId, at: at(from) });
  return finishRun({ customerId, runId, data: { coins, missed, distance: (to - from) * 10 }, at: at(to) });
}

beforeAll(async () => {
  owner = await makeStaff('ADMIN');
  // Ads from other tests in the run would change which ad is picked; this file starts with none live.
  await db().ad.updateMany({ data: { active: false } });
});
afterEach(async () => {
  await db().setting.deleteMany({ where: { key: 'game' } });
  await db().ad.updateMany({ where: { deletedAt: null }, data: { active: false } });
});
afterAll(async () => {
  expect(await verifyCoins(db())).toEqual([]);
  expect(await verifyLedger(db())).toEqual([]);
  await closeDb();
});

describe('runs', () => {
  it('credits the coins a run reports, but no more than its length allows', async () => {
    const c = await makeCustomer({ at: at(-60) });
    const fair = await play(c.id, 0, 30, 40);
    expect(fair).toMatchObject({ reported: 40, credited: 40, balance: 40, capped: false, distance: 300, newBest: true });
    const greedy = await play(c.id, 100, 110, 5000);
    expect(greedy.credited).toBe(10 * MAX_COINS_PER_SECOND);
    expect(greedy.balance).toBe(40 + 10 * MAX_COINS_PER_SECOND);
    const run = await db().gameRun.findFirstOrThrow({ where: { customerId: c.id }, orderBy: { startedAt: 'desc' } });
    expect(run).toMatchObject({ reported: 5000, coins: 10 * MAX_COINS_PER_SECOND });
  });

  it("stops crediting road coins at the day's cap, and starts again the next day", async () => {
    await setGame({ dailyCoinCap: 50 });
    const c = await makeCustomer({ at: at(-60) });
    expect(await play(c.id, 0, 60, 40)).toMatchObject({ credited: 40, capped: false });
    expect(await play(c.id, 100, 160, 40)).toMatchObject({ credited: 10, capped: true, balance: 50 });
    const tomorrow = 86_400;
    expect(await play(c.id, tomorrow, tomorrow + 60, 40)).toMatchObject({ credited: 40, capped: false, balance: 90 });
  });

  it('has no daily limit of coins unless the owner sets one', async () => {
    const c = await makeCustomer({ at: at(-60) });
    await play(c.id, 0, 600, 1500);
    expect(await play(c.id, 700, 1300, 1500)).toMatchObject({ credited: 1500, capped: false, balance: 3000 });
  });

  it('takes the penalty for missed outlets, never below 0', async () => {
    const c = await makeCustomer({ at: at(-60) });
    const first = await play(c.id, 0, 20, 3, 2);
    expect(first).toMatchObject({ credited: 3, missed: 2, penalty: 3, balance: 0 });
    const second = await play(c.id, 100, 140, 30, 1);
    expect(second).toMatchObject({ credited: 30, penalty: 25, balance: 5 });
    // A run can cost more than it earned, as long as there are coins to take.
    await play(c.id, 200, 260, 45);
    expect(await play(c.id, 300, 320, 10, 1)).toMatchObject({ credited: 10, penalty: 25, balance: 35 });
  });

  it('cannot report more missed outlets than the run could have passed', async () => {
    const c = await makeCustomer({ at: at(-60) });
    const r = await play(c.id, 0, 10, 20, 50);
    expect(r.missed).toBe(2);
  });

  it('ends a run once, and closes a run left open when the next one starts', async () => {
    const c = await makeCustomer({ at: at(-60) });
    const left = await startRun({ customerId: c.id, at: at(0) });
    const next = await startRun({ customerId: c.id, at: at(30) });
    await expect(finishRun({ customerId: c.id, runId: left.runId, data: { coins: 10, missed: 0, distance: 1 }, at: at(31) })).rejects.toMatchObject({ code: 'RUN_NOT_OPEN' });
    await finishRun({ customerId: c.id, runId: next.runId, data: { coins: 10, missed: 0, distance: 1 }, at: at(60) });
    await expect(finishRun({ customerId: c.id, runId: next.runId, data: { coins: 10, missed: 0, distance: 1 }, at: at(61) })).rejects.toMatchObject({ code: 'RUN_NOT_OPEN' });
    expect(await coinBalance(db(), c.id)).toBe(10);
  });

  it("refuses another customer's run", async () => {
    const a = await makeCustomer({ at: at(-60) });
    const b = await makeCustomer({ at: at(-60) });
    const run = await startRun({ customerId: a.id, at: at(0) });
    await expect(finishRun({ customerId: b.id, runId: run.runId, data: { coins: 5, missed: 0, distance: 1 }, at: at(10) })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('cannot start while the game is switched off', async () => {
    await setGame({ enabled: false });
    const c = await makeCustomer({ at: at(-60) });
    await expect(startRun({ customerId: c.id, at: at(0) })).rejects.toMatchObject({ code: 'GAME_OFF' });
  });
});

describe('ads in outlets', () => {
  it('shows no ad when none is live', async () => {
    const c = await makeCustomer({ at: at(-60) });
    const run = await startRun({ customerId: c.id, at: at(0) });
    expect(await startAd({ customerId: c.id, runId: run.runId, at: at(9) })).toBeNull();
  });

  it('pays the bonus once, and only after the full length', async () => {
    const ad = await createAd({ data: AD, ctx: ctx(), at: at(-10) });
    const c = await makeCustomer({ at: at(-60) });
    const run = await startRun({ customerId: c.id, at: at(0) });
    const shown = await startAd({ customerId: c.id, runId: run.runId, at: at(10) });
    expect(shown).toMatchObject({ ad: { id: ad.id, durationSec: 5 }, bonus: 50 });
    await expect(completeAd({ customerId: c.id, viewId: shown!.viewId, at: at(12) })).rejects.toMatchObject({ code: 'AD_NOT_FINISHED' });
    expect(await completeAd({ customerId: c.id, viewId: shown!.viewId, at: at(15) })).toEqual({ coins: 50, balance: 50 });
    expect(await completeAd({ customerId: c.id, viewId: shown!.viewId, at: at(16) })).toEqual({ coins: 0, balance: 50 });
    const result = await finishRun({ customerId: c.id, runId: run.runId, data: { coins: 20, missed: 0, distance: 100 }, at: at(40) });
    expect(result).toMatchObject({ credited: 20, adCoins: 50, balance: 70 });
    expect((await listAds(db(), at(41))).find((a) => a.id === ad.id)).toMatchObject({ views: 1, watched: 1, live: true });
  });

  it('shows no more ads than the run is long enough for', async () => {
    await createAd({ data: AD, ctx: ctx(), at: at(-10) });
    const c = await makeCustomer({ at: at(-60) });
    const run = await startRun({ customerId: c.id, at: at(0) });
    expect(await startAd({ customerId: c.id, runId: run.runId, at: at(2) })).not.toBeNull();
    expect(await startAd({ customerId: c.id, runId: run.runId, at: at(3) })).toBeNull();
  });

  it('stops showing an ad once it is paused or deleted', async () => {
    const ad = await createAd({ data: AD, ctx: ctx(), at: at(-10) });
    const c = await makeCustomer({ at: at(-60) });
    await updateAd({ id: ad.id, data: { ...AD, active: false }, ctx: ctx(), at: at(-5) });
    const run = await startRun({ customerId: c.id, at: at(0) });
    expect(await startAd({ customerId: c.id, runId: run.runId, at: at(1) })).toBeNull();
    await updateAd({ id: ad.id, data: AD, ctx: ctx(), at: at(2) });
    expect(await startAd({ customerId: c.id, runId: run.runId, at: at(9) })).not.toBeNull();
    await deleteAd({ id: ad.id, ctx: ctx(), at: at(10) });
    expect((await listAds(db(), at(11))).some((a) => a.id === ad.id)).toBe(false);
    const actions = await db().auditLog.findMany({ where: { entityId: ad.id }, orderBy: { at: 'asc' }, select: { action: true } });
    expect(actions.map((a) => a.action)).toEqual(['ad.create', 'ad.pause', 'ad.resume', 'ad.delete']);
  });

  it('keeps a poster, and refuses one whose bytes are not what it says', async () => {
    const ad = await createAd({ data: { ...AD, image: PNG }, ctx: ctx(), at: at(-10) });
    expect(ad.imageUrl).toMatch(new RegExp(`^/api/ads/${ad.id}/image\\?v=\\d+$`));
    const fake = `data:image/png;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}`;
    expect(() => decodeAdImage(fake)).toThrow();
    await expect(createAd({ data: { ...AD, image: fake }, ctx: ctx(), at: at(-10) })).rejects.toMatchObject({ code: 'IMAGE_NOT_ALLOWED' });
    const kept = await updateAd({ id: ad.id, data: { ...AD, title: { bn: 'নতুন', en: 'New' } }, ctx: ctx(), at: at(-5) });
    expect(kept.imageUrl).not.toBeNull();
    const removed = await updateAd({ id: ad.id, data: { ...AD, image: null }, ctx: ctx(), at: at(-4) });
    expect(removed.imageUrl).toBeNull();
  });
});

describe('the reward', () => {
  it('needs the coin target and a reward, then spends the target on a game voucher', async () => {
    await setGame({ coinTarget: 100 });
    const c = await makeCustomer({ at: at(-60) });
    await play(c.id, 0, 30, 80);
    await expect(claimGameReward({ customerId: c.id, at: at(31) })).rejects.toMatchObject({ code: 'NOT_ENOUGH_COINS' });
    expect((await gameState(c.id, at(31))).canClaim).toBe(false);
    await play(c.id, 100, 130, 40);
    expect(await gameState(c.id, at(131))).toMatchObject({ balance: 120, canClaim: true, target: 100 });

    const claimed = await claimGameReward({ customerId: c.id, at: at(140) });
    expect(claimed.balance).toBe(20);
    expect(claimed.voucher).toMatchObject({ origin: 'game', status: 'ready', title: { en: DEFAULT_GAME.rewardEn } });
    expect(await coinBalance(db(), c.id)).toBe(20);
    expect(await db().notification.count({ where: { customerId: c.id, kind: 'REWARD_UNLOCKED' } })).toBe(1);
    await expect(claimGameReward({ customerId: c.id, at: at(141) })).rejects.toMatchObject({ code: 'NOT_ENOUGH_COINS' });
  });

  it("follows the owner's goal and reward as soon as they are saved, and vouchers already out keep theirs", async () => {
    const c = await makeCustomer({ at: at(-60) });
    await play(c.id, 0, 60, 250);
    expect(await gameState(c.id, at(61))).toMatchObject({ target: 5_000_000, reward: { en: DEFAULT_GAME.rewardEn }, canClaim: false });
    await setGame({ coinTarget: 200, rewardEn: 'A free waffle', rewardBn: 'একটি ফ্রি ওয়াফল', rewardValidDays: 3 });
    expect(await gameState(c.id, at(62))).toMatchObject({ target: 200, reward: { en: 'A free waffle', bn: 'একটি ফ্রি ওয়াফল' }, canClaim: true });
    const { voucher, balance } = await claimGameReward({ customerId: c.id, at: at(63) });
    expect(balance).toBe(50);
    await setGame({ coinTarget: 300, rewardEn: 'A free milkshake', rewardBn: '' });
    const kept = await db().voucher.findUniqueOrThrow({ where: { id: voucher.id } });
    expect(kept.titleEn).toBe('A free waffle');
    expect(kept.expiresAt.getTime() - kept.issuedAt.getTime()).toBeLessThanOrEqual(4 * 86_400_000);
  });

  it('cannot be claimed twice at the same moment with coins for one', async () => {
    await setGame({ coinTarget: 100 });
    const c = await makeCustomer({ at: at(-60) });
    await play(c.id, 0, 50, 150);
    const results = await Promise.allSettled([claimGameReward({ customerId: c.id, at: at(60) }), claimGameReward({ customerId: c.id, at: at(60) })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await coinBalance(db(), c.id)).toBe(50);
  });

  it('cannot be claimed when no reward is set', async () => {
    await setGame({ coinTarget: 100, rewardBn: '', rewardEn: '' });
    const c = await makeCustomer({ at: at(-60) });
    await play(c.id, 0, 50, 120);
    expect((await gameState(c.id, at(51))).reward).toBeNull();
    await expect(claimGameReward({ customerId: c.id, at: at(52) })).rejects.toMatchObject({ code: 'NO_GAME_REWARD' });
  });

  it('tells management who has enough coins, leaving out deleted accounts', async () => {
    await setGame({ coinTarget: 170 });
    const before = (await adminGame(at(200))).stats.readyToClaim;
    const [c, gone] = [await makeCustomer({ at: at(-60) }), await makeCustomer({ at: at(-60) })];
    await play(c.id, 0, 60, 175);
    await play(gone.id, 0, 60, 175);
    expect((await adminGame(at(200))).stats.readyToClaim).toBe(before + 2);
    await db().customer.update({ where: { id: gone.id }, data: { deletedAt: at(100) } });
    await claimGameReward({ customerId: c.id, at: at(61) });
    expect((await adminGame(at(200))).stats.readyToClaim).toBe(before);
  });
});

describe('the coin ledger', () => {
  it('is append-only', async () => {
    const c = await makeCustomer({ at: at(-60) });
    await play(c.id, 0, 10, 5);
    const entry = await db().coinEntry.findFirstOrThrow({ where: { customerId: c.id } });
    await expect(db().coinEntry.update({ where: { id: entry.id }, data: { amount: 500 } })).rejects.toThrow();
    await expect(db().coinEntry.delete({ where: { id: entry.id } })).rejects.toThrow();
  });

  it('records who changed the game settings, and shows the figures to management', async () => {
    await setGame({ coinTarget: 5000, adBonus: 12 });
    const log = await db().auditLog.findFirstOrThrow({ where: { action: 'game.update' }, orderBy: { at: 'desc' } });
    expect(log.after).toMatchObject({ coinTarget: 5000, adBonus: 12 });
    const figures = await adminGame();
    expect(figures.settings).toMatchObject({ coinTarget: 5000, adBonus: 12 });
    expect(figures.stats.runsWeek).toBeGreaterThanOrEqual(0);
  });
});
