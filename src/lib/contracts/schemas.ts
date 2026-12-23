/**
 * Request bodies and queries, shared by the server (which validates with them) and the apps (which can validate forms
 * with the same rules). A phone number is normalised to E.164 while parsing, so everything behind it sees one form.
 */
import { z } from 'zod';
import { PASSWORD_MAX } from '@/lib/domain/password';
import { normalizePhone } from '@/lib/domain/phone';
import { isAllowedPushEndpoint } from '@/lib/domain/push';
import { GAME_LIMITS } from '@/lib/domain/game';
import { SETTING_LIMITS } from '@/lib/domain/settings';
import { dhakaDayKey } from '@/lib/domain/time';

const phone = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalised = normalizePhone(value);
    if (!normalised) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid Bangladeshi mobile number' });
      return z.NEVER;
    }
    return normalised;
  });

const name = z
  .string()
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2, 'The name is too short').max(80, 'The name is too long'));

/** Only bounded here: whether a new password is good enough is judged by passwordProblem, which can say what is wrong with it. */
const password = z.string().min(1, 'Enter the password').max(PASSWORD_MAX * 2);
const code = z.string().regex(/^\d{6}$/, 'The code is 6 digits');
const id = z.uuid();
/** Empty text and null both mean "none". */
const orEmpty = (v: unknown) => (v == null ? '' : v);

// ---------------------------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------------------------

export const customerOtpRequest = z.object({ phone });
export const customerOtpVerify = z.object({
  challengeId: id,
  code,
  language: z.enum(['bn', 'en']).optional(),
  /** True from the Google sign-up: link the Google account waiting in this browser to the number's card. */
  google: z.boolean().optional(),
});
export const customerLogin = z.object({ phone, password });
export const customerPasswordReset = z.object({ challengeId: id, code, newPassword: password });
export const passwordChange = z.object({ currentPassword: password, newPassword: password });

/** The answer Google sends the browser back with. */
export const googleStart = z.object({ next: z.string().max(300).optional() });
export const googleCallback = z.object({ code: z.string().max(2048).optional(), state: z.string().max(300).optional(), error: z.string().max(200).optional() });

/** The first-time setup. What the account already has (a password, a date of birth) may be left out. */
export const customerSetup = z.object({
  name,
  birthday: z.iso.date().refine((v) => v >= '1900-01-01' && v < dhakaDayKey(new Date()), 'Give a real date of birth').optional(),
  password: password.optional(),
  smsConsent: z.boolean(),
  language: z.enum(['bn', 'en']).optional(),
});

/**
 * A browser's push subscription, as PushSubscription.toJSON() gives it. The address must be a real push service (see
 * isAllowedPushEndpoint) because the server will send to it. The keys are the browser's public key (65 bytes) and auth secret (16 bytes).
 */
export const pushSubscribe = z.object({
  endpoint: z.string().max(2048).refine(isAllowedPushEndpoint, 'That is not the address of a browser push service'),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/, 'Not a valid public key'),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/, 'Not a valid auth secret'),
  }),
});
export const pushUnsubscribe = z.object({ endpoint: z.string().min(10).max(2048) });

export const staffLogin = z.object({
  phone,
  password,
  /** The sign-in page used. The management one turns a cashier away. */
  door: z.enum(['cashier', 'admin']).optional(),
  branchId: id.optional(),
  remember: z.boolean().optional(),
});
export const outletSwitch = z.object({ branchId: id });
export const staffOtpVerify = z.object({ challengeId: id, code, branchId: id.optional(), remember: z.boolean().optional() });

export const logoutRequest = z.object({ scope: z.enum(['customer', 'staff']), everywhere: z.boolean().optional() });

// ---------------------------------------------------------------------------------------------
// Customer app
// ---------------------------------------------------------------------------------------------

export const profileUpdate = z
  .object({
    name: name.optional(),
    smsConsent: z.boolean().optional(),
    language: z.enum(['bn', 'en']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const historyQuery = z.object({ before: z.iso.datetime().optional(), limit: z.coerce.number().int().min(1).max(50).default(30) });

// ---------------------------------------------------------------------------------------------
// Cashier app
// ---------------------------------------------------------------------------------------------

/** The cashier's Customers tab: with `q` it searches, without it it lists today's customers at this outlet. */
export const cashierCustomersQuery = z.object({ q: z.string().trim().max(40).optional(), limit: z.coerce.number().int().min(1).max(30).default(15) });
export const customerListQuery = z.object({
  q: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const addStampsRequest = z.object({
  customerId: id,
  count: z.number().int().min(1).max(20),
  /** A fresh UUID per button press. Retrying the same request with the same key never stamps twice (CA-20). */
  idempotencyKey: id,
  /** A manager's or admin's password, to go over the daily limit (BR-02). */
  overridePassword: password.optional(),
});

export const redeemRequest = z.object({ itemId: z.string().min(1).max(64).optional() });
export const voucherCodeQuery = z.object({ code: z.string().trim().min(4).max(40) });

export const createCustomerRequest = z.object({
  name,
  phone,
  smsConsent: z.boolean().optional(),
});

export const scanRequest = z.object({ token: z.string().min(20).max(400) });

// ---------------------------------------------------------------------------------------------
// Management app
// ---------------------------------------------------------------------------------------------

export const adjustStampsRequest = z.object({
  delta: z.number().int().min(-50).max(50).refine((n) => n !== 0, 'Enter how many stamps to add or take away'),
  reason: z.string().trim().min(3, 'Give a short reason').max(200),
});

const text = (max: number) => z.object({ bn: z.string().trim().min(1).max(max), en: z.string().trim().min(1).max(max) });
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #97C334');

export const adminCustomersQuery = z.object({
  segment: z.enum(['all', 'active', 'ready', 'inactive']).default('all'),
  q: z.string().trim().max(60).optional(),
  sort: z.enum(['recent', 'visits', 'name']).default('recent'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const customerNote = z.object({ note: z.string().max(1000).nullable() });

/** The loyalty program as management saves it (MG-08). Allowed values follow section 7 of the business documentation. */
export const programSave = z.object({
  name: text(40),
  total: z.number().int().min(4).max(20),
  items: z.array(z.string().min(1).max(40)).min(1, 'Pick at least one reward').max(12),
  minPurchase: z.number().int().min(0).max(100_000),
  dailyLimit: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  expiryDays: z.union([z.literal(0), z.literal(30), z.literal(60), z.literal(90)]),
  welcome: z.boolean(),
  color: z.string().min(1).max(20),
  /** The version the editor started from. A save from a stale screen is refused (409) instead of overwriting someone else's change. */
  version: z.number().int().min(1),
  /** Turn the matching offers on or off together with the program (MG-10). */
  birthdayOn: z.boolean().optional(),
  doubleStampOn: z.boolean().optional(),
});

export const programImpactQuery = z.object({ total: z.coerce.number().int().min(4).max(20) });

export const offerSave = z
  .object({
    kind: z.enum(['stamp', 'voucher', 'double', 'info', 'birthday']),
    badge: text(8),
    title: text(80),
    body: text(240),
    terms: z.array(text(120)).max(6).default([]),
    bonusStamps: z.number().int().min(1).max(3).optional(),
    reward: text(60).optional(),
    voucherDays: z.number().int().min(1).max(90).optional(),
    bg: hex,
    fg: hex,
    /** Days the offer runs from now. Left out for a birthday offer, which has no end date. */
    runDays: z.number().int().min(1).max(90).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'stamp' && !v.bonusStamps) ctx.addIssue({ code: 'custom', path: ['bonusStamps'], message: 'A bonus-stamp offer needs a number of stamps' });
    if (v.kind === 'voucher' && (!v.reward || !v.voucherDays)) ctx.addIssue({ code: 'custom', path: ['reward'], message: 'A free-item offer needs a voucher name and how long it stays valid' });
    if (v.kind !== 'birthday' && !v.runDays) ctx.addIssue({ code: 'custom', path: ['runDays'], message: 'Say how many days the offer runs' });
  });

export const offerStatus = z.object({ status: z.enum(['live', 'paused']) });

const email = z.preprocess(orEmpty, z.string().trim().max(120).transform((v) => v || null).pipe(z.email('Enter a valid email address').nullable()));
/** Which roles a person may actually give is decided by manageableRoles. Super admins are only made by the setup script. */
const staffRole = z.enum(['cashier', 'manager', 'branch_owner', 'admin']);

export const staffCreate = z.object({
  name,
  phone,
  email: email.optional(),
  role: staffRole,
  /** None for an admin, one for a cashier, one or more for a manager or branch owner. */
  branchIds: z.array(id).max(10),
  /** The first password, to hand over. They are asked to set their own when they first sign in. */
  password,
});

export const staffUpdate = z
  .object({
    name: name.optional(),
    email: email.optional(),
    role: staffRole.optional(),
    branchIds: z.array(id).max(10).optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const staffPasswordReset = z.object({ password });

export const branchHours = z
  .object({ openMinute: z.number().int().min(0).max(1439), closeMinute: z.number().int().min(1).max(1440) })
  .refine((v) => v.closeMinute > v.openMinute, 'Closing time must be after opening time');

/** An outlet's details. Coordinates must fall inside Bangladesh, which catches swapped or mistyped numbers. */
const branchFields = {
  nameBn: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().min(1).max(60),
  addressBn: z.string().trim().min(1).max(160),
  addressEn: z.string().trim().min(1).max(160),
  latitude: z.number().min(20.5).max(26.7),
  longitude: z.number().min(88).max(92.7),
  openMinute: z.number().int().min(0).max(1439),
  closeMinute: z.number().int().min(1).max(1440),
};

export const branchCreate = z.object(branchFields).refine((v) => v.closeMinute > v.openMinute, 'Closing time must be after opening time');

/** Any of the details; opening and closing time go together. A body with only the two times is the old "hours" change. */
export const branchUpdate = z
  .object(branchFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change')
  .refine((v) => (v.openMinute === undefined) === (v.closeMinute === undefined), 'Send both opening and closing time')
  .refine((v) => v.openMinute === undefined || v.closeMinute === undefined || v.closeMinute > v.openMinute, 'Closing time must be after opening time');

/** A link customers open: https only, or empty / null to have none. */
const pageUrl = z.preprocess(
  orEmpty,
  z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null)
    .pipe(z.url({ protocol: /^https$/, message: 'Use a full https:// address' }).nullable()),
);

const limited = (key: keyof typeof SETTING_LIMITS) => z.number().int().min(SETTING_LIMITS[key].min).max(SETTING_LIMITS[key].max);

/** The admin's settings (Settings screen). Empty text clears a contact detail or link. */
export const settingsSave = z.object({
  contactPhone: z.preprocess(
    orEmpty,
    z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (!v) return null;
        const normalised = normalizePhone(v);
        if (!normalised) {
          ctx.addIssue({ code: 'custom', message: 'Enter a valid Bangladeshi mobile number' });
          return z.NEVER;
        }
        return normalised;
      }),
  ),
  facebookUrl: pageUrl,
  helpUrl: pageUrl,
  privacyUrl: pageUrl,
  termsUrl: pageUrl,
  rewardValidDays: limited('rewardValidDays'),
  inactiveAfterDays: limited('inactiveAfterDays'),
  undoMinutes: limited('undoMinutes'),
  staffIdleMinutes: limited('staffIdleMinutes'),
});

/** The SMS balance as the gateway account shows it. */
// --- Penguin Run (the game) and its ads ---

export const runFinish = z.object({
  /** What the coins picked up on the road are worth together, as the app counted them. The server caps what it credits. */
  coins: z.number().int().min(0).max(100_000),
  /** Outlets run past. */
  missed: z.number().int().min(0).max(1_000),
  /** Metres run. */
  distance: z.number().int().min(0).max(10_000_000),
});

/** A picture for an ad, made small in the browser: a data URL of a WebP, PNG or JPEG. Size is checked on the server. */
const adImage = z.string().max(600_000).regex(/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/, 'Use a WebP, PNG or JPEG picture');

export const adSave = z.object({
  /** The headline: names the ad in management and sits under the poster. */
  title: text(60),
  /** An optional line under the headline (empty in both languages for none). */
  body: z.object({ bn: z.string().trim().max(200), en: z.string().trim().max(200) }),
  bg: hex,
  fg: hex,
  durationSec: z.number().int().min(3).max(60),
  active: z.boolean(),
  /** Days the ad runs from now; null runs until paused or deleted. */
  runDays: z.number().int().min(1).max(365).nullable(),
  /** A new picture, null to remove it, or left out to keep the current one. */
  image: adImage.nullable().optional(),
});

const gameLimited = (key: keyof typeof GAME_LIMITS) => z.number().int().min(GAME_LIMITS[key].min).max(GAME_LIMITS[key].max);

export const gameSettingsSave = z
  .object({
    enabled: z.boolean(),
    coinTarget: gameLimited('coinTarget'),
    adBonus: gameLimited('adBonus'),
    missPenalty: gameLimited('missPenalty'),
    dailyCoinCap: gameLimited('dailyCoinCap'),
    rewardBn: z.string().trim().max(80),
    rewardEn: z.string().trim().max(80),
    rewardValidDays: gameLimited('rewardValidDays'),
  })
  .refine((v) => (v.rewardBn === '') === (v.rewardEn === ''), { path: ['rewardEn'], message: 'Write the reward in both languages, or leave both empty' });

export const smsBalanceSet = z.object({ balance: z.number().int().min(0).max(10_000_000) });

/** The dashboard: one outlet (or all the viewer may see) over the last 7, 30 or 90 days. */
export const dashboardQuery = z.object({
  branch: id.optional(),
  days: z.coerce.number().pipe(z.union([z.literal(7), z.literal(30), z.literal(90)])).default(30),
});

/** The management activity log: counter work, management changes, or both, newest first, paged by time. */
export const activityLogQuery = z.object({
  kind: z.enum(['all', 'counter', 'changes']).default('all'),
  branch: id.optional(),
  staff: id.optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

export const smsCampaignCreate = z.object({
  name: z.string().trim().min(1).max(80),
  audience: z.enum(['all', 'lapsed', 'reward-ready', 'birthday-week']),
  message: z.string().trim().min(1).max(640),
  /** Send at this time instead of now. */
  scheduledAt: z.iso.datetime().optional(),
  offerId: id.optional(),
});

export type AdminCustomersQuery = z.infer<typeof adminCustomersQuery>;
export type ProgramSave = z.infer<typeof programSave>;
export type OfferSave = z.infer<typeof offerSave>;
export type AdSave = z.infer<typeof adSave>;
export type GameSettingsSave = z.infer<typeof gameSettingsSave>;
export type StaffCreate = z.infer<typeof staffCreate>;
export type StaffUpdate = z.infer<typeof staffUpdate>;
export type SmsCampaignCreate = z.infer<typeof smsCampaignCreate>;
export type BranchCreate = z.infer<typeof branchCreate>;
export type BranchUpdate = z.infer<typeof branchUpdate>;
export type ActivityLogQuery = z.infer<typeof activityLogQuery>;
export type SettingsSave = z.input<typeof settingsSave>;

export type CustomerOtpRequest = z.infer<typeof customerOtpRequest>;
export type CustomerOtpVerify = z.infer<typeof customerOtpVerify>;
export type StaffLogin = z.infer<typeof staffLogin>;
export type StaffOtpVerify = z.infer<typeof staffOtpVerify>;
export type CustomerSetup = z.infer<typeof customerSetup>;
export type ProfileUpdate = z.infer<typeof profileUpdate>;
export type AddStampsRequest = z.infer<typeof addStampsRequest>;
export type RedeemRequest = z.infer<typeof redeemRequest>;
export type CreateCustomerRequest = z.infer<typeof createCustomerRequest>;
export type AdjustStampsRequest = z.infer<typeof adjustStampsRequest>;
