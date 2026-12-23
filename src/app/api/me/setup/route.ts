import { db } from '@/server/db';
import { completeSetup } from '@/server/domain/customers';
import { toMeDto } from '@/server/domain/dto';
import { customerRoute } from '@/server/http';
import { customerSetup } from '@/lib/contracts/schemas';
import type { MeDto } from '@/lib/contracts/dto';

/** The first-time setup, once: name, date of birth (it cannot be changed later), password and offer SMS choice. */
export const POST = customerRoute({ body: customerSetup }, async ({ customer, body }): Promise<MeDto> => toMeDto(await completeSetup(db(), customer.customerId, body)));
