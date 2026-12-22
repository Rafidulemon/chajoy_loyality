import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { createBranch, updateBranch } from '@/server/domain/admin-branches';
import { activityLog } from '@/server/domain/activity-log';
import { setSmsBalance, smsOverview } from '@/server/domain/admin-sms';
import { verifyLedger } from '@/server/domain/invariants';
import { addStampsAtCounter, adjustStamps } from '@/server/domain/stamps';
import { branchCreate, branchUpdate } from '@/lib/contracts/schemas';
import type { BranchCreate } from '@/lib/contracts/schemas';
import { actorOf, makeBranch, makeCustomer, makeStaff } from './helpers';

let owner: Awaited<ReturnType<typeof makeStaff>>;
let here: Awaited<ReturnType<typeof makeBranch>>;
let there: Awaited<ReturnType<typeof makeBranch>>;
let manager: Awaited<ReturnType<typeof makeStaff>>;
let cashierHere: Awaited<ReturnType<typeof makeStaff>>;
let cashierThere: Awaited<ReturnType<typeof makeStaff>>;
const ctxOf = (staffId: string, branchId: string | null = null) => ({ requestId: randomUUID(), actor: { type: 'STAFF' as const, id: staffId }, branchId });

const outlet = (patch: Partial<BranchCreate> = {}): BranchCreate => ({
  nameBn: 'পরীক্ষা আউটলেট',
  nameEn: `Test Outlet ${randomUUID().slice(0, 6)}`,
  addressBn: 'রোড ১, ঢাকা',
  addressEn: 'Road 1, Dhaka',
  latitude: 23.78,
  longitude: 90.4,
  openMinute: 600,
  closeMinute: 1320,
  ...patch,
});

beforeAll(async () => {
  owner = await makeStaff('OWNER');
  here = await makeBranch('Here');
  there = await makeBranch('There');
  manager = await makeStaff('MANAGER', [here.id]);
  cashierHere = await makeStaff('CASHIER', [here.id]);
  cashierThere = await makeStaff('CASHIER', [there.id]);
});
afterAll(async () => {
  expect(await verifyLedger(db())).toEqual([]);
  await closeDb();
});

describe('adding and editing outlets (MG-18)', () => {
  it('adds an open outlet with a slug from its English name, the next chip colour and an audit entry', async () => {
    const made = await createBranch({ data: outlet({ nameEn: 'Uttara Sector 99' }), ctx: ctxOf(owner.id) });
    expect(made.active).toBe(true);
    expect(made.slug).toMatch(/^uttara-sector-99(-\d+)?$/);
    expect(['#97C334', '#F5D900', '#FF8A9A', '#C5E47D']).toContain(made.chip);
    expect(made.openMinute).toBe(600);
    const audit = await db().auditLog.findFirstOrThrow({ where: { action: 'branch.create', entityId: made.id } });
    expect(audit.actorId).toBe(owner.id);
    expect(audit.branchId).toBe(made.id);
  });

  it('gives a second outlet with the same name its own slug', async () => {
    const name = `Twin ${randomUUID().slice(0, 6)}`;
    const a = await createBranch({ data: outlet({ nameEn: name }), ctx: ctxOf(owner.id) });
    const b = await createBranch({ data: outlet({ nameEn: name }), ctx: ctxOf(owner.id) });
    expect(b.slug).not.toBe(a.slug);
    expect(b.slug.startsWith(a.slug)).toBe(true);
  });

  it('changes only the fields sent and logs hours alone as branch.hours', async () => {
    const made = await createBranch({ data: outlet(), ctx: ctxOf(owner.id) });
    const renamed = await updateBranch({ id: made.id, data: { nameEn: 'Renamed', latitude: 23.8 }, ctx: ctxOf(owner.id) });
    expect(renamed.name.en).toBe('Renamed');
    expect(renamed.lat).toBe(23.8);
    expect(renamed.address.en).toBe('Road 1, Dhaka');
    const update = await db().auditLog.findFirstOrThrow({ where: { action: 'branch.update', entityId: made.id } });
    expect(update.before).toEqual({ nameEn: made.name.en, latitude: 23.78 });
    expect(update.after).toEqual({ nameEn: 'Renamed', latitude: 23.8 });

    await updateBranch({ id: made.id, data: { openMinute: 540, closeMinute: 1380 }, ctx: ctxOf(owner.id) });
    expect(await db().auditLog.count({ where: { action: 'branch.hours', entityId: made.id } })).toBe(1);
  });

  it('refuses an unknown outlet', async () => {
    await expect(updateBranch({ id: randomUUID(), data: { nameEn: 'Nope' }, ctx: ctxOf(owner.id) })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('validates the request: coordinates inside Bangladesh, hours in order, both times together', () => {
    expect(branchCreate.safeParse(outlet()).success).toBe(true);
    expect(branchCreate.safeParse(outlet({ latitude: 90.4, longitude: 23.78 })).success).toBe(false);
    expect(branchCreate.safeParse(outlet({ openMinute: 1320, closeMinute: 600 })).success).toBe(false);
    expect(branchUpdate.safeParse({}).success).toBe(false);
    expect(branchUpdate.safeParse({ openMinute: 600 }).success).toBe(false);
    expect(branchUpdate.safeParse({ openMinute: 600, closeMinute: 1200 }).success).toBe(true);
    expect(branchUpdate.safeParse({ addressEn: 'New road' }).success).toBe(true);
  });
});

describe('the activity log (MG-23)', () => {
  it('merges counter work and management changes, newest first, with names', async () => {
    const customer = await makeCustomer({ name: 'Log Customer' });
    await addStampsAtCounter({ customerId: customer.id, count: 1, idempotencyKey: randomUUID(), actor: actorOf(cashierHere, here.id) });
    await adjustStamps({ customerId: customer.id, delta: 2, reason: 'log test', actor: actorOf(owner, null), ctx: ctxOf(owner.id) });

    const log = await activityLog(db(), { kind: 'all', branchIds: null, selfId: owner.id, limit: 100 });
    const stamp = log.items.find((i) => i.source === 'counter' && i.kind === 'stamp' && i.customer.id === customer.id);
    expect(stamp && stamp.source === 'counter' && stamp.staff?.id).toBe(cashierHere.id);
    const adjust = log.items.find((i) => i.source === 'change' && i.action === 'stamps.adjust' && i.target.id === customer.id);
    expect(adjust && adjust.source === 'change' && adjust.details).toMatchObject({ delta: 2, reason: 'log test' });
    expect(adjust && adjust.source === 'change' && adjust.target.name).toBe('Log Customer');
    expect(adjust && adjust.source === 'change' && adjust.actor).toMatchObject({ kind: 'staff', id: owner.id, role: 'owner' });
    // The adjustment shows once, from the audit log, not a second time from the ledger.
    expect(log.items.some((i) => i.source === 'counter' && i.kind === 'adjust' && i.customer.id === customer.id)).toBe(false);
    const times = log.items.map((i) => i.at);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it('filters by kind and by staff member', async () => {
    const customer = await makeCustomer();
    await addStampsAtCounter({ customerId: customer.id, count: 1, idempotencyKey: randomUUID(), actor: actorOf(cashierThere, there.id) });
    const counter = await activityLog(db(), { kind: 'counter', branchIds: null, selfId: owner.id, staffId: cashierThere.id, limit: 50 });
    expect(counter.items.length).toBeGreaterThan(0);
    expect(counter.items.every((i) => i.source === 'counter' && i.staff?.id === cashierThere.id)).toBe(true);
    const changes = await activityLog(db(), { kind: 'changes', branchIds: null, selfId: owner.id, limit: 50 });
    expect(changes.items.every((i) => i.source === 'change')).toBe(true);
  });

  it('shows a manager their own outlets and their own changes, not other outlets', async () => {
    const customer = await makeCustomer();
    await addStampsAtCounter({ customerId: customer.id, count: 1, idempotencyKey: randomUUID(), actor: actorOf(cashierThere, there.id) });
    await updateBranch({ id: there.id, data: { addressEn: 'Elsewhere road' }, ctx: ctxOf(owner.id) });
    await updateBranch({ id: here.id, data: { addressEn: 'Here road' }, ctx: ctxOf(owner.id) });

    const log = await activityLog(db(), { kind: 'all', branchIds: [here.id], selfId: manager.id, limit: 100 });
    expect(log.items.some((i) => i.source === 'counter' && i.customer.id === customer.id)).toBe(false);
    expect(log.items.some((i) => i.source === 'change' && i.target.id === there.id)).toBe(false);
    expect(log.items.some((i) => i.source === 'change' && i.target.id === here.id && i.action === 'branch.update')).toBe(true);
  });

  it('pages back in time without losing rows', async () => {
    // One stamp each for five customers, so the daily limit never gets in the way.
    for (let i = 0; i < 5; i++) {
      const customer = await makeCustomer();
      await addStampsAtCounter({ customerId: customer.id, count: 1, idempotencyKey: randomUUID(), actor: actorOf(cashierHere, here.id) });
    }
    const all = await activityLog(db(), { kind: 'counter', branchIds: [here.id], selfId: owner.id, staffId: cashierHere.id, limit: 200 });
    const seen = new Map<string, string>();
    let before: Date | undefined;
    for (let page = 0; page < 50; page++) {
      const p = await activityLog(db(), { kind: 'counter', branchIds: [here.id], selfId: owner.id, staffId: cashierHere.id, before, limit: 2 });
      for (const i of p.items) seen.set(i.id, i.at);
      if (!p.nextBefore) break;
      before = new Date(p.nextBefore);
    }
    expect([...seen.keys()].sort()).toEqual(all.items.map((i) => i.id).sort());
  });
});

describe('setting the SMS balance', () => {
  it('stores the number, logs the old and new value, and shows in the overview and the activity log', async () => {
    const before = (await smsOverview(db(), new Date())).balance;
    await setSmsBalance({ balance: 1234, ctx: ctxOf(owner.id) });
    expect((await smsOverview(db(), new Date())).balance).toBe(1234);
    const log = await activityLog(db(), { kind: 'changes', branchIds: null, selfId: owner.id, limit: 20 });
    const entry = log.items.find((i) => i.source === 'change' && i.action === 'sms.balance');
    expect(entry && entry.source === 'change' && entry.details).toEqual({ balance: 1234, was: before });
    await setSmsBalance({ balance: before, ctx: ctxOf(owner.id) });
  });
});
