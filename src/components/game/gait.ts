/** How feet move, for everyone in the game with legs: the penguin's run, people walking and the rickshaw puller's pedalling. */

/** One foot through one stride: when, how far ahead of the hip, how high, and how far the toes point down (radians). */
export type Gait = readonly (readonly [number, number, number, number])[];

/** The penguin's run. Both feet leave the ground twice a stride. */
export const RUN: Gait = [
  [0.0, 0.3, 0.0, -0.22], // lands on the heel, ahead of the body
  [0.09, 0.16, 0.0, 0.0], // flat: takes the weight
  [0.22, -0.09, 0.0, 0.05], // the body passes over it
  [0.36, -0.32, 0.025, 0.75], // pushes off the toes
  [0.52, -0.4, 0.31, 1.5], // heel kicks up behind
  [0.68, -0.06, 0.33, 0.8], // knee drives through
  [0.85, 0.34, 0.18, -0.1], // reaches forward
];

/** A person's walk: one foot is always on the ground. The foot moves `WALK_STANCE` metres back during `WALK_DUTY` of a stride. */
export const WALK: Gait = [
  [0.0, 0.31, 0.0, -0.3],
  [0.12, 0.19, 0.0, 0.0],
  [0.36, -0.06, 0.0, 0.02],
  [0.6, -0.31, 0.03, 0.55],
  [0.73, -0.22, 0.12, 0.75],
  [0.87, 0.14, 0.09, 0.05],
];
export const WALK_STANCE = 0.62;
export const WALK_DUTY = 0.6;

/** The foot's place at a moment of the stride: a smooth curve through the poses. */
export function footAt(phase: number, gait: Gait = RUN): { ahead: number; up: number; pitch: number } {
  const p = ((phase % 1) + 1) % 1;
  const n = gait.length;
  let i = n - 1;
  while (i > 0 && gait[i][0] > p) i--;
  const key = (k: number) => gait[((k % n) + n) % n];
  const time = (k: number) => key(k)[0] + Math.floor(k / n);
  const [t0, t1] = [time(i), time(i + 1)];
  const u = (p - t0) / (t1 - t0);
  const curve = (c: 1 | 2 | 3) => {
    const m0 = ((key(i + 1)[c] - key(i - 1)[c]) / (time(i + 1) - time(i - 1))) * (t1 - t0);
    const m1 = ((key(i + 2)[c] - key(i)[c]) / (time(i + 2) - time(i))) * (t1 - t0);
    const [u2, u3] = [u * u, u * u * u];
    return (2 * u3 - 3 * u2 + 1) * key(i)[c] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * key(i + 1)[c] + (u3 - u2) * m1;
  };
  return { ahead: curve(1), up: Math.max(0, curve(2)), pitch: curve(3) };
}

/**
 * The angles that put a foot `ahead` of the hip and `down` below it, for a leg hanging along -y and walking towards -z.
 * A positive turn swings the leg forward; the knee only ever folds back.
 */
export function bendLeg(thigh: number, shin: number, ahead: number, down: number): { hip: number; knee: number } {
  const d = Math.min(thigh + shin - 0.004, Math.max(Math.abs(thigh - shin) + 0.02, Math.hypot(ahead, down)));
  const atHip = Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d));
  const atKnee = Math.acos((thigh * thigh + shin * shin - d * d) / (2 * thigh * shin));
  return { hip: Math.atan2(ahead, down) + atHip, knee: -(Math.PI - atKnee) };
}
