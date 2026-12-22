import { adminGame } from '@/server/domain/admin-ads';
import { saveGameSettings } from '@/server/domain/game';
import { staffContext } from '@/server/domain/audit';
import { staffRoute } from '@/server/http';
import { gameSettingsSave } from '@/lib/contracts/schemas';
import type { AdminGameDto } from '@/lib/contracts/game';

/** The game's settings and figures. Managers can see them; only the owner changes them. */
export const GET = staffRoute({ permission: 'ads.manage' }, async (): Promise<AdminGameDto> => adminGame());

/** Saves the reward, coin target and rules. They apply to the next run and the next claim. */
export const PUT = staffRoute({ permission: 'game.manage', body: gameSettingsSave }, async ({ staff, body, requestId }): Promise<AdminGameDto> => {
  await saveGameSettings({ data: body, ctx: staffContext(staff, requestId) });
  return adminGame();
});
