import 'server-only';
import { Prisma, type Tx } from '../db';
import { REWARD_ITEMS } from '@/lib/program';
import { DAY, dhakaDateColumn, dhakaDayKey, dhakaDayStart, dhakaDaysAgo } from '@/lib/domain/time';
import type { DashboardDays, DashboardDto } from '@/lib/contracts/admin';
import { recentActivity } from './activity';
import { liveOfferWhere } from './offers';

/** "Same outlets" for raw SQL: nothing for all outlets, otherwise `AND <column> = ANY(<ids>)`. */
const inBranches = (column: string, branchIds: string[] | null) =>
  branchIds ? Prisma.sql`AND ${Prisma.raw(`"${column}"`)} = ANY(${branchIds}::uuid[])` : Prisma.empty;

type DayRow = { day: string; n: number };
const DHAKA_DAY = (column: string) => Prisma.raw(`to_char(("${column}" AT TIME ZONE 'Asia/Dhaka')::date, 'YYYY-MM-DD')`);

/**
 * The management dashboard (MG-01, MG-02) for one outlet, a manager's outlets or all of them, over the last `days` Dhaka days
 * (today included), with the same length of time before it for the change. Definitions follow section 15 of the business
 * documentation: a visit is one customer at one outlet on one day, an active member has a visit in the period, and the
 * return rate is members with 2+ visits divided by active members. Stamps are counter stamps (purchases net of undos), so the
 * daily chart and the total agree. SMS and offers are company-wide.
 */
export async function dashboardFor(tx: Tx, input: { branchIds: string[] | null; now: Date; days?: DashboardDays }): Promise<DashboardDto> {
  const { branchIds, now } = input;
  const days = input.days ?? 30;
  const start = dhakaDaysAgo(now, days - 1);
  const prevStart = dhakaDaysAgo(now, 2 * days - 1);
  const dayOfMonthStart = new Date(`${dhakaDayKey(now).slice(0, 8)}01T00:00:00+06:00`);
  const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};
  const redeemedAt = branchIds ? { redeemedBranchId: { in: branchIds } } : {};
  const joinedAt = branchIds ? { joinedBranchId: { in: branchIds } } : {};
  const purchase = { source: 'PURCHASE' as const, ...branchFilter };

  const [
    customers,
    newCustomers,
    newCustomersPrevious,
    stamps,
    stampsPrevious,
    visits,
    visitsPrevious,
    redeemed,
    redeemedPrevious,
    periodVisitors,
    popular,
    recent,
    balance,
    smsUsed,
    liveOffers,
    pausedOffers,
    claims,
  ] = await Promise.all([
    tx.customer.count({ where: { deletedAt: null, ...joinedAt } }),
    tx.customer.count({ where: { deletedAt: null, joinedAt: { gte: start }, ...joinedAt } }),
    tx.customer.count({ where: { deletedAt: null, joinedAt: { gte: prevStart, lt: start }, ...joinedAt } }),
    tx.stampEntry.aggregate({ _sum: { count: true }, where: { createdAt: { gte: start }, ...purchase } }),
    tx.stampEntry.aggregate({ _sum: { count: true }, where: { createdAt: { gte: prevStart, lt: start }, ...purchase } }),
    tx.visit.count({ where: { day: { gte: dhakaDateColumn(start) }, ...branchFilter } }),
    tx.visit.count({ where: { day: { gte: dhakaDateColumn(prevStart), lt: dhakaDateColumn(start) }, ...branchFilter } }),
    tx.voucher.count({ where: { redeemedAt: { gte: start }, ...redeemedAt } }),
    tx.voucher.count({ where: { redeemedAt: { gte: prevStart, lt: start }, ...redeemedAt } }),
    tx.visit.groupBy({ by: ['customerId'], where: { day: { gte: dhakaDateColumn(start) }, ...branchFilter }, _count: { _all: true } }),
    tx.voucher.groupBy({
      by: ['chosenItemId'],
      where: { redeemedAt: { gte: start }, chosenItemId: { not: null }, ...redeemedAt },
      _count: { _all: true },
      orderBy: { _count: { chosenItemId: 'desc' } },
      take: 4,
    }),
    recentActivity(tx, { branchIds, since: start, limit: 8 }),
    tx.setting.findUnique({ where: { key: 'sms.balance' } }),
    tx.$queryRaw<{ n: number }[]>`
      SELECT COALESCE(SUM(c."parts"), 0)::int AS n
      FROM "SmsMessage" m JOIN "SmsCampaign" c ON c."id" = m."campaignId"
      WHERE m."status" = 'SENT' AND m."sentAt" >= ${dayOfMonthStart}`,
    // "Live" means what customers see right now (BR-19): an offer past its end date is not live even if nobody paused it.
    tx.offer.count({ where: liveOfferWhere(now) }),
    tx.offer.count({ where: { status: 'PAUSED', deletedAt: null } }),
    tx.offerClaim.count(),
  ]);

  const [dailyStamps, dailyVisits, dailyRewards, dailyJoined, hours, weekdays] = await Promise.all([
    tx.$queryRaw<DayRow[]>`
      SELECT ${DHAKA_DAY('createdAt')} AS day, SUM("count")::int AS n FROM "StampEntry"
      WHERE "source" = 'PURCHASE' AND "createdAt" >= ${start} ${inBranches('branchId', branchIds)} GROUP BY 1`,
    tx.visit.groupBy({ by: ['day'], where: { day: { gte: dhakaDateColumn(start) }, ...branchFilter }, _count: { _all: true } }),
    tx.$queryRaw<DayRow[]>`
      SELECT ${DHAKA_DAY('redeemedAt')} AS day, COUNT(*)::int AS n FROM "Voucher"
      WHERE "redeemedAt" >= ${start} ${inBranches('redeemedBranchId', branchIds)} GROUP BY 1`,
    tx.$queryRaw<DayRow[]>`
      SELECT ${DHAKA_DAY('joinedAt')} AS day, COUNT(*)::int AS n FROM "Customer"
      WHERE "deletedAt" IS NULL AND "joinedAt" >= ${start} ${inBranches('joinedBranchId', branchIds)} GROUP BY 1`,
    // Counter work by hour: each stamp given and each reward handed out.
    tx.$queryRaw<{ hour: number; n: number }[]>`
      SELECT h AS hour, COUNT(*)::int AS n FROM (
        SELECT EXTRACT(HOUR FROM "createdAt" AT TIME ZONE 'Asia/Dhaka')::int AS h FROM "StampEntry"
        WHERE "source" = 'PURCHASE' AND "count" > 0 AND "createdAt" >= ${start} ${inBranches('branchId', branchIds)}
        UNION ALL
        SELECT EXTRACT(HOUR FROM "redeemedAt" AT TIME ZONE 'Asia/Dhaka')::int FROM "Voucher"
        WHERE "redeemedAt" >= ${start} ${inBranches('redeemedBranchId', branchIds)}
      ) w GROUP BY h`,
    tx.$queryRaw<{ weekday: number; n: number }[]>`
      SELECT EXTRACT(DOW FROM "day")::int AS weekday, COUNT(*)::int AS n FROM "Visit"
      WHERE "day" >= ${dhakaDateColumn(start)} ${inBranches('branchId', branchIds)} GROUP BY 1`,
  ]);

  // One row per day of the period, with zeros where nothing happened.
  const byDay = (rows: DayRow[]) => new Map(rows.map((r) => [r.day, r.n]));
  const stampsOn = byDay(dailyStamps);
  const visitsOn = new Map(dailyVisits.map((v) => [v.day.toISOString().slice(0, 10), v._count._all]));
  const rewardsOn = byDay(dailyRewards);
  const joinedOn = byDay(dailyJoined);
  const daily = Array.from({ length: days }, (_, i) => {
    const day = dhakaDayKey(new Date(dhakaDayStart(now).getTime() - (days - 1 - i) * DAY + 12 * 3_600_000));
    return { day, stamps: stampsOn.get(day) ?? 0, visits: visitsOn.get(day) ?? 0, rewards: rewardsOn.get(day) ?? 0, newCustomers: joinedOn.get(day) ?? 0 };
  });

  const activeMembers = periodVisitors.length;
  const returning = periodVisitors.filter((v) => v._count._all >= 2).length;
  const topIds = [...periodVisitors].sort((a, b) => b._count._all - a._count._all).slice(0, 5);
  const topNames = topIds.length ? await tx.customer.findMany({ where: { id: { in: topIds.map((t) => t.customerId) }, deletedAt: null }, select: { id: true, name: true } }) : [];
  const nameOf = new Map(topNames.map((c) => [c.id, c.name]));

  return {
    branchIds,
    days,
    totals: {
      customers,
      newCustomers,
      newCustomersPrevious,
      stamps: stamps._sum.count ?? 0,
      stampsPrevious: stampsPrevious._sum.count ?? 0,
      visits,
      visitsPrevious,
      rewardsRedeemed: redeemed,
      rewardsPrevious: redeemedPrevious,
      activeMembers,
      returnRate: activeMembers === 0 ? 0 : returning / activeMembers,
    },
    daily,
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hours.find((h) => h.hour === hour)?.n ?? 0 })),
    weekdays: Array.from({ length: 7 }, (_, weekday) => ({ weekday, visits: weekdays.find((w) => w.weekday === weekday)?.n ?? 0 })),
    outlets: branchIds && branchIds.length === 1 ? [] : await outletBreakdown(tx, { branchIds, start }),
    popularRewards: popular.map((p) => {
      const item = REWARD_ITEMS.find((i) => i.id === p.chosenItemId);
      return { id: p.chosenItemId ?? '', name: item?.name ?? { bn: p.chosenItemId ?? '', en: p.chosenItemId ?? '' }, count: p._count._all };
    }),
    topCustomers: topIds.filter((t) => nameOf.has(t.customerId)).map((t) => ({ id: t.customerId, name: nameOf.get(t.customerId) ?? null, visits: t._count._all })),
    recent,
    sms: { balance: typeof balance?.value === 'number' ? balance.value : 0, usedThisMonth: smsUsed[0]?.n ?? 0 },
    offers: { live: liveOffers, paused: pausedOffers, claims },
  };
}

/** Each outlet in view with its figures for the period, busiest (most visits) first. Closed outlets only if they did something. */
async function outletBreakdown(tx: Tx, input: { branchIds: string[] | null; start: Date }): Promise<DashboardDto['outlets']> {
  const { branchIds, start } = input;
  const scope = branchIds ? { in: branchIds } : undefined;
  const [branches, stamps, visits, rewards, joined] = await Promise.all([
    tx.branch.findMany({ where: scope ? { id: scope } : {}, select: { id: true, nameBn: true, nameEn: true, chipColor: true, active: true, sortOrder: true } }),
    tx.stampEntry.groupBy({ by: ['branchId'], where: { source: 'PURCHASE', createdAt: { gte: start }, ...(scope ? { branchId: scope } : { branchId: { not: null } }) }, _sum: { count: true } }),
    tx.visit.groupBy({ by: ['branchId'], where: { day: { gte: dhakaDateColumn(start) }, ...(scope ? { branchId: scope } : {}) }, _count: { _all: true } }),
    tx.voucher.groupBy({ by: ['redeemedBranchId'], where: { redeemedAt: { gte: start }, ...(scope ? { redeemedBranchId: scope } : { redeemedBranchId: { not: null } }) }, _count: { _all: true } }),
    tx.customer.groupBy({ by: ['joinedBranchId'], where: { deletedAt: null, joinedAt: { gte: start }, ...(scope ? { joinedBranchId: scope } : { joinedBranchId: { not: null } }) }, _count: { _all: true } }),
  ]);
  const of = <T extends { _count?: { _all: number }; _sum?: { count: number | null } }>(rows: T[], key: (r: T) => string | null) =>
    new Map(rows.map((r) => [key(r), r._sum ? (r._sum.count ?? 0) : (r._count?._all ?? 0)]));
  const s = of(stamps, (r) => r.branchId);
  const v = of(visits, (r) => r.branchId);
  const r = of(rewards, (x) => x.redeemedBranchId);
  const j = of(joined, (x) => x.joinedBranchId);
  return branches
    .map((b) => ({ id: b.id, name: { bn: b.nameBn, en: b.nameEn }, chip: b.chipColor, stamps: s.get(b.id) ?? 0, visits: v.get(b.id) ?? 0, rewards: r.get(b.id) ?? 0, newCustomers: j.get(b.id) ?? 0, active: b.active, order: b.sortOrder }))
    .filter((b) => b.active || b.stamps || b.visits || b.rewards || b.newCustomers)
    .sort((a, b) => b.visits - a.visits || b.stamps - a.stamps || a.order - b.order)
    .map(({ active: _active, order: _order, ...row }) => row);
}
