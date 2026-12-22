/**
 * Checks every card against the ledger and the vouchers (see src/server/domain/invariants.ts), and the game coin ledger
 * (verifyCoins in src/server/domain/game.ts).
 * Run: npm run db:verify. Exits with 1 and lists the customers when something does not add up.
 */
import { config as loadEnv } from 'dotenv';

loadEnv({ path: ['.env.local', '.env'], quiet: true });

import { closeDb, db } from '@/server/db';
import { verifyCoins } from '@/server/domain/game';
import { verifyLedger } from '@/server/domain/invariants';

async function main() {
  const [cards, entries, vouchers, coins] = await Promise.all([db().card.count(), db().stampEntry.count(), db().voucher.count(), db().coinEntry.count()]);
  const violations = [...(await verifyLedger(db())), ...(await verifyCoins(db()))];
  console.log(`checked ${cards} cards, ${entries} ledger entries, ${vouchers} vouchers, ${coins} coin entries`);
  if (violations.length === 0) {
    console.log('ledger OK: every counter matches the ledger, and every coin balance adds up');
    return;
  }
  for (const v of violations) console.error(`customer ${v.customerId}: ${v.problem}`);
  process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
