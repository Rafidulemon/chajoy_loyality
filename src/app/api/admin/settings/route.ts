import { staffContext } from '@/server/domain/audit';
import { readSettings, saveSettings } from '@/server/domain/settings';
import { staffRoute } from '@/server/http';
import { settingsSave } from '@/lib/contracts/schemas';
import type { AppSettings } from '@/lib/domain/settings';

/** The admin's settings. Managers can read them, since they shape the customer list they work with. */
export const GET = staffRoute({ permission: 'dashboard.view' }, async (): Promise<AppSettings> => readSettings());

/** Save the settings (admins only). */
export const PUT = staffRoute({ permission: 'settings.manage', body: settingsSave }, async ({ staff, body, requestId }): Promise<AppSettings> =>
  saveSettings({ data: body, ctx: staffContext(staff, requestId) }),
);
