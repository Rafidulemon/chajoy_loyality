import 'server-only';
import { db, Prisma, type Tx } from '../db';
import { fail } from '../errors';
import { addDays, dhakaDayStart } from '@/lib/domain/time';
import type { AdminAdDto, AdminGameDto } from '@/lib/contracts/game';
import type { AdSave } from '@/lib/contracts/schemas';
import { writeAudit, type RequestContext } from './audit';
import { AD_FIELDS, readGameSettings, toGameAdDto } from './game';

/**
 * Poster ads for Penguin Run, as management manages them, and the game's figures for the management screen. An ad is a
 * poster (a picture made small in the browser) with a headline and a line of text, shown full screen inside an outlet
 * for a few seconds.
 */

const MAX_IMAGE_BYTES = 400 * 1024;
const WEEK = 7 * 86_400_000;

/** The picture from a data URL, refused unless its bytes really are the type it says (it is served with that type). */
export function decodeAdImage(dataUrl: string): { bytes: Uint8Array<ArrayBuffer>; type: string } {
  const match = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw fail.unprocessable('IMAGE_NOT_ALLOWED', 'The picture is not a WebP, PNG or JPEG data URL');
  const buffer = Buffer.from(match[2], 'base64');
  const bytes = new Uint8Array(new ArrayBuffer(buffer.length));
  bytes.set(buffer);
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) throw fail.unprocessable('IMAGE_NOT_ALLOWED', 'The picture is empty or larger than 400 KB');
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  const ok =
    (match[1] === 'image/png' && bytes[0] === 0x89 && ascii(1, 4) === 'PNG') ||
    (match[1] === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (match[1] === 'image/webp' && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP');
  if (!ok) throw fail.unprocessable('IMAGE_NOT_ALLOWED', 'The picture does not match its type');
  return { bytes, type: match[1] };
}

type AdRow = Prisma.AdGetPayload<{ select: typeof AD_FIELDS }>;
type Counts = { views: number; watched: number; viewsWeek: number; watchedWeek: number };

function toAdminAd(a: AdRow, counts: Counts | undefined, at: Date): AdminAdDto {
  return {
    ...toGameAdDto(a),
    active: a.active,
    live: a.active && a.startsAt <= at && (!a.endsAt || a.endsAt > at),
    startsAt: a.startsAt.toISOString(),
    endsAt: a.endsAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    views: counts?.views ?? 0,
    watched: counts?.watched ?? 0,
    viewsWeek: counts?.viewsWeek ?? 0,
    watchedWeek: counts?.watchedWeek ?? 0,
  };
}

async function viewCounts(tx: Tx, at: Date, adId?: string): Promise<Map<string, Counts>> {
  const since = new Date(at.getTime() - WEEK);
  const rows = await tx.$queryRaw<(Counts & { adId: string })[]>`
    SELECT "adId",
           COUNT(*)::int AS views,
           COUNT("completedAt")::int AS watched,
           (COUNT(*) FILTER (WHERE "startedAt" >= ${since}))::int AS "viewsWeek",
           (COUNT("completedAt") FILTER (WHERE "startedAt" >= ${since}))::int AS "watchedWeek"
    FROM "AdView"
    ${adId ? Prisma.sql`WHERE "adId" = ${adId}::uuid` : Prisma.empty}
    GROUP BY "adId"`;
  return new Map(rows.map((r) => [r.adId, r]));
}

/** Every ad that is not deleted, newest first, with how often it was shown and watched to the end. */
export async function listAds(tx: Tx = db(), at = new Date()): Promise<AdminAdDto[]> {
  const ads = await tx.ad.findMany({ where: { deletedAt: null }, select: AD_FIELDS, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  const counts = await viewCounts(tx, at);
  return ads.map((a) => toAdminAd(a, counts.get(a.id), at));
}

async function oneAd(tx: Tx, id: string, at: Date): Promise<AdminAdDto> {
  const ad = await tx.ad.findFirst({ where: { id, deletedAt: null }, select: AD_FIELDS });
  if (!ad) throw fail.notFound('Ad');
  return toAdminAd(ad, (await viewCounts(tx, at, id)).get(id), at);
}

function adColumns(data: AdSave, at: Date) {
  return {
    titleBn: data.title.bn,
    titleEn: data.title.en,
    bodyBn: data.body.bn,
    bodyEn: data.body.en,
    bg: data.bg,
    fg: data.fg,
    durationSec: data.durationSec,
    active: data.active,
    endsAt: data.runDays ? addDays(at, data.runDays) : null,
    ...(data.image === undefined ? {} : data.image === null ? { image: null, imageType: null } : (() => {
      const { bytes, type } = decodeAdImage(data.image);
      return { image: bytes, imageType: type };
    })()),
  };
}

/** What the audit log keeps about an ad: its words and rules, not the picture. */
const auditOf = (a: AdminAdDto) => ({ title: a.title, body: a.body, durationSec: a.durationSec, active: a.active, endsAt: a.endsAt, hasPicture: !!a.imageUrl });

/** A new ad. When switched on it can be shown in the very next outlet a customer runs into. */
export async function createAd(input: { data: AdSave; ctx: RequestContext; at?: Date }): Promise<AdminAdDto> {
  const at = input.at ?? new Date();
  const columns = adColumns(input.data, at);
  return db().$transaction(async (tx) => {
    const ad = await tx.ad.create({ data: { ...columns, startsAt: at }, select: { id: true } });
    const dto = await oneAd(tx, ad.id, at);
    await writeAudit(tx, input.ctx, { action: 'ad.create', entityType: 'Ad', entityId: ad.id, after: auditOf(dto), at });
    return dto;
  });
}

/** Edits an ad. A run length counts from now; leaving the picture out keeps the current one. */
export async function updateAd(input: { id: string; data: AdSave; ctx: RequestContext; at?: Date }): Promise<AdminAdDto> {
  const at = input.at ?? new Date();
  const columns = adColumns(input.data, at);
  return db().$transaction(async (tx) => {
    const before = await oneAd(tx, input.id, at);
    await tx.ad.update({ where: { id: input.id }, data: columns });
    const after = await oneAd(tx, input.id, at);
    const action = before.active !== after.active && JSON.stringify({ ...auditOf(before), active: 0 }) === JSON.stringify({ ...auditOf(after), active: 0 }) ? (after.active ? 'ad.resume' : 'ad.pause') : 'ad.update';
    await writeAudit(tx, input.ctx, { action, entityType: 'Ad', entityId: input.id, before: auditOf(before), after: auditOf(after), at });
    return after;
  });
}

/** Deletes an ad: it stops at once. Its views stay, so the figures and the coin ledger keep their history. */
export async function deleteAd(input: { id: string; ctx: RequestContext; at?: Date }): Promise<void> {
  const at = input.at ?? new Date();
  await db().$transaction(async (tx) => {
    const before = await oneAd(tx, input.id, at);
    await tx.ad.update({ where: { id: input.id }, data: { deletedAt: at, active: false } });
    await writeAudit(tx, input.ctx, { action: 'ad.delete', entityType: 'Ad', entityId: input.id, before: auditOf(before), at });
  });
}

/** An ad's picture, for the image address. Paused ads keep theirs, so management can still preview them. */
export async function adImage(id: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string } | null> {
  const ad = await db().ad.findFirst({ where: { id, deletedAt: null }, select: { image: true, imageType: true } });
  if (!ad?.image || !ad.imageType) return null;
  const bytes = new Uint8Array(new ArrayBuffer(ad.image.length));
  bytes.set(ad.image);
  return { bytes, type: ad.imageType };
}

/** The game's settings and figures for the management screen. Read outside a transaction, so the queries run together. */
export async function adminGame(at = new Date()): Promise<AdminGameDto> {
  const since = new Date(at.getTime() - WEEK);
  const today = dhakaDayStart(at);
  const settings = await readGameSettings();
  const [players, runsToday, runsWeek, coins, adViewsWeek, adWatchedWeek, rewardsClaimed, rewardsWeek, ready] = await Promise.all([
    db().$queryRaw<{ n: number }[]>`SELECT COUNT(DISTINCT "customerId")::int AS n FROM "GameRun" WHERE "startedAt" >= ${since}`,
    db().gameRun.count({ where: { startedAt: { gte: today } } }),
    db().gameRun.count({ where: { startedAt: { gte: since } } }),
    db().coinEntry.aggregate({ where: { kind: { in: ['RUN', 'AD'] }, createdAt: { gte: since } }, _sum: { amount: true } }),
    db().adView.count({ where: { startedAt: { gte: since } } }),
    db().adView.count({ where: { startedAt: { gte: since }, completedAt: { not: null } } }),
    db().voucher.count({ where: { source: 'GAME' } }),
    db().voucher.count({ where: { source: 'GAME', issuedAt: { gte: since } } }),
    db().$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM (
        SELECT 1 FROM "CoinEntry" e JOIN "Customer" c ON c."id" = e."customerId" AND c."deletedAt" IS NULL
        GROUP BY e."customerId" HAVING SUM(e."amount") >= ${settings.coinTarget}
      ) t`,
  ]);
  return {
    settings,
    stats: {
      playersWeek: players[0]?.n ?? 0,
      runsToday,
      runsWeek,
      coinsWeek: coins._sum.amount ?? 0,
      adViewsWeek,
      adWatchedWeek,
      rewardsClaimed,
      rewardsWeek,
      readyToClaim: ready[0]?.n ?? 0,
    },
  };
}
