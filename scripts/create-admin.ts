/**
 * Creates the first super admin, on any database including production (the demo seed makes no accounts there):
 *
 *   npm run db:create-admin -- --phone 01712345678 --name "Rafiq"
 *
 * The password is generated here and printed once. It is stored only as a salted hash, so it cannot be read back later. The
 * super admin signs in at /staff/login with it and a one-time code sent by SMS, and is asked to set their own password.
 *
 *   --promote          make an existing admin (that phone number) the super admin; they keep their password
 *   --reset-password   a super admin who has forgotten the password: a new one, the lockout cleared, signed out everywhere
 *
 * It never touches any other account: those are managed on the Staff screen.
 */
import { parseArgs } from 'node:util';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

import { closeDb } from '@/server/db';
import { ensureSuperAdmin } from '@/server/domain/admin-staff';
import { normalizePhone } from '@/lib/domain/phone';

async function main() {
  const { values } = parseArgs({
    options: { phone: { type: 'string' }, name: { type: 'string' }, promote: { type: 'boolean', default: false }, 'reset-password': { type: 'boolean', default: false } },
  });
  const phone = normalizePhone(values.phone ?? '');
  if (!phone) throw new Error('Give a valid Bangladeshi mobile number, for example: --phone 01712345678');

  const { outcome, name, password } = await ensureSuperAdmin({ phone, name: values.name, resetPassword: values['reset-password'], promote: values.promote });
  if (outcome === 'promoted') return console.log(`${name} (${phone}) is now the super admin. Their password stays the same, and they were signed out everywhere.`);
  console.log(outcome === 'created' ? `Super admin created: ${name} (${phone})` : `New password set for the super admin ${name} (${phone})`);
  console.log(`First password: ${password}`);
  console.log('Write it down now: it is not stored anywhere and cannot be shown again. Sign in at /staff/login and set your own.');
}

main()
  .catch((e) => {
    // The domain function's errors carry a code and, for bad input, the fields that are wrong: say both, in terms of this command.
    const { code, details } = e as { code?: string; details?: { issues?: { message: string }[] } };
    const issues = details?.issues?.map((i) => i.message).join('; ');
    const hint = code === 'PHONE_TAKEN' ? ' Add --reset-password to give them a new password.' : code === 'FORBIDDEN' ? ' Add --promote if they are an admin who should become the super admin.' : '';
    console.error(`${e instanceof Error ? e.message : String(e)}${issues ? `: ${issues}` : ''}.${hint}`.replace(/\.\.$/, '.'));
    process.exitCode = 1;
  })
  .finally(() => closeDb());
