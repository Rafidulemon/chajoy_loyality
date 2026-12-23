/**
 * Seeds the database. Run it again any time: nothing is created twice and nothing already there is changed.
 *
 *  1. Outlets, always: names, addresses and coordinates from Google Maps; opening hours are placeholders until ChaJoy
 *     supplies them (decision D-06). SEED_OUTLETS=refresh also brings existing outlets' names, addresses and coordinates up
 *     to date with lib/data.ts. The default program is created by a migration.
 *  2. Outside production, the accounts to start with: the super admin and the admin, on the real numbers given in
 *     SEED_SUPER_ADMIN_PHONE and SEED_ADMIN_PHONE (kept out of this file, which is public), and four branch owners with two
 *     cashiers each on dummy numbers. Then eight dummy customers with a few weeks of visits, five sample offers and an SMS
 *     balance. The visits go through the same functions the API uses, so every stamp, card and voucher obeys the real rules.
 *
 * Everyone's first password is SEED_PASSWORD from .env.local. The two real accounts must replace it when they first sign in.
 *
 * Run with: npm run db:seed
 */
import { config as loadEnv } from 'dotenv';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

import { closeDb, db, lockCard } from '@/server/db';
import { env } from '@/server/env';
import { hashPassword } from '@/server/crypto';
import { createCustomer } from '@/server/domain/customers';
import { writeStamps } from '@/server/domain/ledger';
import { getProgram } from '@/server/domain/program';
import { redeemVoucher } from '@/server/domain/vouchers';
import type { StaffRole } from '@/lib/domain/permissions';
import { normalizePhone } from '@/lib/domain/phone';
import { addDays, dhakaDayStart } from '@/lib/domain/time';
import { branches as sampleBranches, offers as sampleOffers } from '@/lib/data';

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

type StaffSpec = { phone: string; name: string; role: StaffRole; outlet?: string; /** Must set their own password first. */ firstPassword?: boolean };

/** Each outlet that has staff in the demo: its branch owner and two cashiers. Dummy numbers, +880 1700-0000NN: nothing is ever sent to them. */
const TEAMS = [
  { outlet: 'mirpur-10', owner: 'Kamal', cashiers: ['Rakib', 'Mitu'] },
  { outlet: 'mohammadpur', owner: 'Farid', cashiers: ['Shuvo', 'Tania'] },
  { outlet: 'uttara-bns', owner: 'Nasrin', cashiers: ['Imran', 'Sumi'] },
  { outlet: 'badda', owner: 'Habib', cashiers: ['Rumi', 'Babul'] },
];
const dummy = (n: number) => `+88017000000${n}`;

/** An account on a real number from the environment, or nothing when it is not set. */
function realAccount(variable: string, role: StaffRole, name: string): StaffSpec[] {
  const value = process.env[variable];
  if (!value) {
    console.log(`${variable} is not set: no ${name.toLowerCase()} was added`);
    return [];
  }
  const phone = normalizePhone(value);
  if (!phone) throw new Error(`${variable} is not a valid Bangladeshi mobile number`);
  return [{ phone, name, role, firstPassword: true }];
}

async function seedStaff(passwordHash: string) {
  const staff: StaffSpec[] = [
    ...realAccount('SEED_SUPER_ADMIN_PHONE', 'SUPER_ADMIN', 'Super Admin'),
    ...realAccount('SEED_ADMIN_PHONE', 'ADMIN', 'Admin'),
    ...TEAMS.map((t, i) => ({ phone: dummy(11 + i), name: t.owner, role: 'BRANCH_OWNER' as const, outlet: t.outlet })),
    ...TEAMS.flatMap((t) => t.cashiers.map((name) => ({ name, outlet: t.outlet }))).map((c, i) => ({ ...c, phone: dummy(21 + i), role: 'CASHIER' as const })),
  ];

  const outletId = new Map((await db().branch.findMany({ select: { id: true, slug: true } })).map((b) => [b.slug, b.id]));
  let made = 0;
  for (const s of staff) {
    if (await db().staff.findUnique({ where: { phone: s.phone }, select: { id: true } })) continue;
    await db().staff.create({
      data: {
        phone: s.phone,
        name: s.name,
        role: s.role,
        passwordHash,
        passwordChangedAt: s.firstPassword ? null : new Date(),
        mustChangePassword: s.firstPassword ?? false,
        branches: { create: s.outlet ? [{ branchId: outletId.get(s.outlet)! }] : [] },
      },
    });
    made += 1;
  }
  console.log(`staff: ${made} new, ${staff.length - made} already there`);
}

type CustomerSpec = {
  /** The last three digits of the dummy number, +880 1700-000NNN. */
  no: number;
  name: string;
  language: 'EN' | 'BN';
  birthday: string;
  smsConsent: boolean;
  /** Where they go. A cashier of this outlet added them, unless they signed up themself. */
  outlet: string;
  self?: boolean;
  /** Visits so far, one stamp each and four days apart, and how many days ago the last one was. */
  visits: number;
  last: number;
};

/** Two at each outlet with staff: a reward used, one waiting, cards part way, one who stopped coming and one who has not been in yet. */
const CUSTOMERS: CustomerSpec[] = [
  { no: 101, name: 'Tanvir Ahmed', language: 'EN', birthday: '1996-03-12', smsConsent: true, outlet: 'mirpur-10', visits: 12, last: 2 },
  { no: 102, name: 'Nusrat Jahan', language: 'BN', birthday: '2001-07-30', smsConsent: true, outlet: 'mirpur-10', visits: 6, last: 1 },
  { no: 103, name: 'Farhana Islam', language: 'BN', birthday: '1989-12-21', smsConsent: true, outlet: 'mohammadpur', visits: 9, last: 3 },
  { no: 104, name: 'Rashed Karim', language: 'EN', birthday: '1992-05-16', smsConsent: false, outlet: 'mohammadpur', visits: 3, last: 5 },
  { no: 105, name: 'Tasnim Rahman', language: 'BN', birthday: '1999-11-14', smsConsent: true, outlet: 'uttara-bns', visits: 8, last: 4 },
  { no: 106, name: 'Mehedi Hasan', language: 'EN', birthday: '1998-09-03', smsConsent: false, outlet: 'uttara-bns', visits: 2, last: 45 },
  { no: 107, name: 'Arif Chowdhury', language: 'EN', birthday: '1986-01-27', smsConsent: true, outlet: 'badda', self: true, visits: 4, last: 2 },
  { no: 108, name: 'Sadia Akter', language: 'BN', birthday: '2003-06-18', smsConsent: true, outlet: 'badda', self: true, visits: 0, last: 1 },
];

/** 3 pm in Dhaka, `daysAgo` days before `now`. */
const afternoon = (now: Date, daysAgo: number) => new Date(addDays(dhakaDayStart(now), -daysAgo).getTime() + 15 * 3_600_000);

async function seedCustomer(spec: CustomerSpec, now: Date, passwordHash: string): Promise<boolean> {
  const phone = `+8801700000${spec.no}`;
  if (await db().customer.findUnique({ where: { phone }, select: { id: true } })) return false;
  const branch = await db().branch.findUniqueOrThrow({ where: { slug: spec.outlet }, select: { id: true } });
  const cashier = await db().staff.findFirstOrThrow({ where: { role: 'CASHIER', active: true, branches: { some: { branchId: branch.id } } }, orderBy: { phone: 'asc' }, select: { id: true } });
  const joinedAt = afternoon(now, spec.last + spec.visits * 4);

  const customerId = await db().$transaction(
    async (tx) => {
      const program = await getProgram(tx);
      const { customer } = await createCustomer(tx, {
        phone,
        name: spec.name,
        language: spec.language,
        smsConsent: spec.smsConsent,
        joinedVia: spec.self ? 'SELF' : 'COUNTER',
        createdById: spec.self ? null : cashier.id,
        branchId: spec.self ? null : branch.id,
        at: joinedAt,
      });
      // What the first-time setup saves, so they can sign in.
      await tx.customer.update({ where: { id: customer.id }, data: { birthday: new Date(`${spec.birthday}T00:00:00.000Z`), passwordHash, passwordChangedAt: joinedAt, profileCompletedAt: joinedAt } });
      for (let i = spec.visits - 1; i >= 0; i--) {
        await lockCard(tx, customer.id);
        const card = await tx.card.findUniqueOrThrow({ where: { customerId: customer.id } });
        await writeStamps(tx, { customerId: customer.id, card, program, delta: 1, source: 'PURCHASE', at: afternoon(now, spec.last + i * 4), branchId: branch.id, staffId: cashier.id, visit: true });
      }
      return customer.id;
    },
    { maxWait: 20_000, timeout: 120_000 },
  );

  // Somebody who came back after filling a card has already had that reward.
  const reward = await db().voucher.findFirst({ where: { customerId, source: 'CARD' }, orderBy: { issuedAt: 'asc' } });
  const lastVisit = afternoon(now, spec.last);
  if (reward && reward.issuedAt < lastVisit) {
    const [item] = reward.choices as { id: string }[];
    await redeemVoucher({ voucherId: reward.id, itemId: item?.id ?? null, actor: { id: cashier.id, role: 'CASHIER', branchId: branch.id }, at: lastVisit });
  }
  return true;
}

async function seedCustomers(now: Date, passwordHash: string) {
  let made = 0;
  for (const spec of CUSTOMERS) if (await seedCustomer(spec, now, passwordHash)) made += 1;
  console.log(`customers: ${made} new, ${CUSTOMERS.length - made} already there`);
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

async function main() {
  await seedBranches();
  if (process.env.SEED_DEMO === '0') return console.log('accounts and offers skipped (SEED_DEMO=0)');
  if (env().NODE_ENV === 'production') throw new Error('The seeded accounts share one password, so they are refused in production. Use npm run db:create-admin there');
  const password = process.env.SEED_PASSWORD || process.env.SEED_STAFF_PIN;
  if (!password || password.length < 6) throw new Error('Set SEED_PASSWORD (8 or more characters) in .env.local so the seeded people can sign in');
  const passwordHash = await hashPassword(password);
  const now = new Date();
  await seedStaff(passwordHash);
  await seedCustomers(now, passwordHash);
  await seedOffers(now);
  await db().setting.upsert({ where: { key: 'sms.balance' }, create: { key: 'sms.balance', value: 500 }, update: {} });
}

main()
  .then(() => closeDb())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : e);
    await closeDb();
    process.exit(1);
  });
