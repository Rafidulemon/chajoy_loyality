import { type CoinValue } from '@/lib/domain/game';

/** How each coin looks, on the road and in the app. The heavier it is, the bigger, and its number is on it: colour alone is not enough. */
export const COIN_LOOK: Record<CoinValue, { light: string; face: string; deep: string; ink: string; size: number }> = {
  1: { light: '#FFF3A0', face: '#F5D900', deep: '#C99700', ink: '#A86F00', size: 1 },
  5: { light: '#EAFBC0', face: '#97C334', deep: '#5E8A12', ink: '#2C4705', size: 1.2 },
  10: { light: '#FFDCE2', face: '#FF7F98', deep: '#C2294F', ink: '#7A0E2C', size: 1.4 },
};

const ONES_PER_SECOND = 2.1;
const EXTRA_PER_SECOND = 1.6;

/**
 * How many coins the next row may hold and what they are worth. Two allowances fill up as the run goes on: one for coins,
 * one for the extra worth of fives and tens. Together they stay under the server's MAX_COINS_PER_SECOND from the first coin
 * on, so nothing an honest run picks up is ever cut (tested in `tests/unit/game.test.ts`).
 */
export class CoinPlan {
  private coins = 4;
  private extra = 0;
  private last = 0;

  constructor(private readonly random: () => number = Math.random) {}

  /** The row being laid out is reached `at` seconds into the run. */
  reach(at: number) {
    this.coins = Math.min(8, this.coins + ONES_PER_SECOND * (at - this.last));
    this.extra = Math.min(14, this.extra + EXTRA_PER_SECOND * (at - this.last));
    this.last = at;
  }

  /** The worth of each of `count` coins, or null when it is too soon for that many. A heavy one goes in place `prize`. */
  take(count: number, prize: number): CoinValue[] | null {
    if (this.coins < count) return null;
    this.coins -= count;
    const values: CoinValue[] = Array.from({ length: count }, () => 1);
    if (this.extra >= 9 && this.random() < 0.4) values[prize] = 10;
    else if (this.extra >= 4 && this.random() < 0.45) values[prize] = 5;
    this.extra -= values[prize] - 1;
    return values;
  }
}
