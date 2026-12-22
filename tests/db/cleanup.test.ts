import { randomBytes } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { purgeStaleSignIns } from '@/server/domain/cleanup';
import { makeStaff, uniquePhone } from './helpers';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

afterAll(closeDb);

async function otp(expiresAt: Date) {
  return db().otpChallenge.create({ data: { purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), codeHash: 'x', expiresAt, createdAt: new Date(expiresAt.getTime() - 300_000) } });
}
async function session(staffId: string, data: { expiresAt: Date; revokedAt?: Date }) {
  return db().session.create({ data: { tokenHash: randomBytes(16).toString('hex'), staffId, ...data } });
}

describe('purging stale sign-in rows', () => {
  it('deletes codes a day past expiry and sessions a month past expiry or sign-out, and keeps the rest', async () => {
    const staff = await makeStaff('CASHIER');
    const oldCode = await otp(ago(2));
    const recentCode = await otp(ago(0.5));
    const live = await session(staff.id, { expiresAt: new Date(Date.now() + DAY) });
    const expiredLongAgo = await session(staff.id, { expiresAt: ago(40) });
    const signedOutLongAgo = await session(staff.id, { expiresAt: new Date(Date.now() + DAY), revokedAt: ago(40) });
    const signedOutRecently = await session(staff.id, { expiresAt: new Date(Date.now() + DAY), revokedAt: ago(3) });

    const result = await purgeStaleSignIns();
    expect(result.otpChallenges).toBeGreaterThanOrEqual(1);
    expect(result.sessions).toBeGreaterThanOrEqual(2);

    const otpLeft = new Set((await db().otpChallenge.findMany({ where: { id: { in: [oldCode.id, recentCode.id] } } })).map((r) => r.id));
    expect(otpLeft).toEqual(new Set([recentCode.id]));
    const sessionsLeft = new Set((await db().session.findMany({ where: { staffId: staff.id } })).map((r) => r.id));
    expect(sessionsLeft).toEqual(new Set([live.id, signedOutRecently.id]));
    expect(sessionsLeft.has(expiredLongAgo.id) || sessionsLeft.has(signedOutLongAgo.id)).toBe(false);
  });
});
