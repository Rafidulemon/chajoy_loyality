/**
 * Error codes the API can return. The server throws them (src/server/errors.ts) and the apps map each one to a
 * bilingual message (src/lib/api/messages.ts). Keep this list in one place so both sides agree.
 */
export const ERROR_CODES = [
  // generic
  'BAD_REQUEST',
  'VALIDATION',
  'BAD_ORIGIN',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'INTERNAL',
  // sign-in
  'INVALID_CREDENTIALS',
  'ACCOUNT_LOCKED',
  'OTP_INVALID',
  'OTP_TOO_MANY_ATTEMPTS',
  'OTP_RATE_LIMITED',
  'PASSWORD_WEAK',
  'PASSWORD_CHANGE_REQUIRED',
  'USE_CASHIER_SIGN_IN',
  'ACCOUNT_NOT_FOUND',
  'GOOGLE_TAKEN',
  // stamps
  'DAILY_LIMIT_REACHED',
  'EXCEEDS_CARD',
  'OVERRIDE_NOT_APPROVED',
  'UNDO_NOT_ALLOWED',
  'STAMPS_BELOW_ZERO',
  'IDEMPOTENCY_KEY_REUSED',
  // vouchers and member QR codes
  'QR_INVALID',
  'VOUCHER_NOT_FOUND',
  'VOUCHER_USED',
  'VOUCHER_EXPIRED',
  'ITEM_REQUIRED',
  'ITEM_NOT_ALLOWED',
  // offers
  'OFFER_NOT_FOUND',
  'OFFER_NOT_CLAIMABLE',
  'OFFER_ENDED',
  'ALREADY_CLAIMED',
  // customers and staff
  'PHONE_TAKEN',
  'ALREADY_SET_UP',
  'BIRTHDAY_LOCKED',
  // program, SMS
  'VERSION_CONFLICT',
  'SMS_BALANCE_LOW',
  'NO_RECIPIENTS',
  // push notifications
  'PUSH_NOT_CONFIGURED',
  'PUSH_NO_DEVICE',
  // Penguin Run (the game) and its ads
  'GAME_OFF',
  'RUN_NOT_OPEN',
  'AD_NOT_FINISHED',
  'AD_LIMIT',
  'NOT_ENOUGH_COINS',
  'NO_GAME_REWARD',
  'IMAGE_NOT_ALLOWED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** The JSON body of every error response. */
export type ApiErrorBody = {
  error: { code: ErrorCode; message: string; details?: unknown };
  requestId: string;
};
