import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Management code ends sessions through next/headers, which only exists inside a request.
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

import { closeDb, db } from '@/server/db';
import { activityLog } from '@/server/domain/activity-log';
import { adminCustomerView, assertCustomerVisible, listCustomers } from '@/server/domain/admin-customers';
import { createStaff, listStaff, resetStaffPassword, updateStaff } from '@/server/domain/admin-staff';
import { createCustomer, searchCustomers } from '@/server/domain/customers';
import { dashboardFor } from '@/server/domain/dashboard';
import { verifyLedger } from '@/server/domain/invariants';
import { addStampsAtCounter, undoStamps } from '@/server/domain/stamps';
import { outletScope } from '@/lib/domain/permissions';
import { actorOf, makeBranch, makeStaff, uniquePhone } from './helpers';

/** A branch owner runs "mine"; everything at "theirs" belongs to somebody else and must stay out of sight. */
type Row<T extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<T>>;
let mine: Row<typeof makeBranch>;
let theirs: Row<typeof makeBranch>;
let owner: Row<typeof makeStaff>;
let myCashier: Row<typeof makeStaff>;
let theirCashier: Row<typeof makeStaff>;
let myManager: Row<typeof makeStaff>;
let myCustomer: { id: string; phone: string };
let theirCustomer: { id: string; phone: string };

const viewer = () => ({ role: 'BRANCH_OWNER' as const, branchIds: [mine.id] });
const by = () => ({ id: owner.id, role: 'BRANCH_OWNER' as const, branchIds: [mine.id] });
const ctx = () => ({ requestId: randomUUID(), actor: { type: 'STAFF' as const, id: owner.id }, branchId: mine.id });
const FIRST = 'first-day-2026';

const register = async (branchId: string, staffId: string, name: string) =>
  (await db().$transaction((tx) => createCustomer(tx, { phone: uniquePhone(), name, joinedVia: 'COUNTER', createdById: staffId, branchId }))).customer;
const stamp = (customerId: string, staff: Row<typeof makeStaff>, branchId: string, count = 1) =>
  addStampsAtCounter({ customerId, count, idempotencyKey: randomUUID(), actor: actorOf(staff, branchId) });

beforeAll(async () => {
  [mine, theirs] = [await makeBranch('Mine'), await makeBranch('Theirs')];
  owner = await makeStaff('BRANCH_OWNER', [mine.id]);
  myCashier = await makeStaff('CASHIER', [mine.id]);
  theirCashier = await makeStaff('CASHIER', [theirs.id]);
  myManager = await makeStaff('MANAGER', [mine.id]);
  myCustomer = await register(mine.id, myCashier.id, 'My Customer');
  theirCustomer = await register(theirs.id, theirCashier.id, 'Their Customer');
  await stamp(myCustomer.id, myCashier, mine.id, 2);
  await stamp(theirCustomer.id, theirCashier, theirs.id, 1);
});
afterAll(async () => {
  expect(await verifyLedger(db())).toEqual([]);
  await closeDb();
});

describe('customers a branch owner sees', () => {
  const query = { segment: 'all' as const, sort: 'recent' as const, page: 1, pageSize: 25 };

  it('are the ones registered at their own outlet, in the list, the counts and the search', async () => {
    const list = await listCustomers(db(), { query, viewer: viewer(), now: new Date() });
    expect(list.items.map((c) => c.id)).toEqual([myCustomer.id]);
    expect(list).toMatchObject({ total: 1, counts: { all: 1 } });
    expect(list.items[0].phone).toBe(myCustomer.phone); // their own customers, with the whole number
    expect((await listCustomers(db(), { query: { ...query, q: 'Their Customer' }, viewer: viewer(), now: new Date() })).items).toEqual([]);
    expect((await listCustomers(db(), { query, viewer: { role: 'BRANCH_OWNER', branchIds: [] }, now: new Date() })).total).toBe(0);
  });

  it('open with who added them and where, without the private note', async () => {
    await db().customer.update({ where: { id: myCustomer.id }, data: { internalNote: 'for head office' } });
    const view = await adminCustomerView(db(), { customerId: myCustomer.id, viewer: viewer(), now: new Date() });
    expect(view.profile).toMatchObject({ joinedVia: 'counter', createdBy: { name: myCashier.name, role: 'cashier' }, joinedBranch: { en: 'Mine outlet' }, setupComplete: false, note: null });
    expect((await adminCustomerView(db(), { customerId: myCustomer.id, viewer: { role: 'ADMIN', branchIds: [] }, now: new Date() })).profile.note).toBe('for head office');
  });

  it('never include somebody else\'s, who look like they do not exist', async () => {
    await expect(adminCustomerView(db(), { customerId: theirCustomer.id, viewer: viewer(), now: new Date() })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(assertCustomerVisible(db(), theirCustomer.id, viewer())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(assertCustomerVisible(db(), myCustomer.id, viewer())).resolves.toBeUndefined();
  });

  it('show a masked number when found at the counter, where anyone\'s card can turn up', async () => {
    const [found] = await searchCustomers(db(), { q: theirCustomer.phone, limit: 5, role: 'BRANCH_OWNER', now: new Date() });
    expect(found).toMatchObject({ id: theirCustomer.id, phone: expect.stringContaining('XX') });
  });
});

describe('what a branch owner sees happening', () => {
  it('is the stamps, rewards and new customers of their own outlet, whatever outlet they ask for', async () => {
    const scope = outletScope('BRANCH_OWNER', [mine.id], theirs.id);
    const dashboard = await dashboardFor(db(), { branchIds: scope, now: new Date(), days: 7 });
    expect(dashboard).toMatchObject({ branchIds: [mine.id], totals: { customers: 1, newCustomers: 1, stamps: 2, visits: 1 } });

    const log = await activityLog(db(), { kind: 'counter', branchIds: scope, selfId: owner.id, limit: 50 });
    expect(new Set(log.items.map((i) => i.source === 'counter' && i.customer.id))).toEqual(new Set([myCustomer.id]));
    expect(log.items.map((i) => i.source === 'counter' && i.kind).sort()).toEqual(['joined', 'stamp']);
  });
});

describe('cashier accounts a branch owner manages', () => {
  const data = (patch = {}) => ({ name: 'Hired Cashier', phone: uniquePhone(), role: 'cashier' as const, branchIds: [mine.id], password: FIRST, ...patch });

  it('can be added to their own outlet, and show in their list and activity log', async () => {
    const made = await createStaff({ data: data({ email: 'hired@example.com' }), ctx: ctx(), by: by() });
    expect(made).toMatchObject({ role: 'cashier', email: 'hired@example.com', mustChangePassword: true, branches: [{ id: mine.id }] });
    expect((await listStaff(db(), by(), new Date())).map((s) => s.id).sort()).toEqual([myCashier.id, made.id].sort());
    const log = await activityLog(db(), { kind: 'changes', branchIds: [mine.id], selfId: owner.id, limit: 50 });
    expect(log.items).toContainEqual(expect.objectContaining({ action: 'staff.create', details: { role: 'cashier' }, target: expect.objectContaining({ id: made.id }) }));
  });

  it('cannot be anything but cashiers, or at another outlet', async () => {
    for (const role of ['manager', 'branch_owner'] as const) await expect(createStaff({ data: data({ role }), ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(createStaff({ data: data({ role: 'admin', branchIds: [] }), ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(createStaff({ data: data({ branchIds: [theirs.id] }), ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('can be renamed, switched off and given a new first password, but not promoted or moved away', async () => {
    const made = await createStaff({ data: data(), ctx: ctx(), by: by() });
    await expect(updateStaff({ id: made.id, data: { name: 'Better Name', active: false }, ctx: ctx(), by: by() })).resolves.toMatchObject({ name: 'Better Name', active: false });
    await expect(resetStaffPassword({ id: made.id, password: 'second-try-88', ctx: ctx(), by: by() })).resolves.toMatchObject({ mustChangePassword: true });
    await expect(updateStaff({ id: made.id, data: { role: 'manager' }, ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(updateStaff({ id: made.id, data: { branchIds: [theirs.id] }, ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('never include the accounts of others: another outlet\'s cashier, their own manager, an admin or themself', async () => {
    const admin = await makeStaff('ADMIN');
    for (const target of [theirCashier, myManager, admin]) {
      await expect(updateStaff({ id: target.id, data: { active: false }, ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(resetStaffPassword({ id: target.id, password: 'second-try-88', ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    await expect(updateStaff({ id: owner.id, data: { branchIds: [mine.id, theirs.id] }, ctx: ctx(), by: by() })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('a branch owner at the counter', () => {
  it('is held to the daily limit like a cashier, and cannot undo somebody else\'s stamps', async () => {
    const c = await register(mine.id, myCashier.id, 'Limit Customer');
    const { entry } = await stamp(c.id, myCashier, mine.id, 2);
    await expect(stamp(c.id, owner, mine.id)).rejects.toMatchObject({ code: 'DAILY_LIMIT_REACHED' });
    await expect(undoStamps({ entryId: entry.id, actor: actorOf(owner, mine.id) })).rejects.toMatchObject({ code: 'UNDO_NOT_ALLOWED', details: { reason: 'NOT_YOURS' } });
  });
});
