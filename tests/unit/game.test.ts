import { describe, expect, it } from 'vitest';
import { WALK, WALK_DUTY, WALK_STANCE, bendLeg, footAt } from '@/components/game/gait';
import { CoinPlan } from '@/components/game/coins';
import { roadAt, speedAt, timeAt } from '@/components/game/pace';
import { DEFAULT_GAME, GAME_LIMITS, MAX_COINS_PER_SECOND, MAX_RUN_SECONDS, gameSettingsFrom, publicName, runCredit } from '@/lib/domain/game';
import { dhakaWeekEnd, dhakaWeekStart } from '@/lib/domain/time';

describe('the game week', () => {
  it('runs from Sunday midnight to Sunday midnight in Dhaka', () => {
    // Wednesday 23 December 2026. Midnight in Dhaka is 18:00 the day before in UTC.
    const start = '2026-12-19T18:00:00.000Z';
    const end = '2026-12-26T18:00:00.000Z';
    for (const at of ['2026-12-19T18:00:00.000Z', '2026-12-23T06:00:00.000Z', '2026-12-26T17:59:59.999Z']) {
      expect(dhakaWeekStart(new Date(at)).toISOString()).toBe(start);
      expect(dhakaWeekEnd(new Date(at)).toISOString()).toBe(end);
    }
    expect(dhakaWeekStart(new Date('2026-12-19T17:59:59.999Z')).toISOString()).toBe('2026-12-12T18:00:00.000Z');
    expect(dhakaWeekStart(new Date(end)).toISOString()).toBe(end);
  });
});

describe('coins from the road', () => {
  it('have no daily limit unless the owner sets one', () => {
    expect(DEFAULT_GAME.dailyCoinCap).toBe(0);
    expect(runCredit({ reported: 500, seconds: 600, earnedToday: 90_000, dailyCap: 0 })).toEqual({ credited: 500, capped: false });
    expect(runCredit({ reported: 500, seconds: 600, earnedToday: 900, dailyCap: 1000 })).toEqual({ credited: 100, capped: true });
  });

  it('are never more than the length of the run allows', () => {
    expect(runCredit({ reported: 99_999, seconds: 10, earnedToday: 0, dailyCap: 0 }).credited).toBe(10 * MAX_COINS_PER_SECOND);
    expect(runCredit({ reported: 5, seconds: 0, earnedToday: 0, dailyCap: 0 }).credited).toBe(0);
    expect(runCredit({ reported: -5, seconds: 10, earnedToday: 0, dailyCap: 0 }).credited).toBe(0);
  });
});

describe('fives and tens on the road', () => {
  /** Lays out ten minutes of rows the way the engine does, and returns the coins of each row with the time it is reached. */
  function road(random: () => number, everyRow: boolean) {
    const plan = new CoinPlan(random);
    const rows: { at: number; values: number[] }[] = [];
    // The first row is 34 metres in; after that they come a second and a half apart or more.
    for (let at = timeAt(34); at < 600; at += everyRow ? 1.4 : 1.5 + random() * 0.6) {
      plan.reach(at);
      const count = 3 + Math.floor(random() * 4);
      const values = plan.take(count, count - 1);
      if (values) rows.push({ at, values });
    }
    return rows;
  }
  /** A repeatable stream of random numbers. */
  function dice(seed: number) {
    let s = seed;
    return () => (s = (s * 16_807) % 2_147_483_647) / 2_147_483_647;
  }

  it('are never worth more than the server credits, from the first coin to the last', () => {
    const luckiest = [() => 0, () => 0.39, () => 0.41, ...Array.from({ length: 40 }, (_, i) => dice(i + 1))];
    for (const random of luckiest) {
      let worth = 0;
      for (const { at, values } of road(random, true)) {
        worth += values.reduce((a, b) => a + b, 0);
        // The server counts whole seconds; the first coin of a row is reached a little before the row.
        expect(worth).toBeLessThanOrEqual(Math.floor(at - 0.3) * MAX_COINS_PER_SECOND);
      }
    }
  });

  it('turn up now and then among many ones, the ten less often than the five', () => {
    const all = Array.from({ length: 40 }, (_, i) => road(dice(i + 1), false)).flatMap((rows) => rows.flatMap((r) => r.values));
    const share = (v: number) => all.filter((x) => x === v).length / all.length;
    expect(share(1)).toBeGreaterThan(0.8);
    expect(share(5)).toBeGreaterThan(share(10));
    expect(share(10)).toBeGreaterThan(0.01);
    expect(share(1) + share(5) + share(10)).toBeCloseTo(1, 9);
  });

  it('come at most one to a row, in the place asked for', () => {
    for (const { values } of road(dice(7), false)) expect(values.slice(0, -1).every((v) => v === 1)).toBe(true);
  });
});

describe('how far the penguin gets', () => {
  it('follows its speed: from 10 to 18 metres a second', () => {
    expect([speedAt(0), speedAt(40), speedAt(80), speedAt(500)]).toEqual([10, 14, 18, 18]);
    expect(roadAt(10)).toBeCloseTo(105, 9);
    expect(roadAt(100)).toBeCloseTo(1120 + 18 * 20, 9);
    // Never further than top speed allows, and always onwards.
    for (let t = 1; t <= MAX_RUN_SECONDS; t += 37) {
      expect(roadAt(t)).toBeGreaterThan(roadAt(t - 1));
      expect(roadAt(t)).toBeLessThanOrEqual(18 * t);
      expect(timeAt(roadAt(t))).toBeCloseTo(t, 6);
    }
  });
});

describe('the reward goal', () => {
  it('pays 50 coins for a poster and takes 25 for a missed outlet, unless the owner saved others', () => {
    expect(DEFAULT_GAME).toMatchObject({ adBonus: 50, missPenalty: 25 });
    expect(gameSettingsFrom({ adBonus: 20, missPenalty: 0 })).toMatchObject({ adBonus: 20, missPenalty: 0 });
  });

  it('is five million coins unless the owner saved another', () => {
    expect(DEFAULT_GAME.coinTarget).toBe(5_000_000);
    expect(DEFAULT_GAME.coinTarget).toBeLessThanOrEqual(GAME_LIMITS.coinTarget.max);
    expect(gameSettingsFrom({ coinTarget: 12_000 }).coinTarget).toBe(12_000);
  });
});

describe('names on the leaderboard', () => {
  it('shows a first name and an initial, never the full name', () => {
    expect(publicName('Tanvir Hasan')).toBe('Tanvir H.');
    expect(publicName('  Nusrat   Jahan  Mim ')).toBe('Nusrat M.');
    expect(publicName('Rafi')).toBe('Rafi');
    expect(publicName('Md. Karim Uddin')).toBe('Karim U.');
    expect(publicName('মোঃ করিম উদ্দিন')).toBe('করিম উ.');
    expect(publicName('Md Karim')).toBe('Karim');
    expect(publicName('Md')).toBe('Md');
    expect(publicName('নুসরাত জাহান')).toBe('নুসরাত জা.');
    expect(publicName('   ')).toBeNull();
    expect(publicName(null)).toBeNull();
  });
});

describe("the penguin's stride", () => {
  it('plants the foot while the body passes over it, then lifts it through', () => {
    for (let p = 0; p <= 0.24; p += 0.02) expect(footAt(p).up).toBeLessThan(0.012);
    expect(footAt(0).ahead).toBeGreaterThan(0.2);
    expect(footAt(0.36).ahead).toBeLessThan(-0.2);
    // On the road the foot only ever moves back under the body.
    for (let p = 0.02; p <= 0.34; p += 0.02) expect(footAt(p).ahead).toBeLessThan(footAt(p - 0.02).ahead);
    expect(footAt(0.6).up).toBeGreaterThan(0.2);
  });

  it('bends a leg to exactly where the foot has to be', () => {
    for (const [ahead, down] of [[0.2, 0.4], [-0.3, 0.3], [0, 0.45]]) {
      const { hip, knee } = bendLeg(0.26, 0.28, ahead, down);
      expect(knee).toBeLessThanOrEqual(0);
      expect(0.26 * Math.sin(hip) + 0.28 * Math.sin(hip + knee)).toBeCloseTo(ahead, 6);
      expect(0.26 * Math.cos(hip) + 0.28 * Math.cos(hip + knee)).toBeCloseTo(down, 6);
    }
  });

  it('is a walk for people crossing: one foot is always on the ground', () => {
    for (let p = 0; p < 1; p += 0.05) expect(Math.min(footAt(p, WALK).up, footAt(p + 0.5, WALK).up)).toBeLessThan(0.03);
    expect(footAt(0, WALK).ahead - footAt(WALK_DUTY, WALK).ahead).toBeCloseTo(WALK_STANCE, 6);
  });

  it('repeats without a jump, and has both feet in the air twice a stride', () => {
    expect(footAt(0.9999).ahead).toBeCloseTo(footAt(0).ahead, 2);
    expect(footAt(1.3)).toEqual(expect.objectContaining({ ahead: expect.closeTo(footAt(0.3).ahead, 6) }));
    for (const p of [0.44, 0.94]) {
      expect(footAt(p).up).toBeGreaterThan(0.03);
      expect(footAt(p + 0.5).up).toBeGreaterThan(0.03);
    }
  });
});
