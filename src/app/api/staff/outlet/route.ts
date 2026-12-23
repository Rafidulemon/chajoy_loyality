import { switchOutlet } from '@/server/auth/staff';
import { staffMe } from '@/server/auth/staff-view';
import { staffRoute } from '@/server/http';
import { outletSwitch } from '@/lib/contracts/schemas';
import type { StaffMeDto } from '@/lib/contracts/dto';

/** Work the counter at another outlet, for an admin, manager or branch owner standing in as cashier. Stamps are recorded there. */
export const PUT = staffRoute({ permission: 'counter.work', body: outletSwitch }, async ({ staff, body }): Promise<StaffMeDto> => staffMe(await switchOutlet(staff, body.branchId)));
