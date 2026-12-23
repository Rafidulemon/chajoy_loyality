import 'server-only';
import type { Tx } from '../db';
import { recentActivity } from './activity';
import type { ActivityLogDto, ActivityLogItemDto, ChangeLogItemDto } from '@/lib/contracts/admin';
import type { StaffRoleDto, TextPair } from '@/lib/contracts/dto';

type Flat = Record<string, string | number | boolean | null>;
const pair = (bn: string, en: string): TextPair => ({ bn, en });
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown) => (typeof v === 'number' ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

/** Program fields whose change the log names. */
const PROGRAM_FIELDS = ['name', 'total', 'items', 'minPurchase', 'dailyLimit', 'expiryDays', 'welcome', 'color'];

/** A short, safe summary of an audit entry for the sentence in the app. Audit entries never hold secrets (see writeAudit). */
function detailsOf(action: string, beforeJson: unknown, afterJson: unknown): Flat | null {
  const before = obj(beforeJson);
  const after = obj(afterJson);
  switch (action) {
    case 'branch.hours':
      return { openMinute: num(after.openMinute), closeMinute: num(after.closeMinute) };
    case 'branch.update':
      return { fields: Object.keys(after).join(',') };
    case 'stamps.adjust':
      return { delta: num(after.delta), reason: str(after.reason), stamps: num(after.stamps) };
    case 'program.update': {
      const changed = PROGRAM_FIELDS.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
      return { fields: changed.join(','), completedCards: num(after.completedCards) };
    }
    case 'settings.update':
    case 'game.update':
      return { fields: Object.keys(after).join(',') };
    case 'sms.balance':
      return { balance: num(after.balance), was: num(before.balance) };
    case 'sms.create':
      return { audience: str(after.audience), recipients: num(after.recipients) };
    case 'customers.export':
      return { segment: str(after.segment) };
    case 'staff.create':
    case 'staff.update': {
      // Entries from before the roles were renamed say "owner" for what is now an admin.
      const role = str(after.role)?.toLowerCase() ?? null;
      return { role: role === 'owner' ? 'admin' : role };
    }
    default:
      return null;
  }
}

/** The audit entries the viewer may see, newest first, with names looked up for the people and things involved. */
async function changeItems(tx: Tx, input: { branchIds: string[] | null; selfId: string; staffId?: string; before?: Date; limit: number }): Promise<ChangeLogItemDto[]> {
  const { branchIds, selfId, staffId, before, limit } = input;
  const rows = await tx.auditLog.findMany({
    where: {
      ...(before ? { at: { lte: before } } : {}),
      ...(staffId ? { actorId: staffId } : {}),
      // A manager sees what happened at their outlets and what they did themselves; an admin (null) sees everything.
      ...(branchIds ? { OR: [{ branchId: { in: branchIds } }, { actorId: selfId }] } : {}),
    },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: limit,
  });

  const ids = (kind: string) => [...new Set(rows.filter((r) => r.entityType === kind && r.entityId).map((r) => r.entityId!))];
  const staffIds = [...new Set([...rows.filter((r) => r.actorType === 'STAFF' && r.actorId).map((r) => r.actorId!), ...ids('Staff')])];
  const customerIds = [...new Set([...rows.filter((r) => r.actorType === 'CUSTOMER' && r.actorId).map((r) => r.actorId!), ...ids('Customer')])];
  const branchIdsUsed = [...new Set([...rows.filter((r) => r.branchId).map((r) => r.branchId!), ...ids('Branch')])];
  // Looked up one after another: inside a transaction there is a single connection (see CLAUDE.md).
  const staff = staffIds.length ? await tx.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true, role: true } }) : [];
  const customers = customerIds.length ? await tx.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true, memberNo: true } }) : [];
  const branches = branchIdsUsed.length ? await tx.branch.findMany({ where: { id: { in: branchIdsUsed } }, select: { id: true, nameBn: true, nameEn: true } }) : [];
  const offerIds = ids('Offer');
  const offers = offerIds.length ? await tx.offer.findMany({ where: { id: { in: offerIds } }, select: { id: true, titleBn: true, titleEn: true } }) : [];
  const adIds = ids('Ad');
  const ads = adIds.length ? await tx.ad.findMany({ where: { id: { in: adIds } }, select: { id: true, titleBn: true, titleEn: true } }) : [];
  const campaignIds = ids('SmsCampaign');
  const campaigns = campaignIds.length ? await tx.smsCampaign.findMany({ where: { id: { in: campaignIds } }, select: { id: true, name: true } }) : [];

  const staffOf = new Map(staff.map((s) => [s.id, s]));
  const customerOf = new Map(customers.map((c) => [c.id, c]));
  const branchOf = new Map(branches.map((b) => [b.id, pair(b.nameBn, b.nameEn)]));
  const offerOf = new Map(offers.map((o) => [o.id, pair(o.titleBn, o.titleEn)]));
  const adOf = new Map(ads.map((a) => [a.id, pair(a.titleBn, a.titleEn)]));
  const campaignOf = new Map(campaigns.map((c) => [c.id, c.name]));
  const role = (r: string | undefined) => (r ? (r.toLowerCase() as StaffRoleDto) : null);

  return rows.map((r) => {
    const actorStaff = r.actorType === 'STAFF' && r.actorId ? staffOf.get(r.actorId) : undefined;
    const actorCustomer = r.actorType === 'CUSTOMER' && r.actorId ? customerOf.get(r.actorId) : undefined;
    const target: ChangeLogItemDto['target'] = { kind: r.entityType, id: r.entityId, name: null, title: null, memberNo: null };
    if (r.entityId) {
      if (r.entityType === 'Customer') {
        const c = customerOf.get(r.entityId);
        target.name = c?.name ?? null;
        target.memberNo = c?.memberNo ?? null;
      } else if (r.entityType === 'Staff') target.name = staffOf.get(r.entityId)?.name ?? null;
      else if (r.entityType === 'Branch') target.title = branchOf.get(r.entityId) ?? null;
      else if (r.entityType === 'Offer') {
        const fromLog = obj(obj(r.after).title).en ? obj(r.after).title : obj(r.before).title;
        const t = obj(fromLog);
        target.title = offerOf.get(r.entityId) ?? (typeof t.en === 'string' && typeof t.bn === 'string' ? pair(t.bn, t.en) : null);
      } else if (r.entityType === 'Ad') target.title = adOf.get(r.entityId) ?? null;
      else if (r.entityType === 'SmsCampaign') target.name = campaignOf.get(r.entityId) ?? null;
    }
    return {
      source: 'change' as const,
      id: `audit:${r.id}`,
      at: r.at.toISOString(),
      action: r.action,
      actor: {
        kind: r.actorType === 'STAFF' ? 'staff' : r.actorType === 'CUSTOMER' ? 'customer' : 'system',
        id: r.actorId,
        name: actorStaff?.name ?? actorCustomer?.name ?? null,
        role: role(actorStaff?.role),
      },
      branch: r.branchId ? (branchOf.get(r.branchId) ?? null) : null,
      target,
      details: detailsOf(r.action, r.before, r.after),
    };
  });
}

/**
 * The management activity log (MG-23): what happened at the counter (stamps, undos, rewards given, new customers) and what
 * was changed in management (the audit log), merged newest first. An admin sees everything, or one outlet with `branchIds`;
 * a manager sees their outlets and their own changes. Paged by time like the customer history: `before` is inclusive and the
 * boundary row can repeat, so the app drops ids it already has.
 */
export async function activityLog(
  tx: Tx,
  input: { kind: 'all' | 'counter' | 'changes'; branchIds: string[] | null; selfId: string; staffId?: string; before?: Date; limit: number },
): Promise<ActivityLogDto> {
  const { kind, branchIds, selfId, staffId, before, limit } = input;
  const counter =
    kind === 'changes' ? [] : (await recentActivity(tx, { branchIds, staffId, before, counterOnly: true, limit: limit + 1 })).map((i) => ({ ...i, source: 'counter' as const }));
  const changes = kind === 'counter' ? [] : await changeItems(tx, { branchIds, selfId, staffId, before, limit: limit + 1 });

  const merged: ActivityLogItemDto[] = [...counter, ...changes].sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? 1 : -1));
  const page = merged.slice(0, limit);
  const more = merged.length > limit;
  return { items: page, nextBefore: more && page.length ? page[page.length - 1].at : null };
}
