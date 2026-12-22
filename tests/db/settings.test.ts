import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Staff sessions set a cookie, which only exists inside a request.
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

import { startStaffSession } from '@/server/auth/session';
import { closeDb, db } from '@/server/db';
import { getCustomerRow } from '@/server/domain/customers';
import { verifyLedger } from '@/server/domain/invariants';
import { readSettings, saveSettings } from '@/server/domain/settings';
import { addStampsAtCounter, undoStamps } from '@/server/domain/stamps';
import { settingsSave } from '@/lib/contracts/schemas';
import { DEFAULT_SETTINGS, type AppSettings } from '@/lib/domain/settings';
import { actorOf, makeBranch, makeCustomer, makeStaff, resetProgram, setProgram } from './helpers';

let owner: Awaited<ReturnType<typeof makeStaff>>;
let cashier: Awaited<ReturnType<typeof makeStaff>>;
let branch: Awaited<ReturnType<typeof makeBranch>>;
const ctx = () => ({ requestId: randomUUID(), actor: { type: 'STAFF' as const, id: owner.id } });
const save = (patch: Partial<AppSettings>) => saveSettings({ data: { ...DEFAULT_SETTINGS, ...patch }, ctx: ctx() });
const MIN = 60_000;
const DAY = 86_400_000;

beforeAll(async () => {
  branch = await makeBranch('Settings');
  owner = await makeStaff('OWNER');
  cashier = await makeStaff('CASHIER', [branch.id]);
});
afterEach(async () => {
  await db().setting.deleteMany({ where: { key: 'app' } });
  await resetProgram();
});
afterAll(async () => {
  expect(await verifyLedger(db())).toEqual([]);
  await closeDb();
});

describe('the owner settings', () => {
  it('are the defaults until saved, and saving records only what changed', async () => {
    expect(await readSettings()).toEqual(DEFAULT_SETTINGS);
    const saved = await save({ contactPhone: '+8801712345678', undoMinutes: 15 });
    expect(saved).toMatchObject({ contactPhone: '+8801712345678', undoMinutes: 15, rewardValidDays: 30 });
    const audit = await db().auditLog.findFirstOrThrow({ where: { action: 'settings.update' }, orderBy: { at: 'desc' } });
    expect(audit.before).toEqual({ contactPhone: null, undoMinutes: 10 });
    expect(audit.after).toEqual({ contactPhone: '+8801712345678', undoMinutes: 15 });
    const count = await db().auditLog.count({ where: { action: 'settings.update' } });
    await save({ contactPhone: '+8801712345678', undoMinutes: 15 });
    expect(await db().auditLog.count({ where: { action: 'settings.update' } })).toBe(count);
  });

  it('validates the request: a local phone becomes E.164, links must be https, numbers within limits', () => {
    const ok = settingsSave.parse({ ...DEFAULT_SETTINGS, contactPhone: '01712-345678', facebookUrl: 'https://facebook.com/chajoy', helpUrl: '' });
    expect(ok.contactPhone).toBe('+8801712345678');
    expect(ok.helpUrl).toBeNull();
    expect(settingsSave.safeParse({ ...DEFAULT_SETTINGS, contactPhone: '12345' }).success).toBe(false);
    expect(settingsSave.safeParse({ ...DEFAULT_SETTINGS, facebookUrl: 'http://facebook.com/chajoy' }).success).toBe(false);
    expect(settingsSave.safeParse({ ...DEFAULT_SETTINGS, undoMinutes: 0 }).success).toBe(false);
    expect(settingsSave.safeParse({ ...DEFAULT_SETTINGS, rewardValidDays: 400 }).success).toBe(false);
  });

  it('a card reward lasts as many days as the setting says', async () => {
    await save({ rewardValidDays: 45 });
    await setProgram({ stampsRequired: 2, dailyLimit: 0 });
    const c = await makeCustomer();
    const r = await addStampsAtCounter({ customerId: c.id, count: 1, idempotencyKey: randomUUID(), actor: actorOf(cashier, branch.id) });
    expect(r.vouchers).toHaveLength(1);
    expect(r.vouchers[0].expiresAt.getTime() - r.vouchers[0].issuedAt.getTime()).toBe(45 * DAY);
  });

  it('the undo window follows the setting', async () => {
    await save({ undoMinutes: 2 });
    const c = await makeCustomer();
    const at = new Date();
    const r = await addStampsAtCounter({ customerId: c.id, count: 1, idempotencyKey: randomUUID(), actor: actorOf(cashier, branch.id), at });
    await expect(undoStamps({ entryId: r.entry.id, actor: actorOf(cashier, branch.id), at: new Date(at.getTime() + 3 * MIN) })).rejects.toMatchObject({ code: 'UNDO_NOT_ALLOWED' });
    await save({ undoMinutes: 5 });
    await expect(undoStamps({ entryId: r.entry.id, actor: actorOf(cashier, branch.id), at: new Date(at.getTime() + 3 * MIN) })).resolves.toBeTruthy();
  });

  it('a customer counts as inactive after the set number of days', async () => {
    const c = await makeCustomer({ at: new Date(Date.now() - 20 * DAY) });
    expect((await getCustomerRow(db(), c.id, 'OWNER', new Date())).status).toBe('active');
    await save({ inactiveAfterDays: 14 });
    expect((await getCustomerRow(db(), c.id, 'OWNER', new Date())).status).toBe('inactive');
  });

  it('new staff sessions use the idle time from the settings', async () => {
    await save({ staffIdleMinutes: 45 });
    await startStaffSession(cashier.id, branch.id, { ipHash: null, userAgent: null });
    const s = await db().session.findFirstOrThrow({ where: { staffId: cashier.id }, orderBy: { createdAt: 'desc' } });
    expect(s.idleMinutes).toBe(45);
  });
});
