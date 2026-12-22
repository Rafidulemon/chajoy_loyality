import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { dashboardFor } from '@/server/domain/dashboard';
import { verifyLedger } from '@/server/domain/invariants';
import { addStampsAtCounter } from '@/server/domain/stamps';
import { dhakaDayKey } from '@/lib/domain/time';
import { actorOf, makeBranch, makeCustomer, makeStaff } from './helpers';

let a: Awaited<ReturnType<typeof makeBranch>>;
let b: Awaited<ReturnType<typeof makeBranch>>;
let cashierA: Awaited<ReturnType<typeof makeStaff>>;
let cashierB: Awaited<ReturnType<typeof makeStaff>>;
const stamp = (customerId: string, cashier: typeof cashierA, branchId: string, count = 1) =>
  addStampsAtCounter({ customerId, count, idempotencyKey: randomUUID(), actor: actorOf(cashier, branchId) });

beforeAll(async () => {
  a = await makeBranch('Dash A');
  b = await makeBranch('Dash B');
  cashierA = await makeStaff('CASHIER', [a.id]);
  cashierB = await makeStaff('CASHIER', [b.id]);
  // Two customers at A (one of them twice: a second customer of the same day is still one visit each), one at B.
  const c1 = await makeCustomer();
  const c2 = await makeCustomer();
  const c3 = await makeCustomer();
  await db().customer.update({ where: { id: c1.id }, data: { joinedBranchId: a.id } });
  await stamp(c1.id, cashierA, a.id, 2);
  await stamp(c2.id, cashierA, a.id);
  await stamp(c3.id, cashierB, b.id);
});
afterAll(async () => {
  expect(await verifyLedger(db())).toEqual([]);
  await closeDb();
});

describe('the dashboard', () => {
  it('for one outlet counts only that outlet, today included', async () => {
    const d = await dashboardFor(db(), { branchIds: [a.id], now: new Date(), days: 30 });
    expect(d.days).toBe(30);
    expect(d.totals).toMatchObject({ stamps: 3, visits: 2, activeMembers: 2, customers: 1 });
    const today = d.daily[d.daily.length - 1];
    expect(today.day).toBe(dhakaDayKey(new Date()));
    expect(today).toMatchObject({ stamps: 3, visits: 2 });
    expect(d.daily).toHaveLength(30);
    expect(d.outlets).toEqual([]); // a single outlet needs no comparison
    expect(d.hours.reduce((sum, h) => sum + h.count, 0)).toBe(2); // two stamp actions at the counter
    expect(d.weekdays.reduce((sum, w) => sum + w.visits, 0)).toBe(2);
  });

  it('for all outlets compares them, busiest first, and covers both', async () => {
    const d = await dashboardFor(db(), { branchIds: [a.id, b.id], now: new Date(), days: 7 });
    expect(d.daily).toHaveLength(7);
    expect(d.totals).toMatchObject({ stamps: 4, visits: 3 });
    expect(d.outlets.map((o) => o.id)).toEqual([a.id, b.id]);
    expect(d.outlets[0]).toMatchObject({ stamps: 3, visits: 2, newCustomers: 1 }); // c1 joined at A today
    expect(d.outlets[1]).toMatchObject({ stamps: 1, visits: 1 });
  });

  it('names the members with the most visits in the period', async () => {
    const d = await dashboardFor(db(), { branchIds: [a.id, b.id], now: new Date(), days: 30 });
    expect(d.topCustomers.length).toBe(3);
    expect(d.topCustomers.every((c) => c.visits === 1)).toBe(true);
  });
});
