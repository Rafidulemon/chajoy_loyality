import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { claimGameReward, finishRun, leaderboard, saveGameSettings, startRun, verifyCoins } from '@/server/domain/game';
import { DEFAULT_GAME, LEADERBOARD_SIZE, MAX_COINS_PER_SECOND } from '@/lib/domain/game';
import { makeCustomer, makeStaff } from './helpers';

/**
 * Penguin Run's weekly leaderboard: coins add up over the week's runs, everyone is back at 0 when the next week starts,
 * and other players see no more than a short name. Each test uses a week of its own, so they do not see each other's runs.
 */

const WEEK = 7 * 86_400_000;
/** Midnight at the start of a Sunday in Dhaka. */
const SUNDAY = Date.parse('2027-01-02T18:00:00.000Z');
const week = (n: number) => (hours: number) => new Date(SUNDAY + n * WEEK + hours * 3_600_000);

/** A run that ends at `end` after ten minutes, and picks up this many coins. */
async function play(customerId: string, end: Date, coins: number, missed = 0, seconds = 600) {
  const { runId } = await startRun({ customerId, at: new Date(end.getTime() - seconds * 1000) });
  return finishRun({ customerId, runId, data: { coins, missed, distance: 100 }, at: end });
}

afterAll(async () => {
  expect(await verifyCoins(db())).toEqual([]);
  await closeDb();
});

describe('the weekly leaderboard', () => {
  it("adds up a week's coins and ranks the players", async () => {
    const at = week(0);
    const [a, b, c] = [await makeCustomer({ name: 'Tanvir Hasan' }), await makeCustomer({ name: 'Nusrat Jahan' }), await makeCustomer({ name: 'Rafi' })];
    expect(await play(a.id, at(10), 55)).toMatchObject({ credited: 55, weekCoins: 55, weekRank: 1 });
    expect(await play(b.id, at(11), 70)).toMatchObject({ weekCoins: 70, weekRank: 1 });
    expect(await play(a.id, at(12), 55, 1)).toMatchObject({ credited: 55, penalty: 25, weekCoins: 85, weekRank: 1 });
    const board = await leaderboard(b.id, at(13));
    expect(board).toMatchObject({ weekStart: at(0).toISOString(), weekEnd: at(7 * 24).toISOString(), players: 2, you: { rank: 2, coins: 70 } });
    expect(board.top).toEqual([
      { rank: 1, name: 'Tanvir H.', coins: 85, you: false },
      { rank: 2, name: 'Nusrat J.', coins: 70, you: true },
    ]);
    // Somebody who has not played sees the list, and no place of their own.
    expect(await leaderboard(c.id, at(13))).toMatchObject({ players: 2, you: { rank: null, coins: 0 } });
  });

  it('puts everyone back to 0 when the week ends, and keeps the coins they saved', async () => {
    const [at, next] = [week(2), week(3)];
    const a = await makeCustomer();
    const last = new Date(next(0).getTime() - 1000);
    expect((await play(a.id, last, 50)).balance).toBe(50);
    expect((await leaderboard(a.id, last)).you).toEqual({ rank: 1, coins: 50 });
    expect(await leaderboard(a.id, next(0))).toMatchObject({ weekStart: next(0).toISOString(), top: [], players: 0, you: { rank: null, coins: 0 } });
    // The first run of the new week starts from 0 again, on top of the same coins.
    expect(await play(a.id, next(1), 12)).toMatchObject({ weekCoins: 12, balance: 62 });
    expect((await leaderboard(a.id, at(5))).you.coins).toBe(50);
  });

  it('counts a run in the week it ends in', async () => {
    const next = week(5);
    const a = await makeCustomer();
    await play(a.id, new Date(next(0).getTime() + 20_000), 30, 0, 60);
    expect((await leaderboard(a.id, next(1))).you.coins).toBe(30);
    expect((await leaderboard(a.id, new Date(next(0).getTime() - 1))).you.coins).toBe(0);
  });

  it('counts no more than the length of the run allows', async () => {
    const at = week(7);
    const a = await makeCustomer();
    await play(a.id, at(1), 99_999, 0, 10);
    expect((await leaderboard(a.id, at(2))).you.coins).toBe(10 * MAX_COINS_PER_SECOND);
  });

  it('places a tie by who got there first, and leaves out deleted accounts and empty hands', async () => {
    const at = week(9);
    const [first, second, gone, none] = [await makeCustomer({ name: 'First' }), await makeCustomer({ name: 'Second' }), await makeCustomer({ name: 'Gone' }), await makeCustomer({ name: 'None' })];
    await play(second.id, at(3), 20);
    await play(first.id, at(2), 20);
    await play(gone.id, at(4), 90);
    await play(none.id, at(4), 0);
    await db().customer.update({ where: { id: gone.id }, data: { deletedAt: at(5) } });
    const board = await leaderboard(second.id, at(6));
    expect(board.top.map((r) => r.name)).toEqual(['First', 'Second']);
    expect(board.players).toBe(2);
  });

  it('does not hold it against a player that they spent coins on the reward', async () => {
    const at = week(13);
    const owner = await makeStaff('ADMIN');
    const a = await makeCustomer();
    await play(a.id, at(1), 150);
    await saveGameSettings({ data: { ...DEFAULT_GAME, coinTarget: 100 }, ctx: { requestId: randomUUID(), actor: { type: 'STAFF', id: owner.id } } });
    expect((await claimGameReward({ customerId: a.id, at: at(2) })).balance).toBe(50);
    await db().setting.deleteMany({ where: { key: 'game' } });
    expect((await leaderboard(a.id, at(3))).you).toEqual({ rank: 1, coins: 150 });
  });

  it('lists the best ten, and still tells a player further down their own place', async () => {
    const at = week(11);
    const people = await Promise.all(Array.from({ length: LEADERBOARD_SIZE + 2 }, () => makeCustomer()));
    await Promise.all(people.map((p, i) => play(p.id, at(1 + i), 100 - i * 5)));
    const last = people[people.length - 1];
    const board = await leaderboard(last.id, at(20));
    expect(board.top).toHaveLength(LEADERBOARD_SIZE);
    expect(board.top.some((r) => r.you)).toBe(false);
    expect(board).toMatchObject({ players: people.length, you: { rank: people.length, coins: 100 - (people.length - 1) * 5 } });
    expect(Object.keys(board.top[0]).sort()).toEqual(['coins', 'name', 'rank', 'you']);
  });
});
