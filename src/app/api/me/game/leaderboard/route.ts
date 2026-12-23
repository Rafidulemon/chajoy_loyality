import { leaderboard } from '@/server/domain/game';
import { customerRoute } from '@/server/http';
import type { LeaderboardDto } from '@/lib/contracts/game';

/** This week's top scorers in Penguin Run, and the customer's own place. */
export const GET = customerRoute({}, async ({ customer }): Promise<LeaderboardDto> => leaderboard(customer.customerId));
