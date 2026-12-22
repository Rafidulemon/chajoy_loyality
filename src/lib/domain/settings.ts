/**
 * The owner's settings (Settings screen): how ChaJoy can be reached, and a few rules that used to be fixed in the code.
 * Stored as one JSON value in the Setting table (key "app"); anything missing or out of range falls back to the default,
 * so a new database works before the owner has saved anything.
 */

export type AppSettings = {
  /** ChaJoy's phone number for customers, E.164. Shown as "Call ChaJoy" in the customer app. */
  contactPhone: string | null;
  facebookUrl: string | null;
  helpUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  /** How long a reward from a completed card can be used (BR-08). Offer vouchers keep their own validity. */
  rewardValidDays: number;
  /** A customer with no visit for this many days counts as inactive (customer list, "Not seen" SMS audience). */
  inactiveAfterDays: number;
  /** How long a cashier can undo stamps they just added (BR-04). */
  undoMinutes: number;
  /** Staff are signed out after this long without using the app (CA-18). Applies from their next sign-in. */
  staffIdleMinutes: number;
};

/** The limits the server enforces and the Settings screen shows. */
export const SETTING_LIMITS = {
  rewardValidDays: { min: 7, max: 365 },
  inactiveAfterDays: { min: 7, max: 365 },
  undoMinutes: { min: 1, max: 60 },
  staffIdleMinutes: { min: 5, max: 240 },
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  contactPhone: null,
  facebookUrl: null,
  helpUrl: null,
  privacyUrl: null,
  termsUrl: null,
  rewardValidDays: 30,
  inactiveAfterDays: 30,
  undoMinutes: 10,
  staffIdleMinutes: 30,
};

/** What anyone may read: the contact details and links customers see, and the undo window the cashier app counts down. */
export type PublicSettings = Pick<AppSettings, 'contactPhone' | 'facebookUrl' | 'helpUrl' | 'privacyUrl' | 'termsUrl' | 'undoMinutes'>;

export const publicPart = (s: AppSettings): PublicSettings => ({
  contactPhone: s.contactPhone,
  facebookUrl: s.facebookUrl,
  helpUrl: s.helpUrl,
  privacyUrl: s.privacyUrl,
  termsUrl: s.termsUrl,
  undoMinutes: s.undoMinutes,
});

const inRange = (v: unknown, key: keyof typeof SETTING_LIMITS) =>
  typeof v === 'number' && Number.isInteger(v) && v >= SETTING_LIMITS[key].min && v <= SETTING_LIMITS[key].max ? v : DEFAULT_SETTINGS[key];
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** The stored JSON as settings, with defaults for anything missing or out of range. */
export function settingsFrom(stored: unknown): AppSettings {
  const s = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  return {
    contactPhone: text(s.contactPhone),
    facebookUrl: text(s.facebookUrl),
    helpUrl: text(s.helpUrl),
    privacyUrl: text(s.privacyUrl),
    termsUrl: text(s.termsUrl),
    rewardValidDays: inRange(s.rewardValidDays, 'rewardValidDays'),
    inactiveAfterDays: inRange(s.inactiveAfterDays, 'inactiveAfterDays'),
    undoMinutes: inRange(s.undoMinutes, 'undoMinutes'),
    staffIdleMinutes: inRange(s.staffIdleMinutes, 'staffIdleMinutes'),
  };
}
