/**
 * Seeds the database.
 *
 *  1. Reference data, always: ChaJoy's outlets (names, addresses and coordinates from Google Maps; opening hours are
 *     placeholders until ChaJoy supplies them, decision D-06). The default program is created by a migration.
 *     SEED_OUTLETS=refresh also brings existing outlets' names, addresses and coordinates up to date with lib/data.ts.
 *  2. Demo data, in development only: staff in every role, eight customers with a believable history, five offers and an SMS
 *     balance. It is built with the same functions the API uses (writeStamps, redeemVoucher, claimOffer), so every ledger row,
 *     counter and voucher obeys the real rules. Run `npm run db:seed` again any time: nothing is created twice, and demo
 *     customers from before passwords existed get what they are missing.
 *
 * Demo phone numbers are +880 1700-0000NN for staff and +880 1700-000NNN for customers. In development nothing is ever sent
 * to them (the SMS provider is the console and OTP_MODE=fixed). Everyone's password is SEED_PASSWORD from .env.local.
 *
 * Run with: npm run db:seed
 */
import { config as loadEnv } from 'dotenv';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

import { closeDb, db, lockCard, type Tx } from '@/server/db';
import { env } from '@/server/env';
import { hashPassword } from '@/server/crypto';
import { createCustomer } from '@/server/domain/customers';
import { writeStamps } from '@/server/domain/ledger';
import { claimOffer } from '@/server/domain/offers';
import { getProgram } from '@/server/domain/program';
import { redeemVoucher } from '@/server/domain/vouchers';
import { addDays, DAY } from '@/lib/domain/time';
import type { StaffRole } from '@/lib/domain/permissions';
import { branches as sampleBranches, offers as sampleOffers } from '@/lib/data';

const HOUR = 3_600_000;

async function seedBranches() {
  const refresh = process.env.SEED_OUTLETS === 'refresh';
  let order = 0;
  for (const b of sampleBranches) {
    const data = {
      nameBn: b.name.bn,
      nameEn: b.name.en,
      addressBn: b.address.bn,
      addressEn: b.address.en,
      latitude: b.lat,
      longitude: b.lng,
      isMain: b.main,
      chipColor: b.chip,
      sortOrder: order++,
    };
    // Created once and never overwritten, so a re-run of the seed cannot undo what ChaJoy changed. SEED_OUTLETS=refresh is
    // the one exception: it rewrites the names, addresses, coordinates and order from lib/data.ts, and never the opening
    // hours, the colour, the main outlet or whether the outlet is open.
    const { nameBn, nameEn, addressBn, addressEn, latitude, longitude, sortOrder } = data;
    await db().branch.upsert({
      where: { slug: b.id },
      create: { slug: b.id, openMinute: 11 * 60, closeMinute: 23 * 60, ...data },
      update: refresh ? { nameBn, nameEn, addressBn, addressEn, latitude, longitude, sortOrder } : {},
    });
  }
  console.log(`outlets: ${sampleBranches.length}${refresh ? ' (names, addresses and coordinates refreshed)' : ''}`);
}

// ---------------------------------------------------------------------------------------------
// Demo data
// ---------------------------------------------------------------------------------------------

type StaffSpec = { phone: string; name: string; role: StaffRole; branches: string[]; active?: boolean; email?: string; /** Still has to set their own password. */ firstPassword?: boolean };

const STAFF: StaffSpec[] = [
  { phone: '+8801700000006', name: 'Nadia', role: 'SUPER_ADMIN', branches: [], email: 'nadia@example.com' },
  { phone: '+8801700000001', name: 'Rafiq', role: 'ADMIN', branches: [] },
  { phone: '+8801700000007', name: 'Kamal', role: 'BRANCH_OWNER', branches: ['mirpur-10'], email: 'kamal@example.com' },
  { phone: '+8801700000009', name: 'Farid', role: 'BRANCH_OWNER', branches: ['mohammadpur'] },
  { phone: '+8801700000002', name: 'Sohel', role: 'MANAGER', branches: ['mohammadpur'] },
  { phone: '+8801700000003', name: 'Rakib', role: 'CASHIER', branches: ['mirpur-10'] },
  { phone: '+8801700000004', name: 'Mitu', role: 'CASHIER', branches: ['mirpur-10'] },
  { phone: '+8801700000008', name: 'Shuvo', role: 'CASHIER', branches: ['mohammadpur'] },
  { phone: '+8801700000005', name: 'Jui', role: 'CASHIER', branches: ['rampura'], active: false },
  { phone: '+8801700000010', name: 'Rumi', role: 'CASHIER', branches: ['mirpur-10'], firstPassword: true },
];

/** The hash of the demo password, shared by the demo staff and customers. */
async function demoPasswordHash(): Promise<string> {
  const password = process.env.SEED_PASSWORD || process.env.SEED_STAFF_PIN;
  if (!password || password.length < 6) throw new Error('Set SEED_PASSWORD (8 or more characters) in .env.local so the demo staff and customers can sign in');
  return hashPassword(password);
}

async function seedStaff(passwordHash: string) {
  const slugToId = new Map((await db().branch.findMany({ select: { id: true, slug: true } })).map((b) => [b.slug, b.id]));
  let made = 0;
  for (const s of STAFF) {
    const existing = await db().staff.findUnique({ where: { phone: s.phone }, select: { id: true } });
    if (existing) continue;
    await db().staff.create({
      data: {
        phone: s.phone,
        name: s.name,
        email: s.email ?? null,
        role: s.role,
        active: s.active ?? true,
        passwordHash,
        passwordChangedAt: s.firstPassword ? null : new Date(),
        mustChangePassword: s.firstPassword ?? false,
        branches: { create: s.branches.map((slug) => ({ branchId: slugToId.get(slug)! })) },
      },
    });
    made += 1;
  }
  console.log(`staff: ${made} new, ${STAFF.length - made} already there`);
}

type CustomerSpec = {
  name: string;
  phone: string;
  language: 'EN' | 'BN';
  birthday: string;
  smsConsent: boolean;
  home: string;
  /** Signed up by themself (no welcome stamp) instead of being added by a cashier at `home`. */
  self?: boolean;
  /** Added by a cashier and not opened the app yet: no date of birth and no password. */
  notSetUp?: boolean;
  /** How many days ago they joined. 0 = today. */
  joined: number;
  /** Counter visits and the purchase stamps over them (at most 2 per visit, the program's daily limit). */
  visits: number;
  stamps: number;
  /** How many days ago the last visit was. */
  last: number;
};

const CUSTOMERS: CustomerSpec[] = [
  { name: 'Tanvir Ahmed', phone: '+8801700000101', language: 'EN', birthday: '1996-03-12', smsConsent: true, home: 'mirpur-10', joined: 190, visits: 23, stamps: 46, last: 2 },
  { name: 'Nusrat Jahan', phone: '+8801700000102', language: 'BN', birthday: '2001-07-30', smsConsent: true, home: 'mirpur-10', joined: 140, visits: 17, stamps: 29, last: 0 },
  { name: 'Sakib Hasan', phone: '+8801700000103', language: 'EN', birthday: '1994-02-08', smsConsent: false, home: 'mirpur-10', notSetUp: true, joined: 0, visits: 0, stamps: 0, last: 0 },
  { name: 'Farhana Islam', phone: '+8801700000104', language: 'BN', birthday: '1989-12-21', smsConsent: true, home: 'mohammadpur', joined: 160, visits: 17, stamps: 33, last: 5 },
  { name: 'Rashed Karim', phone: '+8801700000105', language: 'EN', birthday: '1992-05-16', smsConsent: true, home: 'mirpur-10', joined: 90, visits: 12, stamps: 19, last: 1 },
  { name: 'Mehedi Hasan', phone: '+8801700000106', language: 'EN', birthday: '1998-09-03', smsConsent: false, home: 'rampura', joined: 100, visits: 2, stamps: 2, last: 41 },
  { name: 'Tasnim Rahman', phone: '+8801700000107', language: 'BN', birthday: '1999-11-14', smsConsent: true, home: 'uttara-bns', self: true, joined: 80, visits: 9, stamps: 15, last: 3 },
  { name: 'Arif Chowdhury', phone: '+8801700000108', language: 'EN', birthday: '1986-01-27', smsConsent: true, home: 'badda', self: true, joined: 75, visits: 1, stamps: 1, last: 52 },
];

/** Spreads `stamps` over `visits`, at most 2 each, front-loading the extras. [2,2,1,1,1] for 5 visits and 7 stamps. */
function schedule(visits: number, stamps: number): number[] {
  if (visits === 0) return [];
  if (stamps > visits * 2 || stamps < visits) throw new Error(`cannot spread ${stamps} stamps over ${visits} visits`);
  const out = Array<number>(visits).fill(1);
  for (let extra = stamps - visits, i = 0; extra > 0; extra--, i++) out[i] += 1;
  return out;
}

/** 14:00 Dhaka time on the day `daysAgo` days before `now`, plus a few minutes so rows on one day are ordered. Never in the future. */
const dhakaAfternoon = (now: Date, daysAgo: number, minutes = 0) => {
  const d = new Date(now.getTime() - daysAgo * DAY);
  const at = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8, minutes, 0));
  return at.getTime() > now.getTime() ? new Date(now.getTime() - (50 - Math.min(minutes, 45)) * 60_000) : at;
};

type Ids = { branch: Map<string, string>; /** Active cashiers by outlet. */ cashier: Map<string, string[]>; /** Anyone who was ever a cashier there. */ creator: Map<string, string>; passwordHash: string };

/** What the first-time setup saves, for the demo customers who have done it. */
const setupOf = (spec: CustomerSpec, ids: Ids, at: Date) => ({ birthday: new Date(`${spec.birthday}T00:00:00.000Z`), passwordHash: ids.passwordHash, passwordChangedAt: at, profileCompletedAt: at });

/**
 * A demo customer made by an older seed, before passwords and before "who opened the account" meant anything: gives them a
 * password, a date of birth if they have none, and the outlet and cashier of a customer added at the counter. Their stamps are
 * not touched. Does nothing to one who has a password already.
 */
async function updateDemoCustomer(existing: { id: string; birthday: Date | null }, spec: CustomerSpec, ids: Ids, now: Date) {
  const homeId = ids.branch.get(spec.home)!;
  await db().customer.update({
    where: { id: existing.id },
    data: {
      ...setupOf(spec, ids, now),
      ...(existing.birthday ? { birthday: existing.birthday } : {}),
      ...(spec.self ? {} : { joinedVia: 'COUNTER', joinedBranchId: homeId, createdById: ids.creator.get(homeId) ?? null }),
    },
  });
}

async function seedDemoCustomer(spec: CustomerSpec, now: Date, ids: Ids): Promise<'new' | 'updated' | 'there'> {
  const existing = await db().customer.findUnique({ where: { phone: spec.phone }, select: { id: true, birthday: true, passwordHash: true } });
  if (existing) {
    if (existing.passwordHash || spec.notSetUp) return 'there';
    await updateDemoCustomer(existing, spec, ids, now);
    return 'updated';
  }

  const homeId = ids.branch.get(spec.home)!;
  const otherIds = [...ids.branch.values()].filter((id) => id !== homeId);
  const cashiersAt = (branchId: string) => ids.cashier.get(branchId) ?? [];
  const joinedAt = dhakaAfternoon(now, spec.joined, 0);
  const creatorId = ids.creator.get(homeId) ?? null;

  const customerId = await db().$transaction(
    async (tx: Tx) => {
      const program = await getProgram(tx);
      const created = await createCustomer(tx, {
        phone: spec.phone,
        name: spec.name,
        joinedVia: spec.self ? 'SELF' : 'COUNTER',
        smsConsent: spec.smsConsent,
        language: spec.language,
        createdById: spec.self ? null : creatorId,
        branchId: spec.self ? null : homeId,
        at: joinedAt,
      });
      const customerId = created.customer.id;
      if (!spec.notSetUp) await tx.customer.update({ where: { id: customerId }, data: setupOf(spec, ids, joinedAt) });
      await lockCard(tx, customerId);

      const perVisit = schedule(spec.visits, spec.stamps);
      const firstDay = Math.max(spec.joined - 1, spec.last);
      for (let i = 0; i < perVisit.length; i++) {
        const daysAgo = perVisit.length === 1 ? spec.last : Math.round(firstDay - (i * (firstDay - spec.last)) / (perVisit.length - 1));
        const at = dhakaAfternoon(now, daysAgo, 5 + (i % 40));
        const branchId = i % 5 === 4 ? otherIds[i % otherIds.length] : homeId; // BR-05: stamps count at every outlet
        const staffId = cashiersAt(branchId)[i % Math.max(1, cashiersAt(branchId).length)] ?? creatorId;
        const card = await tx.card.findUniqueOrThrow({ where: { customerId } });
        await writeStamps(tx, { customerId, card, program, delta: perVisit[i], source: 'PURCHASE', at, branchId, staffId, visit: true });
      }
      return customerId;
    },
    { maxWait: 20_000, timeout: 180_000 },
  );

  // Rewards: redeem every second old voucher a few days after it was issued, keep the newest, and let any that were left
  // for more than 30 days lapse, so the Rewards screen has ready, used and expired vouchers to show.
  const vouchers = await db().voucher.findMany({ where: { customerId, source: 'CARD' }, orderBy: { issuedAt: 'asc' } });
  const cashier = cashiersAt(homeId)[0] ?? creatorId;
  for (let j = 0; j < vouchers.length - 1; j++) {
    if (j % 2 !== 0 || !cashier) continue;
    const v = vouchers[j];
    const at = new Date(v.issuedAt.getTime() + 5 * DAY);
    if (at.getTime() > now.getTime()) continue;
    const choices = Array.isArray(v.choices) ? (v.choices as { id: string }[]) : [];
    await redeemVoucher({ voucherId: v.id, itemId: choices[j % Math.max(1, choices.length)]?.id ?? null, actor: { id: cashier, role: 'CASHIER', branchId: homeId }, at });
  }
  return 'new';
}

async function seedOffers(now: Date) {
  if ((await db().offer.count()) > 0) return;
  for (const o of sampleOffers) {
    const kind = o.kind.toUpperCase() as 'DOUBLE' | 'STAMP' | 'VOUCHER' | 'INFO' | 'BIRTHDAY';
    await db().offer.create({
      data: {
        kind,
        status: 'LIVE',
        badgeBn: o.badge.bn,
        badgeEn: o.badge.en,
        titleBn: o.title.bn,
        titleEn: o.title.en,
        bodyBn: o.body.bn,
        bodyEn: o.body.en,
        terms: o.terms.map((t) => ({ bn: t.bn, en: t.en })),
        bonusStamps: o.bonusStamps ?? null,
        rewardBn: o.reward?.bn ?? null,
        rewardEn: o.reward?.en ?? null,
        voucherDays: o.voucherDays ?? null,
        bg: o.bg,
        fg: o.fg,
        startsAt: addDays(now, -10),
        endsAt: o.endsInDays === null ? null : addDays(now, o.endsInDays),
      },
    });
  }
  console.log(`offers: ${sampleOffers.length}`);
}

async function seedDemo() {
  if (env().NODE_ENV === 'production') throw new Error('Demo data is for development only and is refused in production');
  const now = new Date();
  const passwordHash = await demoPasswordHash();
  await seedStaff(passwordHash);

  const branchRows = await db().branch.findMany({ select: { id: true, slug: true } });
  const staffRows = await db().staff.findMany({ where: { role: 'CASHIER' }, select: { id: true, active: true, branches: { select: { branchId: true } } }, orderBy: { createdAt: 'asc' } });
  const ids: Ids = { branch: new Map(branchRows.map((b) => [b.slug, b.id])), cashier: new Map(), creator: new Map(), passwordHash };
  for (const s of staffRows) {
    for (const { branchId } of s.branches) {
      if (s.active) ids.cashier.set(branchId, [...(ids.cashier.get(branchId) ?? []), s.id]);
      if (!ids.creator.has(branchId)) ids.creator.set(branchId, s.id);
    }
  }

  await seedOffers(now);

  const count = { new: 0, updated: 0, there: 0 };
  for (const spec of CUSTOMERS) count[await seedDemoCustomer(spec, now, ids)] += 1;
  console.log(`demo customers: ${count.new} new, ${count.updated} brought up to date, ${count.there} already there`);

  // Tanvir claims the free-topping offer a few days ago, so his Rewards screen has an offer voucher.
  const tanvir = await db().customer.findUnique({ where: { phone: CUSTOMERS[0].phone }, select: { id: true } });
  const topping = await db().offer.findFirst({ where: { kind: 'VOUCHER', deletedAt: null } });
  if (tanvir && topping && !(await db().offerClaim.findUnique({ where: { offerId_customerId: { offerId: topping.id, customerId: tanvir.id } } }))) {
    await claimOffer({ customerId: tanvir.id, offerId: topping.id, at: addDays(now, -3) });
  }

  await db().setting.upsert({ where: { key: 'sms.balance' }, create: { key: 'sms.balance', value: 500 }, update: {} });
}

async function main() {
  await seedBranches();
  if (process.env.SEED_DEMO === '0') {
    console.log('demo data skipped (SEED_DEMO=0)');
  } else {
    await seedDemo();
  }
}

main()
  .then(() => closeDb())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : e);
    await closeDb();
    process.exit(1);
  });
