import 'server-only';
import { db, type Tx } from '../db';
import { writeAudit, type RequestContext } from './audit';
import { settingsFrom, type AppSettings } from '@/lib/domain/settings';

/** The Setting row that holds them (the SMS balance has its own row, "sms.balance"). */
const KEY = 'app';

/** The admin's settings, with defaults for anything never saved. One indexed read; fine inside a transaction. */
export async function readSettings(tx: Tx = db()): Promise<AppSettings> {
  const row = await tx.setting.findUnique({ where: { key: KEY } });
  return settingsFrom(row?.value);
}

/**
 * Saves the settings (admins only). The audit log gets the fields that changed, before and after, so the activity log can
 * say exactly what was changed. Rules apply at once, except the staff idle time, which new sign-ins pick up.
 */
export async function saveSettings(input: { data: AppSettings; ctx: RequestContext }): Promise<AppSettings> {
  return db().$transaction(async (tx) => {
    const before = await readSettings(tx);
    const after = settingsFrom(input.data);
    const changed = (Object.keys(after) as (keyof AppSettings)[]).filter((k) => before[k] !== after[k]);
    if (!changed.length) return before;
    await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: after }, update: { value: after } });
    await writeAudit(tx, input.ctx, {
      action: 'settings.update',
      entityType: 'Setting',
      entityId: KEY,
      before: Object.fromEntries(changed.map((k) => [k, before[k]])),
      after: Object.fromEntries(changed.map((k) => [k, after[k]])),
    });
    return after;
  });
}
