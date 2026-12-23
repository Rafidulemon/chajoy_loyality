/**
 * How fast the penguin runs, in metres a second: it starts at 10 and gains a little every second up to 18. Speed and place
 * are plain functions of the time played, so the engine knows when the penguin will be anywhere (see `engine.ts`).
 */
export const START_SPEED = 10;
const TOP_SPEED = 18;
const GAIN = 0.1;
const TOP_AT = (TOP_SPEED - START_SPEED) / GAIN;
const TOP_ROAD = START_SPEED * TOP_AT + (GAIN / 2) * TOP_AT * TOP_AT;

export const speedAt = (seconds: number) => Math.min(TOP_SPEED, START_SPEED + GAIN * seconds);
/** Metres run after so many seconds. */
export const roadAt = (seconds: number) => (seconds < TOP_AT ? START_SPEED * seconds + (GAIN / 2) * seconds * seconds : TOP_ROAD + TOP_SPEED * (seconds - TOP_AT));
/** The moment a place on the road is reached. */
export const timeAt = (road: number) =>
  road < TOP_ROAD ? (Math.sqrt(START_SPEED ** 2 + 2 * GAIN * Math.max(0, road)) - START_SPEED) / GAIN : TOP_AT + (road - TOP_ROAD) / TOP_SPEED;
