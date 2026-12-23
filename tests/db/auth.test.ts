import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// next/headers only works inside a request, so give the session code an in-memory cookie jar.
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, opts?: { maxAge?: number }) => {
      if (!value || opts?.maxAge === 0) jar.delete(name);
      else jar.set(name, value);
    },
  }),
}));

import { verifyPhone } from '@/server/auth/customer';
import { consumeOtp, issueOtp, OTP_RESEND_SEC, OTP_TTL_SEC } from '@/server/auth/otp';
import { randomUUID } from 'node:crypto';
import { endSession, readCustomerSession, readStaffSession, revokeAllSessions, startCustomerSession, startStaffSession } from '@/server/auth/session';
import { approveOverride, changeOwnPassword, completeStaffLogin, loginWithPassword, resolveBranch, switchOutlet } from '@/server/auth/staff';
import { closeDb, db } from '@/server/db';
import { requireStaff } from '@/server/auth/guard';
import { staffContext } from '@/server/domain/audit';
import { addStampsAtCounter } from '@/server/domain/stamps';
import { actorOf, makeBranch, makeCustomer, makeStaff, uniquePhone } from './helpers';

const CODE = '135792'; // DEV_OTP_CODE in vitest.config.mts (fixed OTP mode)
const PASSWORD = 'mango-lassi-42';
const WRONG = 'not-the-one-9';
const meta = { ipHash: 'test-ip', userAgent: 'vitest' };
const sec = (s: number) => new Date(Date.now() + s * 1000);

let branch: Awaited<ReturnType<typeof makeBranch>>;
let other: Awaited<ReturnType<typeof makeBranch>>;

beforeAll(async () => {
  branch = await makeBranch('Auth');
  other = await makeBranch('Auth other');
});
beforeEach(() => jar.clear());
afterAll(() => closeDb());

describe('one-time codes (BR-16, NF-06)', () => {
  it('issues a code that works once', async () => {
    const phone = uniquePhone();
    const { challengeId, expiresInSec } = await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null });
    expect(expiresInSec).toBe(OTP_TTL_SEC);
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: CODE })).resolves.toMatchObject({ phone });
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: CODE })).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('refuses a wrong code and stores no plain code', async () => {
    const { challengeId } = await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash: null });
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: '000000' })).rejects.toMatchObject({ code: 'OTP_INVALID' });
    const row = await db().otpChallenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(row.attempts).toBe(1);
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/); // a keyed hash, never the code itself
  });

  it('burns the challenge after five wrong codes, even for the right code afterwards', async () => {
    const { challengeId } = await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash: null });
    for (let i = 0; i < 5; i++) await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: '111111' })).rejects.toMatchObject({ code: 'OTP_INVALID' });
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: CODE })).rejects.toMatchObject({ code: 'OTP_TOO_MANY_ATTEMPTS' });
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: CODE })).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('expires after five minutes', async () => {
    const { challengeId } = await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash: null });
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId, code: CODE, now: sec(OTP_TTL_SEC + 5) })).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('cannot be used for a different purpose, and unknown ids look the same as wrong codes', async () => {
    const { challengeId } = await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash: null });
    await expect(consumeOtp({ purpose: 'STAFF_LOGIN', challengeId, code: CODE })).rejects.toMatchObject({ code: 'OTP_INVALID' });
    await expect(consumeOtp({ purpose: 'CUSTOMER_LOGIN', challengeId: '00000000-0000-4000-8000-000000000000', code: CODE })).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('allows one code every 30 seconds and five an hour per phone', async () => {
    const phone = uniquePhone();
    const start = Date.now();
    await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null, now: new Date(start) });
    await expect(issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null, now: new Date(start + 10_000) })).rejects.toMatchObject({ code: 'OTP_RATE_LIMITED', retryAfter: OTP_RESEND_SEC - 10 });
    for (let i = 1; i < 5; i++) await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null, now: new Date(start + i * 31_000) });
    await expect(issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null, now: new Date(start + 6 * 31_000) })).rejects.toMatchObject({ code: 'OTP_RATE_LIMITED' });
  });

  it('limits one network address to twenty codes an hour', async () => {
    const start = Date.now();
    const ipHash = `ip-${start}`;
    for (let i = 0; i < 20; i++) await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash, now: new Date(start + i) });
    await expect(issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash, now: new Date(start + 100) })).rejects.toMatchObject({ code: 'OTP_RATE_LIMITED' });
  });
});

describe('customer sessions', () => {
  const signUp = async (phone: string, at = 0) => verifyPhone({ challengeId: (await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null, now: sec(at) })).challengeId, code: CODE, ...meta });

  it('end on sign-out, on sign-out everywhere, after 90 days and when the customer is deleted', async () => {
    const phone = uniquePhone();
    const { customerId } = await signUp(phone);
    expect(await readCustomerSession()).not.toBeNull();
    expect(await readCustomerSession(new Date(Date.now() + 91 * 86_400_000))).toBeNull();

    await endSession('customer');
    expect(await readCustomerSession()).toBeNull();

    await signUp(phone, 40);
    const token = jar.get('cj_c')!;
    await revokeAllSessions({ customerId });
    jar.set('cj_c', token); // the same cookie, now revoked on the server
    expect(await readCustomerSession()).toBeNull();

    await signUp(phone, 80);
    await db().customer.update({ where: { id: customerId }, data: { deletedAt: new Date() } });
    expect(await readCustomerSession()).toBeNull();
  });

  it('do not accept a made-up cookie', async () => {
    jar.set('cj_c', 'a'.repeat(43));
    expect(await readCustomerSession()).toBeNull();
    jar.set('cj_c', 'short');
    expect(await readCustomerSession()).toBeNull();
  });
});

describe('staff sign-in (CA-18, MG-21)', () => {
  it('signs a cashier in with phone and password at their own outlet', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta })).resolves.toEqual({ status: 'ok', staffId: cashier.id });
    const session = await readStaffSession();
    expect(session).toMatchObject({ branchId: branch.id, allowedBranchIds: [branch.id], staff: { id: cashier.id, role: 'CASHIER' } });
    // The sign-in is a Session row, and the person shows as seen just now.
    expect(await db().session.count({ where: { staffId: cashier.id, revokedAt: null } })).toBe(1);
    expect((await db().staff.findUniqueOrThrow({ where: { id: cashier.id } })).lastSeenAt).not.toBeNull();
  });

  it('says the same thing for a wrong password, an unknown number and a switched-off account', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    const off = await makeStaff('CASHIER', [branch.id], { password: PASSWORD, active: false });
    const attempts = [
      () => loginWithPassword({ phone: cashier.phone, password: WRONG, ...meta }),
      () => loginWithPassword({ phone: uniquePhone(), password: PASSWORD, ...meta }),
      () => loginWithPassword({ phone: off.phone, password: PASSWORD, ...meta }),
    ];
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', status: 422 });
    }
    expect(await readStaffSession()).toBeNull();
  });

  it('locks the account for 15 minutes after five wrong passwords, even for the right one', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    for (let i = 0; i < 5; i++) await expect(loginWithPassword({ phone: cashier.phone, password: WRONG, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta })).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED', status: 429 });
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta, now: sec(14 * 60) })).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' });
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta, now: sec(16 * 60) })).resolves.toMatchObject({ status: 'ok' });
    expect((await db().staff.findUniqueOrThrow({ where: { id: cashier.id } })).failedLogins).toBe(0);
  });

  it('counts only consecutive failures: a right password resets the count', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    for (let i = 0; i < 4; i++) await expect(loginWithPassword({ phone: cashier.phone, password: WRONG, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta });
    for (let i = 0; i < 4; i++) await expect(loginWithPassword({ phone: cashier.phone, password: WRONG, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta })).resolves.toMatchObject({ status: 'ok' });
  });

  it('asks a manager for an SMS code after the password, and only then signs them in', async () => {
    const manager = await makeStaff('MANAGER', [branch.id], { password: PASSWORD });
    const step1 = await loginWithPassword({ phone: manager.phone, password: PASSWORD, ...meta });
    expect(step1.status).toBe('otp_required');
    expect(await readStaffSession()).toBeNull(); // the password alone is not enough

    if (step1.status !== 'otp_required') throw new Error('expected a code step');
    await expect(completeStaffLogin({ challengeId: step1.challengeId, code: '000000', ...meta })).rejects.toMatchObject({ code: 'OTP_INVALID' });
    await completeStaffLogin({ challengeId: step1.challengeId, code: CODE, ...meta });
    expect(await readStaffSession()).toMatchObject({ staff: { id: manager.id, role: 'MANAGER' }, branchId: branch.id });
  });

  it('does not let a customer code be used as a staff code', async () => {
    const manager = await makeStaff('MANAGER', [branch.id], { password: PASSWORD });
    const { challengeId } = await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: manager.phone, ipHash: null });
    await expect(completeStaffLogin({ challengeId, code: CODE, ...meta })).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('locks a staff session after 30 minutes without a request, and after 12 hours whatever happens', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta });
    // (a successful read refreshes "last seen", so check the idle case first, on the untouched session)
    expect(await readStaffSession(sec(31 * 60))).toBeNull();
    expect(await readStaffSession(sec(29 * 60))).not.toBeNull();
    expect(await readStaffSession(sec(13 * 3600))).toBeNull();
  });

  it('stays signed in for 30 days without the idle lock when "Remember me" was ticked', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, remember: true, ...meta });
    expect(await readStaffSession(sec(29 * 86_400))).not.toBeNull();
    expect(await readStaffSession(sec(31 * 86_400))).toBeNull();

    // The choice carries through the code step for everyone who has one.
    const owner = await makeStaff('BRANCH_OWNER', [branch.id], { password: PASSWORD });
    const step = await loginWithPassword({ phone: owner.phone, password: PASSWORD, ...meta });
    if (step.status !== 'otp_required') throw new Error('expected a code step');
    await completeStaffLogin({ challengeId: step.challengeId, code: CODE, remember: true, ...meta });
    expect(await readStaffSession(sec(2 * 86_400))).toMatchObject({ staff: { id: owner.id, role: 'BRANCH_OWNER' }, branchId: branch.id });
  });

  it('asks for an own password before anything else after signing in with the first one', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD, mustChangePassword: true });
    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta });
    await expect(requireStaff('counter.work')).rejects.toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED', status: 403 });
    const session = await requireStaff(undefined, true);

    const change = (currentPassword: string, newPassword: string) => changeOwnPassword({ staffId: cashier.id, sessionId: session.sessionId, currentPassword, newPassword });
    await expect(change(WRONG, 'my-own-secret-7')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(change(PASSWORD, PASSWORD)).rejects.toMatchObject({ code: 'VALIDATION' }); // keeping the handed-out one defeats the point
    await expect(change(PASSWORD, '12345678')).rejects.toMatchObject({ code: 'PASSWORD_WEAK', details: { problem: 'easy' } });
    await expect(change(PASSWORD, cashier.phone.replace('+88', ''))).rejects.toMatchObject({ code: 'PASSWORD_WEAK' });
    await change(PASSWORD, 'my-own-secret-7');

    expect((await requireStaff('counter.work')).staff.id).toBe(cashier.id); // same session, now open
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(loginWithPassword({ phone: cashier.phone, password: 'my-own-secret-7', ...meta })).resolves.toMatchObject({ status: 'ok' });
  });

  it('stops a session when the account is switched off', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta });
    await db().staff.update({ where: { id: cashier.id }, data: { active: false } });
    expect(await readStaffSession()).toBeNull();
  });

  it('signs a browser in as one person at a time: the customer goes out when staff sign in, and the reverse', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    const customer = await verifyPhone({ challengeId: (await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone: uniquePhone(), ipHash: null })).challengeId, code: CODE, ...meta });
    const customerToken = jar.get('cj_c')!;

    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta });
    expect([...jar.keys()]).toEqual(['cj_s']);
    jar.set('cj_c', customerToken); // putting the old cookie back does not help: the session itself was ended
    expect(await readCustomerSession()).toBeNull();

    const staffToken = jar.get('cj_s')!;
    await startCustomerSession(customer.customerId, meta);
    expect([...jar.keys()]).toEqual(['cj_c']);
    jar.set('cj_s', staffToken);
    expect(await readStaffSession()).toBeNull();
  });

  it('never reads one kind of session as the other', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    await loginWithPassword({ phone: cashier.phone, password: PASSWORD, ...meta });
    jar.set('cj_c', jar.get('cj_s')!); // a staff token presented as a customer cookie
    expect(await readCustomerSession()).toBeNull();
  });

  it('turns a cashier away at the management sign-in, but only once the password is right', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    await expect(loginWithPassword({ phone: cashier.phone, password: WRONG, door: 'admin', ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(loginWithPassword({ phone: cashier.phone, password: PASSWORD, door: 'admin', ...meta })).rejects.toMatchObject({ code: 'USE_CASHIER_SIGN_IN', status: 403 });
    expect(await readStaffSession()).toBeNull();
    // Management may use either door: the counter's to stand in as cashier.
    for (const [role, outlets] of [['BRANCH_OWNER', [branch.id]], ['ADMIN', []], ['SUPER_ADMIN', []]] as const) {
      const person = await makeStaff(role, [...outlets], { password: PASSWORD });
      await expect(loginWithPassword({ phone: person.phone, password: PASSWORD, door: role === 'ADMIN' ? 'admin' : 'cashier', ...meta })).resolves.toMatchObject({ status: 'otp_required' });
    }
  });
});

describe('which outlet a session works at', () => {
  it('ties a cashier to their own outlet and refuses another', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: PASSWORD });
    const row = { id: cashier.id, role: 'CASHIER' as const, active: true, branches: [{ branchId: branch.id }] };
    await expect(resolveBranch(row)).resolves.toBe(branch.id);
    await expect(resolveBranch(row, other.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(resolveBranch({ ...row, branches: [] })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets a manager pick among theirs, and an admin pick any active outlet', async () => {
    const manager = { id: 'm', role: 'MANAGER' as const, active: true, branches: [{ branchId: branch.id }, { branchId: other.id }] };
    await expect(resolveBranch(manager, other.id)).resolves.toBe(other.id);
    await expect(resolveBranch(manager)).resolves.toBe(branch.id);

    const admin = { id: 'o', role: 'ADMIN' as const, active: true, branches: [] };
    await expect(resolveBranch(admin, other.id)).resolves.toBe(other.id);
    await expect(resolveBranch(admin)).resolves.toEqual(expect.any(String));
    await expect(resolveBranch(admin, '00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('standing in as cashier at another outlet', () => {
  it('moves an admin to any open outlet and a branch owner among their own, and records stamps there', async () => {
    const admin = await makeStaff('ADMIN');
    await startStaffSession(admin.id, branch.id, meta);
    const session = (await readStaffSession())!;
    await expect(switchOutlet(session, other.id)).resolves.toMatchObject({ branchId: other.id });
    expect((await readStaffSession())?.branchId).toBe(other.id);
    const customer = await makeCustomer();
    const { entry } = await addStampsAtCounter({ customerId: customer.id, count: 1, idempotencyKey: randomUUID(), actor: { id: admin.id, role: 'ADMIN', branchId: (await readStaffSession())!.branchId } });
    expect(entry).toMatchObject({ branchId: other.id, staffId: admin.id });
    await expect(switchOutlet(session, randomUUID())).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const owner = await makeStaff('BRANCH_OWNER', [branch.id]);
    await startStaffSession(owner.id, branch.id, meta);
    await expect(switchOutlet((await readStaffSession())!, other.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('does not log an admin\'s management changes against the outlet their counter is set to', () => {
    const at = (role: 'ADMIN' | 'BRANCH_OWNER') => staffContext({ staff: { id: 'x', role }, branchId: branch.id }, 'req').branchId;
    expect(at('ADMIN')).toBeNull();
    expect(at('BRANCH_OWNER')).toBe(branch.id);
  });
});

describe("a manager's password approves a limit override (BR-02)", () => {
  it("accepts the password of an active manager of this outlet, or of an admin", async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: '111111' });
    const manager = await makeStaff('MANAGER', [branch.id], { password: '222222' });
    const admin = await makeStaff('ADMIN', [], { password: '333333' });
    await expect(approveOverride({ actor: actorOf(cashier, branch.id), password: '222222' })).resolves.toEqual({ approverId: manager.id });
    await expect(approveOverride({ actor: actorOf(cashier, branch.id), password: '333333' })).resolves.toEqual({ approverId: admin.id });
  });

  it('refuses the cashier\'s own password, another outlet\'s manager, an inactive manager, a branch owner and a wrong password', async () => {
    await makeStaff('MANAGER', [other.id], { password: '444444' });
    await makeStaff('MANAGER', [branch.id], { password: '555555', active: false });
    await makeStaff('BRANCH_OWNER', [branch.id], { password: '777777' });
    await makeStaff('MANAGER', [branch.id], { password: '888888', mustChangePassword: true }); // still knows only a handed-out password
    // A new cashier each time: five wrong tries would lock one out.
    for (const password of ['111111', '444444', '555555', '777777', '888888', '999999']) {
      const cashier = await makeStaff('CASHIER', [branch.id], { password: '111111' });
      await expect(approveOverride({ actor: actorOf(cashier, branch.id), password })).rejects.toMatchObject({ code: 'OVERRIDE_NOT_APPROVED' });
    }
  });

  it('locks the cashier after five wrong tries, so a manager\'s password cannot be guessed', async () => {
    const cashier = await makeStaff('CASHIER', [branch.id], { password: '111112' });
    const manager = await makeStaff('MANAGER', [branch.id], { password: '666666' });
    for (let i = 0; i < 5; i++) await expect(approveOverride({ actor: actorOf(cashier, branch.id), password: '000001' })).rejects.toMatchObject({ code: 'OVERRIDE_NOT_APPROVED' });
    await expect(approveOverride({ actor: actorOf(cashier, branch.id), password: '666666' })).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' });
    await expect(approveOverride({ actor: actorOf(cashier, branch.id), password: '666666', now: sec(16 * 60) })).resolves.toEqual({ approverId: manager.id });
  });
});
