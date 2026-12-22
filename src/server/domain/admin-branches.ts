import 'server-only';
import type { Branch } from '@/generated/prisma/client';
import { db, type Tx } from '../db';
import { fail } from '../errors';
import { toBranchDto } from './dto';
import { writeAudit, type RequestContext } from './audit';
import type { BranchDto } from '@/lib/contracts/dto';
import type { BranchCreate, BranchUpdate } from '@/lib/contracts/schemas';

/** Outlet chips take the brand palette in turn: lime, sunny yellow, pink, light lime. */
const CHIPS = ['#97C334', '#F5D900', '#FF8A9A', '#C5E47D'];

/** A stable key from the English name, such as "uttara-sector-13". A second outlet with the same name gets "-2". */
async function freeSlug(tx: Tx, nameEn: string): Promise<string> {
  const base =
    nameEn
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'outlet';
  const taken = new Set((await tx.branch.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((b) => b.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

const snapshot = (b: Branch) => ({
  nameBn: b.nameBn,
  nameEn: b.nameEn,
  addressBn: b.addressBn,
  addressEn: b.addressEn,
  latitude: b.latitude,
  longitude: b.longitude,
  openMinute: b.openMinute,
  closeMinute: b.closeMinute,
});

/** Adds an outlet (MG-18). It is open straight away: customers see it on the Outlets page and staff can be assigned to it. */
export async function createBranch(input: { data: BranchCreate; ctx: RequestContext }): Promise<BranchDto> {
  const { data, ctx } = input;
  return db().$transaction(async (tx) => {
    const slug = await freeSlug(tx, data.nameEn);
    const count = await tx.branch.count();
    const last = await tx.branch.aggregate({ _max: { sortOrder: true } });
    const created = await tx.branch.create({
      data: {
        slug,
        ...data,
        chipColor: CHIPS[count % CHIPS.length],
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
    });
    await writeAudit(tx, ctx, { action: 'branch.create', entityType: 'Branch', entityId: created.id, branchId: created.id, after: snapshot(created) });
    return toBranchDto(created);
  });
}

/**
 * Changes an outlet's name, address, map pin or opening hours (MG-18, BR-26). Only what is sent changes. A change of the two
 * times alone is logged as "branch.hours", anything else as "branch.update", with the fields before and after.
 */
export async function updateBranch(input: { id: string; data: BranchUpdate; ctx: RequestContext }): Promise<BranchDto> {
  const { id, data, ctx } = input;
  return db().$transaction(async (tx) => {
    const before = await tx.branch.findUnique({ where: { id } });
    if (!before) throw fail.notFound('Outlet');
    const after = await tx.branch.update({ where: { id }, data });
    const keys = Object.keys(data) as (keyof BranchUpdate)[];
    const pick = (b: Branch) => Object.fromEntries(keys.map((k) => [k, snapshot(b)[k]]));
    const hoursOnly = keys.every((k) => k === 'openMinute' || k === 'closeMinute');
    await writeAudit(tx, ctx, { action: hoursOnly ? 'branch.hours' : 'branch.update', entityType: 'Branch', entityId: id, branchId: id, before: pick(before), after: pick(after) });
    return toBranchDto(after);
  });
}
