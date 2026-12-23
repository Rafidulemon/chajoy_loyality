import type { ErrorCode } from '@/lib/contracts/errors';
import { bnDigits } from '@/lib/format';
import type { Text } from '@/lib/i18n';
import { PASSWORD_MAX, PASSWORD_MIN, type PasswordProblem } from '@/lib/domain/password';
import { ApiError, isApiError } from './client';

const t = (bn: string, en: string): Text => ({ bn, en });

/** What a person reads for each error code. Every message exists in Bangla and English. Codes not listed fall back to a general message. */
const MESSAGES: Partial<Record<ErrorCode | 'NETWORK', Text>> = {
  NETWORK: t('ইন্টারনেট সংযোগ নেই। সংযোগ দেখে আবার চেষ্টা করুন।', 'No connection. Check your internet and try again.'),
  INTERNAL: t('আমাদের দিকে একটি সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।', 'Something went wrong on our side. Please try again in a moment.'),
  VALIDATION: t('দেওয়া তথ্যে ভুল আছে। দেখে আবার চেষ্টা করুন।', 'Some of the details are not right. Check them and try again.'),
  BAD_REQUEST: t('অনুরোধটি বোঝা যায়নি।', 'That request could not be understood.'),
  BAD_ORIGIN: t('এই অনুরোধ নিরাপদ নয়, তাই বাতিল করা হয়েছে।', 'That request was refused for safety.'),
  UNAUTHENTICATED: t('আবার লগইন করুন।', 'Please sign in again.'),
  FORBIDDEN: t('এই কাজ করার অনুমতি আপনার নেই।', 'You are not allowed to do this.'),
  NOT_FOUND: t('খুঁজে পাওয়া যায়নি।', 'Not found.'),
  CONFLICT: t('একই সময়ে অন্য কিছু বদলে গেছে। আবার চেষ্টা করুন।', 'Something else changed at the same moment. Please try again.'),
  RATE_LIMITED: t('অনেকবার চেষ্টা করা হয়েছে। একটু পরে আবার চেষ্টা করুন।', 'Too many attempts. Please try again in a while.'),
  INVALID_CREDENTIALS: t('মোবাইল নম্বর বা পাসওয়ার্ড ঠিক নয়।', 'The mobile number or password is not right.'),
  ACCOUNT_LOCKED: t('অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে, তাই পাসওয়ার্ড দিয়ে লগইন ১৫ মিনিটের জন্য বন্ধ।', 'Too many wrong passwords, so password sign-in is locked for 15 minutes.'),
  OTP_INVALID: t('কোডটি ঠিক নয় বা মেয়াদ শেষ। নতুন কোড চান।', 'That code is not right or has expired. Ask for a new one.'),
  OTP_TOO_MANY_ATTEMPTS: t('অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড চান।', 'Too many wrong codes. Ask for a new one.'),
  OTP_RATE_LIMITED: t('একটু অপেক্ষা করে আবার কোড চান।', 'Wait a moment before asking for another code.'),
  DAILY_LIMIT_REACHED: t('আজকের স্ট্যাম্পের সীমা শেষ।', 'The daily stamp limit is reached.'),
  EXCEEDS_CARD: t('কার্ড পূর্ণ করতে এতগুলো স্ট্যাম্প লাগবে না।', 'The card does not need that many stamps.'),
  OVERRIDE_NOT_APPROVED: t('এটি কোনো ম্যানেজারের পাসওয়ার্ড নয়।', 'That is not a manager’s password.'),
  UNDO_NOT_ALLOWED: t('এই স্ট্যাম্প আর বাতিল করা যাবে না। ম্যানেজারকে দিয়ে ঠিক করান।', 'These stamps cannot be undone any more. Ask a manager to adjust them.'),
  STAMPS_BELOW_ZERO: t('কার্ডে এর চেয়ে কম স্ট্যাম্প থাকতে পারে না।', 'A card cannot have fewer than 0 stamps.'),
  IDEMPOTENCY_KEY_REUSED: t('অনুরোধটি আগেই ব্যবহার হয়েছে। আবার চেষ্টা করুন।', 'That request was already used. Please try again.'),
  QR_INVALID: t('এই QR কোডটি ঠিক নয় বা মেয়াদ শেষ। গ্রাহককে নতুন করে দেখাতে বলুন।', 'This QR code is not valid or has expired. Ask the customer to refresh it.'),
  VOUCHER_NOT_FOUND: t('এই কোডের কোনো ভাউচার নেই।', 'No voucher with that code.'),
  VOUCHER_USED: t('এই ভাউচার আগেই ব্যবহার করা হয়েছে।', 'This voucher was already used.'),
  VOUCHER_EXPIRED: t('এই ভাউচারের মেয়াদ শেষ।', 'This voucher has expired.'),
  ITEM_REQUIRED: t('কোন আইটেমটি দেবেন তা বেছে নিন।', 'Pick which item to give.'),
  ITEM_NOT_ALLOWED: t('এই আইটেমটি ভাউচারে নেই।', 'That item is not on this voucher.'),
  OFFER_NOT_FOUND: t('অফারটি আর নেই।', 'That offer is no longer available.'),
  OFFER_NOT_CLAIMABLE: t('এই অফার কাউন্টারে দেখাতে হয়, অ্যাপে নেওয়া যায় না।', 'This offer is shown at the counter and cannot be claimed in the app.'),
  OFFER_ENDED: t('অফারটির সময় শেষ।', 'This offer has ended.'),
  ALREADY_CLAIMED: t('আপনি এই অফার আগেই নিয়েছেন।', 'You already claimed this offer.'),
  PHONE_TAKEN: t('এই নম্বরে আগে থেকেই কার্ড আছে।', 'This number already has a card.'),
  PASSWORD_WEAK: t('পাসওয়ার্ডটি সহজে অনুমান করা যায় বা খুব ছোট। অন্য একটি দিন।', 'That password is too short or easy to guess. Choose another one.'),
  PASSWORD_CHANGE_REQUIRED: t('আগে নিজের পাসওয়ার্ড ঠিক করুন।', 'Set your own password first.'),
  USE_CASHIER_SIGN_IN: t('এটি ক্যাশিয়ার অ্যাকাউন্ট। ক্যাশিয়ার লগইন পাতা থেকে লগইন করুন।', 'This is a cashier account. Use the cashier sign-in page.'),
  ACCOUNT_NOT_FOUND: t('এই নম্বরে এখনো কোনো কার্ড নেই। আগে সাইন আপ করুন।', 'There is no card with this number yet. Sign up first.'),
  GOOGLE_TAKEN: t('এই নম্বর বা Google অ্যাকাউন্ট অন্য একটি কার্ডের সঙ্গে যুক্ত। মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন।', 'This number or Google account is already linked to another card. Sign in with your mobile number and password.'),
  ALREADY_SET_UP: t('এই অ্যাকাউন্ট আগেই সেট আপ করা হয়েছে।', 'This account is already set up.'),
  BIRTHDAY_LOCKED: t('জন্মতারিখ আর বদলানো যায় না।', 'The date of birth cannot be changed.'),
  VERSION_CONFLICT: t('অন্য কেউ এটি বদলে দিয়েছেন। পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।', 'Someone else changed this. Refresh the page and try again.'),
  SMS_BALANCE_LOW: t('SMS ব্যালেন্স যথেষ্ট নয়।', 'There is not enough SMS balance.'),
  NO_RECIPIENTS: t('এই গ্রুপে কেউ অফার SMS পেতে রাজি নেই।', 'Nobody in this group has agreed to receive offer SMS.'),
  PUSH_NOT_CONFIGURED: t('এখনো পুশ নোটিফিকেশন চালু করা হয়নি।', 'Push notifications are not switched on for this app yet.'),
  PUSH_NO_DEVICE: t('এই অ্যাকাউন্টে কোনো ডিভাইসে নোটিফিকেশন চালু নেই। আগে এই ডিভাইসে চালু করুন।', 'No device has notifications on for this account. Turn them on for this device first.'),
  GAME_OFF: t('গেমটি এখন বন্ধ আছে।', 'The game is switched off right now.'),
  RUN_NOT_OPEN: t('এই রান শেষ হয়ে গেছে। নতুন করে খেলুন।', 'This run has already ended. Start a new one.'),
  AD_NOT_FINISHED: t('কয়েন পেতে বিজ্ঞাপনটি শেষ পর্যন্ত দেখুন।', 'Watch the ad to the end to earn the coins.'),
  AD_LIMIT: t('আজকের বিজ্ঞাপন বোনাস শেষ। কাল আবার পাবেন।', "You've had today's ad bonuses. More tomorrow."),
  NOT_ENOUGH_COINS: t('রিওয়ার্ড নিতে আরও কয়েন লাগবে।', 'You need more coins for the reward.'),
  NO_GAME_REWARD: t('এখনো কোনো গেম রিওয়ার্ড ঠিক করা হয়নি।', 'No game reward has been set yet.'),
  IMAGE_NOT_ALLOWED: t('ছবিটি WebP, PNG বা JPEG হতে হবে, ৪০০ KB-এর কম।', 'The picture must be WebP, PNG or JPEG and under 400 KB.'),
};

/** The message to show for an error, in both languages. Falls back to a general message for anything unexpected. */
export function errorText(e: unknown): Text {
  const code = isApiError(e) ? e.code : undefined;
  return (code && MESSAGES[code]) || MESSAGES.INTERNAL!;
}

/** What is wrong with a new password, said plainly. */
export const passwordProblemText = (problem: PasswordProblem): Text =>
  ({
    short: t(`কমপক্ষে ${bnDigits(String(PASSWORD_MIN))} অক্ষরের পাসওয়ার্ড দিন`, `Use at least ${PASSWORD_MIN} characters`),
    long: t(`সর্বোচ্চ ${bnDigits(String(PASSWORD_MAX))} অক্ষর দেওয়া যায়`, `Use at most ${PASSWORD_MAX} characters`),
    easy: t('এই পাসওয়ার্ড সহজে অনুমান করা যায়। অন্য একটি দিন (নিজের মোবাইল নম্বর নয়)', 'That password is easy to guess. Choose another one (not your mobile number)'),
  })[problem];

/** Seconds to wait, when the server said so (429). */
export const retryAfter = (e: unknown): number | undefined => (e instanceof ApiError ? e.retryAfter : undefined);

/** True when the person is simply not signed in (any more), so the app should send them to the sign-in screen. */
export const isSignedOut = (e: unknown) => isApiError(e) && e.status === 401;
