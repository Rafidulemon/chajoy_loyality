import { afterEach, describe, expect, it } from 'vitest';
import { signMemberQr, verifyMemberQr, QR_TTL_SEC } from '@/server/auth/qr';
import { generateVoucherCode, hashPassword, hmac, safeEqual, verifyPassword } from '@/server/crypto';
import { env, resetEnvForTests } from '@/server/env';
import { normalizeVoucherCode } from '@/lib/domain/codes';

const CUSTOMER = '0195e1c2-7b3a-7c10-9d2e-123456789abc';

describe('member QR (NF-07)', () => {
  const now = new Date('2026-11-09T10:00:00Z');

  it('verifies a fresh token and returns the customer', () => {
    const { token } = signMemberQr(CUSTOMER, now);
    expect(verifyMemberQr(token, now)).toBe(CUSTOMER);
  });

  it('is short enough for a QR on a phone screen', () => {
    expect(signMemberQr(CUSTOMER, now).token.length).toBeLessThan(90);
  });

  it('stops working after 90 seconds, so a copied screenshot is useless', () => {
    const { token } = signMemberQr(CUSTOMER, now);
    expect(verifyMemberQr(token, new Date(now.getTime() + (QR_TTL_SEC - 1) * 1000))).toBe(CUSTOMER);
    expect(() => verifyMemberQr(token, new Date(now.getTime() + (QR_TTL_SEC + 1) * 1000))).toThrow();
  });

  it('cannot be forged or edited', () => {
    const { token } = signMemberQr(CUSTOMER, now);
    const [v, id, exp, sig] = token.split('.');
    const otherCustomer = '0195e1c2-7b3a-7c10-9d2e-000000000000';
    expect(() => verifyMemberQr([v, otherCustomer, exp, sig].join('.'), now)).toThrow();
    expect(() => verifyMemberQr([v, id, (parseInt(exp, 36) + 600).toString(36), sig].join('.'), now)).toThrow();
    expect(() => verifyMemberQr([v, id, exp, sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A')].join('.'), now)).toThrow();
    for (const junk of ['', 'abc', 'CJ1..', `CJ1.${id}.${exp}`, `CJ2.${id}.${exp}.${sig}`, `${token}.extra`]) {
      expect(() => verifyMemberQr(junk, now)).toThrow();
    }
  });

  it('gives a different token to each customer', () => {
    expect(signMemberQr(CUSTOMER, now).token).not.toBe(signMemberQr('0195e1c2-7b3a-7c10-9d2e-999999999999', now).token);
  });
});

describe('passwords', () => {
  it('accepts the right password and refuses a wrong one', async () => {
    const stored = await hashPassword('246810');
    expect(await verifyPassword('246810', stored)).toBe(true);
    expect(await verifyPassword('246811', stored)).toBe(false);
  });

  it('salts every hash, so two staff with the same password do not look the same', async () => {
    const [a, b] = await Promise.all([hashPassword('246810'), hashPassword('246810')]);
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$')).toBe(true);
  });

  it('refuses when nothing is stored or the stored value is damaged', async () => {
    expect(await verifyPassword('246810', null)).toBe(false);
    expect(await verifyPassword('246810', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('246810', 'scrypt$1$2$3$4')).toBe(false);
  });

  it('never stores the password itself', async () => {
    expect(await hashPassword('246810')).not.toContain('246810');
  });
});

describe('hashing helpers', () => {
  it('compares strings of different length without throwing', () => {
    expect(safeEqual('a', 'abc')).toBe(false);
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('', '')).toBe(true);
  });

  it('keeps hashes for different purposes apart', () => {
    expect(hmac('otp', 'x')).not.toBe(hmac('qr', 'x'));
    expect(hmac('otp', 'x')).toBe(hmac('otp', 'x'));
  });
});

describe('voucher codes', () => {
  it('has the CJ-XXXX-XXXX shape and only the unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) expect(generateVoucherCode()).toMatch(/^CJ-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('does not repeat in a realistic run and survives the cashier typing round trip', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const code = generateVoucherCode();
      expect(seen.has(code)).toBe(false);
      seen.add(code);
      expect(normalizeVoucherCode(code.toLowerCase().replace(/-/g, ' '))).toBe(code);
    }
  });
});

describe('environment check', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    resetEnvForTests();
  });

  const set = (vars: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries(vars)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetEnvForTests();
  };

  it('accepts the development setup', () => {
    expect(env().OTP_MODE).toBe('fixed');
  });

  it('refuses the fixed OTP in production, which would let anyone sign in', () => {
    set({ NODE_ENV: 'production' });
    expect(() => env()).toThrow(/OTP_MODE=fixed is for development only/);
  });

  it('refuses a DEV_OTP_CODE in production even when OTP_MODE is sms', () => {
    set({ NODE_ENV: 'production', OTP_MODE: 'sms' });
    expect(() => env()).toThrow(/DEV_OTP_CODE must not be set in production/);
  });

  it('refuses the console SMS provider in production, where codes would never reach a phone', () => {
    set({ NODE_ENV: 'production', OTP_MODE: 'sms', DEV_OTP_CODE: undefined });
    expect(() => env()).toThrow(/console SMS provider cannot be used in production/);
  });

  it('lets a deployment marked as a demo run with the fixed code and no SMS gateway', () => {
    set({ NODE_ENV: 'production', DEMO_MODE: 'on' });
    expect(env()).toMatchObject({ OTP_MODE: 'fixed', SMS_PROVIDER: 'console', DEMO_MODE: 'on' });
  });

  it('refuses random codes on a demo, since they would only be written to the server log', () => {
    set({ NODE_ENV: 'production', DEMO_MODE: 'on', OTP_MODE: 'sms', DEV_OTP_CODE: undefined });
    expect(() => env()).toThrow(/needs OTP_MODE=fixed/);
  });

  it('takes only "on" for DEMO_MODE, and an empty value means off', () => {
    set({ NODE_ENV: 'production', DEMO_MODE: 'yes' });
    expect(() => env()).toThrow(/DEMO_MODE must be "on"/);
    set({ NODE_ENV: 'production', DEMO_MODE: '' });
    expect(() => env()).toThrow(/OTP_MODE=fixed is for development only/);
  });

  it('needs a code when the OTP is fixed', () => {
    set({ DEV_OTP_CODE: undefined });
    expect(() => env()).toThrow(/DEV_OTP_CODE is required/);
  });

  it('needs a long secret', () => {
    set({ AUTH_SECRET: 'short' });
    expect(() => env()).toThrow(/AUTH_SECRET/);
  });

  it('treats the web push keys as all or nothing', () => {
    set({ VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_SUBJECT: undefined });
    expect(env().VAPID_PUBLIC_KEY).toBeUndefined(); // none: push is simply off
    set({ VAPID_PUBLIC_KEY: 'A'.repeat(87), VAPID_PRIVATE_KEY: undefined, VAPID_SUBJECT: undefined });
    expect(() => env()).toThrow(/VAPID_PRIVATE_KEY is required/);
    set({ VAPID_PUBLIC_KEY: 'A'.repeat(87), VAPID_PRIVATE_KEY: 'B'.repeat(43), VAPID_SUBJECT: 'mailto:ops@example.com' });
    expect(env().VAPID_SUBJECT).toBe('mailto:ops@example.com');
  });

  it('reads an empty push setting (a bare NAME= line) as not set, and checks the shape of the others', () => {
    set({ VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: '' });
    expect(env().VAPID_PUBLIC_KEY).toBeUndefined();
    set({ VAPID_PUBLIC_KEY: 'too-short', VAPID_PRIVATE_KEY: 'B'.repeat(43), VAPID_SUBJECT: 'ops' });
    expect(() => env()).toThrow(/VAPID_PUBLIC_KEY must be/);
  });

  it('names the problem variables but never prints their values', () => {
    set({ AUTH_SECRET: 'super-secret-but-too-short', DEV_OTP_CODE: '12' });
    let message = '';
    try {
      env();
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    expect(message).toContain('AUTH_SECRET');
    expect(message).not.toContain('super-secret-but-too-short');
  });
});
