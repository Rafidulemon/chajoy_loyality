import { gameState } from '@/server/domain/game';
import { customerRoute } from '@/server/http';
import type { GameStateDto } from '@/lib/contracts/game';

/** The game's home screen: coin balance, the reward and today's limits. */
export const GET = customerRoute({}, async ({ customer }): Promise<GameStateDto> => gameState(customer.customerId));
