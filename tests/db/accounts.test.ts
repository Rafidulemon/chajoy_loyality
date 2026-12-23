import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { changePassword, resetPassword, signInWithGoogle, signInWithPassword, verifyPhone } from '@/server/auth/customer';
import { finishGoogle, forgetPendingGoogle, readPendingGoogle, rememberPendingGoogle, setGoogleExchangeForTests, startGoogle } from '@/server/auth/google';
import { issueOtp } from '@/server/auth/otp';
import { readCustomerSession } from '@/server/auth/session';
import { closeDb, db } from '@/server/db';
import { completeSetup, createCustomer, eraseCustomer, updateProfile } from '@/server/domain/customers';
import { toMeDto } from '@/server/domain/dto';
import { verifyLedger } from '@/server/domain/invariants';
import { resetEnvForTests } from '@/server/env';
import { customerSetup, profileUpdate } from '@/lib/contracts/schemas';
import { cardOf, makeBranch, makeStaff, resetProgram, setProgram, uniquePhone } from './helpers';

const CODE = '135792'; // DEV_OTP_CODE in vitest.config.mts (fixed OTP mode)
const PASSWORD = 'mango-lassi-42';
const meta = { ipHash: null, userAgent: 'vitest' };
const sec = (s: number) => new Date(Date.now() + s * 1000);
const SETUP = { name: 'Nadia Islam', birthday: '1998-04-17', password: PASSWORD, smsConsent: true };

let branch: Awaited<ReturnType<typeof makeBranch>>;
let cashier: Awaited<ReturnType<typeof makeStaff>>;

/** A fresh code for a number. `at` seconds from now, because a number gets one code every 30 seconds. */
const codeFor = async (phone: string, at = 0) => (await issueOtp({ purpose: 'CUSTOMER_LOGIN', phone, ipHash: null, now: sec(at) })).challengeId;
const signUp = async (phone: string, opts: { at?: number; google?: { sub: string; name: string | null } } = {}) =>
  verifyPhone({ challengeId: await codeFor(phone, opts.at), code: CODE, google: opts.google, ...meta });
const row = (id: string) => db().customer.findUniqueOrThrow({ where: { id } });

/** Signed up and set up, signed out again. */
async function member() {
  const phone = uniquePhone();
  const { customerId } = await signUp(phone);
  await completeSetup(db(), customerId, SETUP);
  jar.clear();
  return { phone, customerId };
}

/** What the cashier's "add customer" button does. */
const addAtCounter = async (phone: string) =>
  (await db().$transaction((tx) => createCustomer(tx, { phone, name: 'Counter Name', joinedVia: 'COUNTER', createdById: cashier.id, branchId: branch.id }))).customer;

beforeAll(async () => {
  branch = await makeBranch('Accounts');
  cashier = await makeStaff('CASHIER', [branch.id]);
});
beforeEach(() => jar.clear());
afterEach(resetProgram);
afterAll(async () => {
  expect(await verifyLedger(db())).toEqual([]);
  await closeDb();
});

describe('who gets the welcome stamp, and who opened the account (BR-17)', () => {
  it('gives none to someone who signs up by themself, and records "self"', async () => {
    const phone = uniquePhone();
    const result = await signUp(phone);
    expect(result).toMatchObject({ isNew: true, setupComplete: false });
    expect((await readCustomerSession())?.customerId).toBe(result.customerId);
    expect(await cardOf(result.customerId)).toMatchObject({ stamps: 0, lifetimeStamps: 0 });
    expect(await row(result.customerId)).toMatchObject({ phone, joinedVia: 'SELF', createdById: null, joinedBranchId: null, name: null });
  });

  it('gives one to someone a cashier adds, and records the cashier and the outlet', async () => {
    const added = await addAtCounter(uniquePhone());
    expect((await cardOf(added.id)).stamps).toBe(1);
    expect(added).toMatchObject({ joinedVia: 'COUNTER', createdById: cashier.id, joinedBranchId: branch.id });
    expect(toMeDto(added).setupComplete).toBe(false);
  });

  it('gives none to anyone while the program has no welcome stamp', async () => {
    await setProgram({ welcomeBonus: false });
    expect((await cardOf((await addAtCounter(uniquePhone())).id)).stamps).toBe(0);
  });

  it('is kept honest by the database: a self sign-up cannot name a creator or an outlet', async () => {
    const make = (data: object) => db().customer.create({ data: { phone: uniquePhone(), joinedVia: 'SELF', ...data } });
    await expect(make({ createdById: cashier.id })).rejects.toThrow();
    await expect(make({ joinedBranchId: branch.id })).rejects.toThrow();
  });
});

describe('the first-time setup (CU-02, BR-18)', () => {
  it('takes the name, the date of birth and a password, once', async () => {
    const { customerId } = await signUp(uniquePhone());
    const me = toMeDto(await completeSetup(db(), customerId, { ...SETUP, language: 'bn' }));
    expect(me).toMatchObject({ name: 'Nadia Islam', birthday: '1998-04-17', smsConsent: true, language: 'bn', setupComplete: true });
    expect(JSON.stringify(me)).not.toContain('scrypt'); // the hash never leaves the server
    expect((await row(customerId)).passwordHash).not.toContain(PASSWORD);
    await expect(completeSetup(db(), customerId, { ...SETUP, name: 'Again' })).rejects.toMatchObject({ code: 'ALREADY_SET_UP' });
  });

  it('is also asked of a customer a cashier added, who keeps their card and stamp', async () => {
    const phone = uniquePhone();
    const added = await addAtCounter(phone);
    const result = await signUp(phone);
    expect(result).toEqual({ customerId: added.id, isNew: false, setupComplete: false });
    await completeSetup(db(), added.id, SETUP);
    expect(await row(added.id)).toMatchObject({ name: 'Nadia Islam', joinedVia: 'COUNTER', createdById: cashier.id });
    expect((await cardOf(added.id)).stamps).toBe(1);
  });

  it('refuses to finish without a date of birth or a password, or with a weak one', async () => {
    const phone = uniquePhone();
    const { customerId } = await signUp(phone);
    await expect(completeSetup(db(), customerId, { ...SETUP, birthday: undefined })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(completeSetup(db(), customerId, { ...SETUP, password: undefined })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(completeSetup(db(), customerId, { ...SETUP, password: '12345678' })).rejects.toMatchObject({ code: 'PASSWORD_WEAK' });
    await expect(completeSetup(db(), customerId, { ...SETUP, password: phone.slice(3) })).rejects.toMatchObject({ code: 'PASSWORD_WEAK' });
    expect(await row(customerId)).toMatchObject({ birthday: null, passwordHash: null, profileCompletedAt: null });
  });

  it('refuses a date of birth that cannot be real', () => {
    const ok = (birthday: string) => customerSetup.safeParse({ ...SETUP, birthday }).success;
    expect(ok('1998-04-17')).toBe(true);
    expect(ok('2024-02-29')).toBe(true);
    for (const d of ['1998-02-30', '1899-12-31', '2999-01-01', new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)]) expect(ok(d), d).toBe(false);
  });

  it('never changes a date of birth afterwards, from any side', async () => {
    const { customerId } = await member();
    // The profile page's request has no such field: it is dropped, and a request with nothing else in it is refused.
    expect(profileUpdate.parse({ name: 'New Name', birthday: '2001-01-01' })).toEqual({ name: 'New Name' });
    expect(profileUpdate.safeParse({ birthday: '2001-01-01' }).success).toBe(false);
    await updateProfile(db(), customerId, { name: 'New Name' });
    expect(toMeDto(await row(customerId))).toMatchObject({ name: 'New Name', birthday: '1998-04-17' });

    // A customer from before passwords, with a birthday already saved: the setup keeps it.
    const old = await db().customer.create({ data: { phone: uniquePhone(), name: 'Early Bird', joinedVia: 'SELF', birthday: new Date('1990-05-05T00:00:00Z') } });
    await expect(completeSetup(db(), old.id, SETUP)).rejects.toMatchObject({ code: 'BIRTHDAY_LOCKED' });
    expect(toMeDto(await completeSetup(db(), old.id, { ...SETUP, birthday: undefined }))).toMatchObject({ birthday: '1990-05-05', setupComplete: true });
  });

  it('lets only one of two setups sent at the same moment through', async () => {
    const { customerId } = await signUp(uniquePhone());
    const results = await Promise.allSettled([completeSetup(db(), customerId, { ...SETUP, birthday: '1998-04-17' }), completeSetup(db(), customerId, { ...SETUP, birthday: '1999-09-09' })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
});

describe('signing in with a password', () => {
  it('works with the number and password, and says the same for a wrong password, an unknown number and an account without one', async () => {
    const { phone, customerId } = await member();
    await expect(signInWithPassword({ phone, password: PASSWORD, ...meta })).resolves.toEqual({ customerId, setupComplete: true });
    expect((await readCustomerSession())?.customerId).toBe(customerId);
    jar.clear();

    const noPassword = uniquePhone();
    await addAtCounter(noPassword);
    for (const attempt of [{ phone, password: 'wrong-one-99' }, { phone: uniquePhone(), password: PASSWORD }, { phone: noPassword, password: PASSWORD }]) {
      await expect(signInWithPassword({ ...attempt, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS', status: 422 });
    }
    expect(await readCustomerSession()).toBeNull();
  });

  it('locks for 15 minutes after five wrong passwords, and a code by SMS still gets the owner in', async () => {
    const { phone, customerId } = await member();
    const attempt = (password: string, now?: Date) => signInWithPassword({ phone, password, now, ...meta });
    for (let i = 0; i < 5; i++) await expect(attempt('wrong-one-99')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(attempt(PASSWORD)).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED', status: 429 });
    await expect(attempt(PASSWORD, sec(16 * 60))).resolves.toMatchObject({ customerId });

    await resetPassword({ challengeId: await codeFor(phone, 40), code: CODE, newPassword: 'fresh-start-31', ...meta });
    await expect(attempt('fresh-start-31')).resolves.toMatchObject({ customerId }); // the lockout went with it
  });

  it('does not sign a deleted customer in, and frees their number and Google account', async () => {
    const sub = randomUUID();
    const phone = uniquePhone();
    const { customerId } = await signUp(phone, { google: { sub, name: null } });
    await completeSetup(db(), customerId, SETUP);
    await db().$transaction((tx) => eraseCustomer(tx, customerId, { actor: { type: 'CUSTOMER', id: customerId } }));
    expect(await row(customerId)).toMatchObject({ passwordHash: null, googleSub: null, birthday: null });
    await expect(signInWithPassword({ phone, password: PASSWORD, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(signInWithGoogle({ sub, name: null }, meta)).resolves.toBeNull();
    expect(await signUp(phone, { at: 40, google: { sub, name: null } })).toMatchObject({ isNew: true });
  });
});

describe('a forgotten password', () => {
  it('is replaced with a code to the number, and signs every other device out', async () => {
    const { phone, customerId } = await member();
    await signInWithPassword({ phone, password: PASSWORD, ...meta });
    const oldDevice = jar.get('cj_c')!;

    const challengeId = await codeFor(phone, 40);
    await expect(resetPassword({ challengeId, code: CODE, newPassword: 'short', ...meta })).rejects.toMatchObject({ code: 'PASSWORD_WEAK' });
    await expect(resetPassword({ challengeId, code: '000000', newPassword: 'fresh-start-31', ...meta })).rejects.toMatchObject({ code: 'OTP_INVALID' });
    // Neither try used the code up.
    await expect(resetPassword({ challengeId, code: CODE, newPassword: 'fresh-start-31', ...meta })).resolves.toEqual({ customerId, setupComplete: true });
    expect((await readCustomerSession())?.customerId).toBe(customerId);
    jar.set('cj_c', oldDevice);
    expect(await readCustomerSession()).toBeNull();
    await expect(signInWithPassword({ phone, password: PASSWORD, ...meta })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('does not open a card for a number that has none, and leaves the rest of the setup to be done', async () => {
    const phone = uniquePhone();
    await expect(resetPassword({ challengeId: await codeFor(phone), code: CODE, newPassword: PASSWORD, ...meta })).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' });
    expect(await db().customer.count({ where: { phone } })).toBe(0);

    await addAtCounter(phone);
    const { customerId, setupComplete } = await resetPassword({ challengeId: await codeFor(phone, 40), code: CODE, newPassword: PASSWORD, ...meta });
    expect(setupComplete).toBe(false); // still no date of birth
    await completeSetup(db(), customerId, { ...SETUP, password: undefined });
    await expect(signInWithPassword({ phone, password: PASSWORD, ...meta })).resolves.toMatchObject({ setupComplete: true });
  });

  it('can be changed while signed in, with the current one', async () => {
    const { phone, customerId } = await member();
    await signInWithPassword({ phone, password: PASSWORD, ...meta });
    const { sessionId } = (await readCustomerSession())!;
    const change = (currentPassword: string, newPassword: string) => changePassword({ customerId, sessionId, currentPassword, newPassword });
    await expect(change('wrong-one-99', 'fresh-start-31')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(change(PASSWORD, 'password')).rejects.toMatchObject({ code: 'PASSWORD_WEAK' });
    await change(PASSWORD, 'fresh-start-31');
    expect(await readCustomerSession()).not.toBeNull(); // this device stays
    await expect(signInWithPassword({ phone, password: 'fresh-start-31', ...meta })).resolves.toMatchObject({ customerId });
  });
});

describe('Google', () => {
  const CLIENT_ID = 'test-client.apps.googleusercontent.com';
  const ORIGIN = 'https://loyalty.example.com';

  beforeAll(() => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    resetEnvForTests();
  });
  afterEach(() => setGoogleExchangeForTests(null));
  afterAll(() => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    resetEnvForTests();
  });

  /** Stands in for Google: answers with an ID token holding `claims` on top of good ones. */
  async function comeBack(claims: Record<string, unknown> = {}, tamper: { state?: string } = {}) {
    const url = new URL(await startGoogle({ origin: ORIGIN, next: '/offers' }));
    const seen: { code: string; verifier: string; redirectUri: string }[] = [];
    setGoogleExchangeForTests(async (input) => {
      seen.push(input);
      const good = { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: 'google-1', exp: Math.floor(Date.now() / 1000) + 600, nonce: url.searchParams.get('nonce'), name: '  Nadia   Islam ' };
      return `x.${Buffer.from(JSON.stringify({ ...good, ...claims })).toString('base64url')}.x`;
    });
    const result = await finishGoogle({ origin: ORIGIN, code: 'auth-code', state: tamper.state ?? url.searchParams.get('state')! });
    return { url, seen, result };
  }

  it('asks Google only who the person is, and reads the answer', async () => {
    const { url, seen, result } = await comeBack();
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: CLIENT_ID, redirect_uri: `${ORIGIN}/api/auth/google/callback`, response_type: 'code', scope: 'openid profile', code_challenge_method: 'S256' });
    expect(url.toString()).not.toContain('test-client-secret');
    expect(seen).toEqual([{ code: 'auth-code', verifier: expect.any(String), redirectUri: `${ORIGIN}/api/auth/google/callback` }]);
    expect(result).toEqual({ profile: { sub: 'google-1', name: 'Nadia Islam' }, next: '/offers' });
  });

  it('refuses a forged or stale answer', async () => {
    expect((await comeBack({}, { state: 'forged' })).result).toBeNull();
    for (const bad of [{ aud: 'someone-else.apps.googleusercontent.com' }, { iss: 'https://evil.example.com' }, { exp: 1 }, { nonce: 'other' }, { sub: '' }]) expect((await comeBack(bad)).result, JSON.stringify(bad)).toBeNull();
    // The answer works once: the second time there is no sign-in under way in this browser.
    const { url } = await comeBack();
    expect(await finishGoogle({ origin: ORIGIN, code: 'auth-code', state: url.searchParams.get('state')! })).toBeNull();
  });

  it('never follows a "next" that leaves the site', async () => {
    const url = new URL(await startGoogle({ origin: ORIGIN, next: 'https://evil.example.com' }));
    setGoogleExchangeForTests(async () => `x.${Buffer.from(JSON.stringify({ iss: 'accounts.google.com', aud: CLIENT_ID, sub: 's', exp: 9_999_999_999, nonce: url.searchParams.get('nonce') })).toString('base64url')}.x`);
    expect(await finishGoogle({ origin: ORIGIN, code: 'c', state: url.searchParams.get('state')! })).toEqual({ profile: { sub: 's', name: null }, next: '/cards' });
  });

  it('keeps a new Google sign-up waiting, signed and for half an hour, until a phone number is confirmed', async () => {
    const profile = { sub: randomUUID(), name: 'Nadia Islam' };
    expect(await signInWithGoogle(profile, meta)).toBeNull();
    await rememberPendingGoogle(profile);
    expect(await readPendingGoogle()).toEqual(profile);
    expect(await readPendingGoogle(sec(31 * 60))).toBeNull();
    const [body, signature] = jar.get('cj_g')!.split('.');
    jar.set('cj_g', `${Buffer.from(JSON.stringify({ sub: 'victim', name: null, exp: Date.now() + 60_000 })).toString('base64url')}.${signature}`);
    expect(await readPendingGoogle()).toBeNull(); // a changed one is worth nothing
    jar.set('cj_g', `${body}.${signature}`);
    await forgetPendingGoogle();
    expect(await readPendingGoogle()).toBeNull();
  });

  it('opens a card with the name from Google, no welcome stamp, and signs in with Google from then on', async () => {
    const google = { sub: randomUUID(), name: 'Nadia Islam' };
    const phone = uniquePhone();
    const { customerId, isNew, setupComplete } = await signUp(phone, { google });
    expect({ isNew, setupComplete }).toEqual({ isNew: true, setupComplete: false });
    expect(await row(customerId)).toMatchObject({ name: 'Nadia Islam', googleSub: google.sub, joinedVia: 'SELF' });
    expect((await cardOf(customerId)).stamps).toBe(0);

    // The name can be edited in the setup, and the password works beside Google.
    await completeSetup(db(), customerId, { ...SETUP, name: 'Nadia I.' });
    jar.clear();
    await expect(signInWithGoogle(google, meta)).resolves.toEqual({ customerId, setupComplete: true });
    await expect(signInWithPassword({ phone, password: PASSWORD, ...meta })).resolves.toMatchObject({ customerId });
  });

  it('links to the card a cashier already opened for that number', async () => {
    const phone = uniquePhone();
    const added = await addAtCounter(phone);
    const google = { sub: randomUUID(), name: 'Google Name' };
    await expect(signUp(phone, { google })).resolves.toEqual({ customerId: added.id, isNew: false, setupComplete: false });
    expect(await row(added.id)).toMatchObject({ name: 'Counter Name', googleSub: google.sub });
    expect((await cardOf(added.id)).stamps).toBe(1);
  });

  it('is one account to one card, both ways', async () => {
    const google = { sub: randomUUID(), name: null };
    const phone = uniquePhone();
    const { customerId } = await signUp(phone, { google });
    const otherPhone = uniquePhone();
    await expect(signUp(otherPhone, { google })).rejects.toMatchObject({ code: 'GOOGLE_TAKEN' });
    expect(await db().customer.count({ where: { phone: otherPhone } })).toBe(0);
    await expect(signUp(phone, { at: 40, google: { sub: randomUUID(), name: null } })).rejects.toMatchObject({ code: 'GOOGLE_TAKEN' });
    expect((await row(customerId)).googleSub).toBe(google.sub);
  });
});
