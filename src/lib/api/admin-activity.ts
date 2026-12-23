'use client';
/**
 * The management activity log (MG-23): the hook that pages through GET /api/admin/activity, and the sentences each entry
 * becomes, in both languages. Counter entries come from the ledger and vouchers; changes from the audit log.
 */
import { useMemo } from 'react';
import useSWRInfinite from 'swr/infinite';
import type { ActivityLogDto, ActivityLogItemDto, ChangeLogItemDto, CounterLogItemDto } from '@/lib/contracts/admin';
import { bnDigits } from '@/lib/format';
import { hour12 } from '@/lib/hours';
import type { Text } from '@/lib/i18n';
import { memberCode, ROLE_TEXT } from './admin-customers';
import { withQuery } from './client';

export type ActivityKind = 'all' | 'counter' | 'changes';
export type ActivityFilters = { kind: ActivityKind; branch: string; staff: string };

const PAGE = 40;

/**
 * The log for these filters, newest first, a page at a time. Boundary rows repeated by the server are dropped here. Never
 * reloads on its own (no timer, not on returning to the tab or coming back online): the screen's Refresh button calls `reload`.
 */
export function useActivityLog(filters: ActivityFilters) {
  const { data, error, size, setSize, isLoading, isValidating, mutate } = useSWRInfinite<ActivityLogDto>(
    (index, previous: ActivityLogDto | null) => {
      if (previous && !previous.nextBefore) return null;
      return withQuery('/api/admin/activity', {
        kind: filters.kind,
        branch: filters.branch || undefined,
        staff: filters.staff || undefined,
        limit: PAGE,
        before: index === 0 ? undefined : (previous?.nextBefore ?? undefined),
      });
    },
    { revalidateFirstPage: false, revalidateOnFocus: false, revalidateOnReconnect: false },
  );
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: ActivityLogItemDto[] = [];
    for (const page of data ?? []) for (const i of page.items) if (!seen.has(i.id)) (seen.add(i.id), out.push(i));
    return out;
  }, [data]);
  const last = data?.[data.length - 1];
  return {
    items,
    error,
    loading: isLoading,
    hasMore: !!last?.nextBefore,
    loadingMore: isValidating && size > (data?.length ?? 0),
    loadMore: () => void setSize(size + 1),
    /** Fetches every loaded page again; resolves when they have arrived (or failed). */
    reload: () => mutate().then(() => undefined),
  };
}

// ---------------------------------------------------------------------------------------------
// Sentences
// ---------------------------------------------------------------------------------------------

const t = (bn: string, en: string): Text => ({ bn, en });
const same = (s: string): Text => ({ bn: s, en: s });
/** "+2 stamps" / "+২ স্ট্যাম্প". */
const stamps = (n: number, signed = true): Text => {
  const sign = signed && n > 0 ? '+' : '';
  const abs = signed ? n : Math.abs(n);
  return { bn: `${sign}${bnDigits(String(abs))} স্ট্যাম্প`, en: `${sign}${abs} stamp${Math.abs(n) === 1 ? '' : 's'}` };
};
const join = (...parts: Text[]): Text => ({ bn: parts.map((p) => p.bn).join(''), en: parts.map((p) => p.en).join('') });

/** One entry as a sentence: who did it (bold in the list) and what they did. `customerId` links to the customer when there is one. */
export type ActivitySentence = { who: Text; what: Text; customerId: string | null; tone: 'stamp' | 'undo' | 'reward' | 'join' | 'change' };

function counterSentence(i: CounterLogItemDto): ActivitySentence {
  const staff = i.staff ? same(i.staff.name) : null;
  const customer = same(i.customer.name ?? '').en ? same(i.customer.name!) : t('একজন গ্রাহক', 'a customer');
  const n = i.count ?? 0;
  const base = { customerId: i.customer.id };
  switch (i.kind) {
    case 'stamp':
      return { ...base, tone: 'stamp', who: staff ?? t('অ্যাপ', 'The app'), what: join(t('', 'gave '), stamps(n), t(' দিয়েছেন: ', ' to '), customer) };
    case 'undo':
      return { ...base, tone: 'undo', who: staff ?? t('অ্যাপ', 'The app'), what: join(t('', 'cancelled '), stamps(n, false), t(' বাতিল করেছেন: ', ' for '), customer) };
    case 'offer-bonus':
      return { ...base, tone: 'stamp', who: customer, what: join(t('অফার থেকে ', 'claimed '), stamps(n), t(' নিয়েছেন', ' from an offer'), i.title ? join(same(': '), i.title) : same('')) };
    case 'adjust':
    case 'welcome':
      return { ...base, tone: 'stamp', who: staff ?? t('অ্যাপ', 'The app'), what: join(stamps(n), t(' · ', ' for '), customer) };
    case 'reward-unlocked':
      return { ...base, tone: 'reward', who: customer, what: t('কার্ড পূর্ণ করেছেন, রিওয়ার্ড আনলক হয়েছে', 'completed a card and unlocked a reward') };
    case 'reward-redeemed': {
      const item = i.item ?? i.title;
      return {
        ...base,
        tone: 'reward',
        who: staff ?? t('অ্যাপ', 'The app'),
        what: join(t('', 'gave '), customer, t('-কে রিওয়ার্ড দিয়েছেন', ' a reward'), item ? join(same(': '), item) : same('')),
      };
    }
    case 'joined':
      return staff
        ? { ...base, tone: 'join', who: staff, what: join(t('নতুন গ্রাহক যোগ করেছেন: ', 'added new customer '), customer) }
        : { ...base, tone: 'join', who: customer, what: t('অ্যাপে যোগ দিয়েছেন', 'joined in the app') };
  }
}

const PROGRAM_FIELD: Record<string, Text> = {
  name: t('কার্ডের নাম', 'card name'),
  total: t('কার্ডে স্ট্যাম্প', 'stamps per card'),
  items: t('রিওয়ার্ড আইটেম', 'reward items'),
  minPurchase: t('সর্বনিম্ন কেনাকাটা', 'minimum purchase'),
  dailyLimit: t('দৈনিক সীমা', 'daily limit'),
  expiryDays: t('স্ট্যাম্পের মেয়াদ', 'stamp expiry'),
  welcome: t('স্বাগতম স্ট্যাম্প', 'welcome stamp'),
  color: t('কার্ডের রং', 'card colour'),
};
const BRANCH_FIELD: Record<string, Text> = {
  nameBn: t('নাম', 'name'),
  nameEn: t('নাম', 'name'),
  addressBn: t('ঠিকানা', 'address'),
  addressEn: t('ঠিকানা', 'address'),
  latitude: t('ম্যাপের অবস্থান', 'map pin'),
  longitude: t('ম্যাপের অবস্থান', 'map pin'),
  openMinute: t('খোলা-বন্ধের সময়', 'hours'),
  closeMinute: t('খোলা-বন্ধের সময়', 'hours'),
};
const SETTING_FIELD: Record<string, Text> = {
  contactPhone: t('যোগাযোগের নম্বর', 'contact number'),
  facebookUrl: t('ফেসবুক পেজ', 'Facebook page'),
  helpUrl: t('সাহায্যের পেজ', 'help page'),
  privacyUrl: t('প্রাইভেসি পলিসি', 'privacy policy'),
  termsUrl: t('শর্তাবলী', 'terms'),
  rewardValidDays: t('রিওয়ার্ডের মেয়াদ', 'reward validity'),
  inactiveAfterDays: t('নিষ্ক্রিয়ের দিন', 'inactive days'),
  undoMinutes: t('বাতিলের সময়', 'undo window'),
  staffIdleMinutes: t('স্টাফ লগআউটের সময়', 'staff sign-out time'),
};
const GAME_FIELD: Record<string, Text> = {
  enabled: t('গেম চালু/বন্ধ', 'game on/off'),
  coinTarget: t('রিওয়ার্ডের কয়েন', 'coins for the reward'),
  adBonus: t('বিজ্ঞাপনের বোনাস', 'ad bonus'),
  missPenalty: t('আউটলেট মিসের জরিমানা', 'missed-outlet penalty'),
  dailyCoinCap: t('দিনের কয়েন সীমা', 'daily coin limit'),
  rewardBn: t('রিওয়ার্ড', 'reward'),
  rewardEn: t('রিওয়ার্ড', 'reward'),
  rewardValidDays: t('রিওয়ার্ডের মেয়াদ', 'reward validity'),
};
const SEGMENT: Record<string, Text> = {
  all: t('সব গ্রাহক', 'all customers'),
  active: t('সক্রিয়', 'active'),
  ready: t('রিওয়ার্ড রেডি', 'reward ready'),
  inactive: t('নিষ্ক্রিয়', 'inactive'),
};

/** "stamps per card, daily limit": the named fields, each once, in both languages. */
function fieldList(csv: unknown, names: Record<string, Text>): Text {
  const seen = new Set<string>();
  const list = String(csv ?? '')
    .split(',')
    .filter(Boolean)
    .map((k) => names[k])
    .filter((x): x is Text => !!x && !seen.has(x.en) && !!seen.add(x.en));
  return list.length ? { bn: list.map((x) => x.bn).join(', '), en: list.map((x) => x.en).join(', ') } : t('বিবরণ', 'details');
}

function changeSentence(i: ChangeLogItemDto): ActivitySentence {
  const who = i.actor.name ? same(i.actor.name) : i.actor.kind === 'system' ? t('সিস্টেম', 'The system') : i.actor.kind === 'customer' ? t('একজন গ্রাহক', 'A customer') : t('একজন স্টাফ', 'A staff member');
  const d = i.details ?? {};
  const outlet = i.target.title ?? i.branch ?? t('একটি আউটলেট', 'an outlet');
  const offer = i.target.title ? join(same('“'), i.target.title, same('”')) : t('একটি অফার', 'an offer');
  const ad = i.target.title ? join(same('“'), i.target.title, same('”')) : t('একটি বিজ্ঞাপন', 'an ad');
  const person = same(i.target.name ?? '').en ? same(i.target.name!) : t('একজন স্টাফ', 'a staff member');
  const customer = i.target.name
    ? join(same(i.target.name), i.target.memberNo ? same(` (${memberCode(i.target.memberNo)})`) : same(''))
    : i.target.memberNo
      ? same(memberCode(i.target.memberNo))
      : t('একজন গ্রাহক', 'a customer');
  const role = typeof d.role === 'string' && d.role in ROLE_TEXT ? ROLE_TEXT[d.role as keyof typeof ROLE_TEXT] : t('স্টাফ', 'staff');
  const customerId = i.target.kind === 'Customer' ? i.target.id : null;
  const s = (what: Text): ActivitySentence => ({ who, what, customerId, tone: 'change' });

  switch (i.action) {
    case 'branch.create':
      return s(join(t('নতুন আউটলেট যোগ করেছেন: ', 'added outlet '), outlet));
    case 'branch.update':
      return s(join(outlet, t(' আউটলেটের ', ': changed the '), fieldList(d.fields, BRANCH_FIELD), t(' বদলেছেন', '')));
    case 'branch.hours': {
      const open = typeof d.openMinute === 'number' ? hour12(d.openMinute % 1440) : '';
      const close = typeof d.closeMinute === 'number' ? hour12(d.closeMinute % 1440) : '';
      return s(join(outlet, t(` আউটলেটের সময় করেছেন ${bnDigits(open)} – ${bnDigits(close)}`, `: changed hours to ${open} – ${close}`)));
    }
    case 'offer.create':
      return s(join(t('অফার তৈরি করেছেন: ', 'created offer '), offer));
    case 'offer.update':
      return s(join(t('অফার এডিট করেছেন: ', 'edited offer '), offer));
    case 'offer.pause':
      return s(join(t('অফার বন্ধ রেখেছেন: ', 'paused offer '), offer));
    case 'offer.resume':
      return s(join(t('অফার আবার চালু করেছেন: ', 'resumed offer '), offer));
    case 'offer.delete':
      return s(join(t('অফার মুছেছেন: ', 'deleted offer '), offer));
    case 'program.update': {
      const done = typeof d.completedCards === 'number' && d.completedCards > 0 ? d.completedCards : 0;
      return s(
        join(
          t('লয়্যালটি কার্ড বদলেছেন: ', 'changed the loyalty card: '),
          fieldList(d.fields, PROGRAM_FIELD),
          done ? t(` · ${bnDigits(String(done))}টি কার্ড পূর্ণ হয়েছে`, ` · ${done} card${done === 1 ? '' : 's'} completed`) : same(''),
        ),
      );
    }
    case 'sms.create': {
      const n = typeof d.recipients === 'number' ? d.recipients : null;
      const name = i.target.name ? same(`“${i.target.name}”`) : t('একটি', 'an');
      return s(join(t('SMS ক্যাম্পেইন তৈরি করেছেন: ', 'created SMS campaign '), name, n !== null ? t(` (${bnDigits(String(n))} জন)`, ` for ${n} people`) : same('')));
    }
    case 'settings.update':
      return s(join(t('সেটিংস বদলেছেন: ', 'changed settings: '), fieldList(d.fields, SETTING_FIELD)));
    case 'game.update':
      return s(join(t('পেঙ্গুইন রান গেম বদলেছেন: ', 'changed the Penguin Run game: '), fieldList(d.fields, GAME_FIELD)));
    case 'ad.create':
      return s(join(t('পোস্টার বিজ্ঞাপন যোগ করেছেন: ', 'added poster ad '), ad));
    case 'ad.update':
      return s(join(t('পোস্টার বিজ্ঞাপন এডিট করেছেন: ', 'edited poster ad '), ad));
    case 'ad.pause':
      return s(join(t('পোস্টার বিজ্ঞাপন বন্ধ রেখেছেন: ', 'paused poster ad '), ad));
    case 'ad.resume':
      return s(join(t('পোস্টার বিজ্ঞাপন আবার চালু করেছেন: ', 'resumed poster ad '), ad));
    case 'ad.delete':
      return s(join(t('পোস্টার বিজ্ঞাপন মুছেছেন: ', 'deleted poster ad '), ad));
    case 'sms.balance':
      return s(t(`SMS ব্যালান্স ${bnDigits(String(d.balance ?? ''))} করেছেন`, `set the SMS balance to ${d.balance ?? ''}`));
    case 'staff.create':
      return s(join(t('নতুন ', 'added '), role, t(' যোগ করেছেন: ', ' '), person));
    case 'staff.update':
      return s(join(t('স্টাফের তথ্য বদলেছেন: ', 'updated '), person));
    case 'staff.activate':
      return s(join(t('আবার চালু করেছেন: ', 'switched back on '), person));
    case 'staff.deactivate':
      return s(join(t('বন্ধ করেছেন: ', 'switched off '), person));
    case 'staff.reset_password':
    case 'staff.reset_pin': // entries from when staff had PINs
      return s(join(t('পাসওয়ার্ড রিসেট করেছেন: ', 'reset the password of '), person));
    case 'customer.create':
      return s(join(t('নতুন গ্রাহক যোগ করেছেন: ', 'added customer '), customer));
    case 'customer.note':
      return s(join(t('নোট আপডেট করেছেন: ', 'updated the note on '), customer));
    case 'customer.erase':
      return i.actor.kind === 'customer' ? { ...s(t('নিজের অ্যাকাউন্ট মুছে দিয়েছেন', 'deleted their account')), who: customer } : s(join(t('অ্যাকাউন্ট মুছেছেন: ', 'deleted the account of '), customer));
    case 'customers.export':
      return s(join(t('গ্রাহক তালিকা এক্সপোর্ট করেছেন', 'exported the customer list'), typeof d.segment === 'string' && SEGMENT[d.segment] ? join(same(' ('), SEGMENT[d.segment], same(')')) : same('')));
    case 'stamps.adjust': {
      const delta = typeof d.delta === 'number' ? d.delta : 0;
      const reason = typeof d.reason === 'string' && d.reason ? same(` · “${d.reason}”`) : same('');
      return s(join(t('', 'adjusted '), customer, t('-এর কার্ডে ', "'s card by "), stamps(delta), t(' সমন্বয় করেছেন', ''), reason));
    }
    default:
      return s(same(i.action));
  }
}

export const sentenceOf = (i: ActivityLogItemDto): ActivitySentence => (i.source === 'counter' ? counterSentence(i) : changeSentence(i));

/** "Admin" / "অ্যাডমিন" under a staff name in a change entry. */
export const actorRole = (i: ActivityLogItemDto): Text | null => (i.source === 'change' && i.actor.role ? ROLE_TEXT[i.actor.role] : null);
