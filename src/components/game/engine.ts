/**
 * Penguin Run's engine: an endless runner down a Dhaka street, seen from behind the penguin. This file is the game itself
 * (what is on the road, moving, jumping, what counts as a hit); `scene.ts` draws the street, `penguin.ts` animates the
 * runner and `models.ts` builds everything it meets. All of it is made in code, with no model files to download.
 *
 * Three lanes. Rickshaws, CNGs and buses drive along them, some our way and some towards us, and people walk across; all of
 * them, and cows, must be run around. Potholes and road-works boards stand still and can also be jumped. Every 11 to 14
 * seconds a ChaJoy outlet comes up on one side with a lime mat across the nearest lane: running onto the mat enters the
 * outlet (the engine pauses and asks the screen to show a poster ad), running past it counts as a miss.
 *
 * How it stays fair with everything moving: the road is laid out by when things reach the penguin, not by where they are
 * now. The penguin's speed is a fixed function of time, so for every row we know the moment it arrives (`timeAt`), and a
 * vehicle or a person is put wherever it must be now to be in its lane at that moment. At that moment a row never fills all
 * three lanes, just as if nothing moved. `clearOf` also follows each newcomer against everything already on the road, so
 * nothing in view ever drives through anything else.
 *
 * `CoinPlan` lays out the coins, ones with a five or a ten now and then, worth less than the server's cap on what a run can
 * earn, and outlets come at least 9 seconds apart, over its minimum of eight: an honest run is never cut by the server.
 *
 * The engine knows nothing about React or the network: the screen drives it with `start`, `pause`, `resume`, `move` and
 * `jump`, and hears back through `events` (which is also how the sounds are made: `sounds.ts`).
 */
import { Group, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, Quaternion, Vector3 } from 'three';
import { COIN_VALUES, type CoinValue } from '@/lib/domain/game';
import { COIN_LOOK, CoinPlan } from './coins';
import { OBSTACLES, OUTLET_DOOR, type ObstacleKind, type VehicleKind } from './models';
import { Cow, Vehicle, Walker, type Mover } from './movers';
import { START_SPEED, roadAt, speedAt, timeAt } from './pace';
import { Penguin } from './penguin';
import { COINS_SHOWN, FAR, KERB as KERB_HEIGHT, LANE, ROAD_HALF, Street, type OutletView, type Side } from './scene';
import type { CoinText } from './textures';

export type { ObstacleKind };

export type EngineEvents = {
  /** What this run has earned so far changed: coins picked up and poster bonuses, less missed outlets. Misses can take it below 0. */
  coins: (total: number) => void;
  /** For the sounds: a coin picked up, a change of lane, the start and end of a jump. */
  coin: (value: CoinValue) => void;
  moved: (how: 'lane' | 'jump' | 'land') => void;
  /** The moment the penguin runs into something. `crash` follows once it has sat down. */
  hit: (kind: ObstacleKind) => void;
  /** An outlet is coming up on this side: the screen can say "step on the mat". */
  outletAhead: (side: 'left' | 'right', name: string) => void;
  /** The penguin stepped onto the mat. The engine has paused itself; call `resume` when the ad is done. */
  enterOutlet: (name: string) => void;
  /** The penguin ran past an outlet. */
  missOutlet: (missed: number) => void;
  /** The run is over. */
  crash: (kind: ObstacleKind) => void;
};

export type EngineOptions = {
  /** The mascot picture, for the outlets' signs. */
  penguin: HTMLImageElement;
  /** False when there is no live ad: then no outlets appear. */
  outlets: boolean;
  outletNames: string[];
  /** Coins a missed outlet costs. */
  missPenalty: number;
  /** That cost in the customer's own digits ("−5"). It floats up from the mat; empty for no cost. */
  missText: string;
  coinText: CoinText;
  fonts: { display: string; body: string };
  reducedMotion: boolean;
  events: EngineEvents;
};

type Obstacle = {
  kind: ObstacleKind;
  /** The lane it is in when it reaches the penguin. */
  lane: number;
  /** Where its middle is along the road at that moment, and when that is. */
  road: number;
  at: number;
  /** Its own speed along the road: positive our way, negative towards us, 0 for what stands still. */
  v: number;
  /** For people: the side they step off from and their walking speed. */
  walk?: { from: Side; pace: number };
  turn: number;
  /** Where it is now, kept up to date every frame. */
  x: number;
  z: number;
  /** Built when it first comes into view. */
  mover?: Mover;
  mesh?: Mesh;
};
type Coin = { value: CoinValue; lane: number; y: number; road: number; z: number; taken: boolean };
type Outlet = { side: Side; road: number; z: number; name: string; view?: OutletView; entered: boolean; missed: boolean; announced: boolean };

/** Rows are laid this far ahead. It is further than can be seen, so a slow rickshaw is already driving when it comes into view. */
const LAY_AHEAD = 205;
const KERB_X = ROAD_HALF + 0.6;
const JUMP = 7.4;
const GRAVITY = 20.5;
const COIN_GAP = 2;
const LANES = [0, 1, 2];
/** How fast each vehicle drives, in metres a second. Never over 0.4 of the penguin's speed, so it always catches up. */
const DRIVE: Record<VehicleKind, [number, number]> = { rickshaw: [2.3, 3], cng: [3.3, 4], bus: [2.9, 3.7] };
/** How often each kind turns up. */
const MIX: [ObstacleKind, number][] = [['rickshaw', 0.21], ['cng', 0.17], ['bus', 0.12], ['person', 0.19], ['pothole', 0.12], ['barrier', 0.11], ['cow', 0.08]];
const CRASH_SECONDS = 1.35;

const laneX = (lane: number) => (lane - 1) * LANE;
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const isVehicle = (kind: ObstacleKind): kind is VehicleKind => kind in DRIVE;

/** Where an obstacle's middle is along the road at a moment. */
const placeAt = (o: Obstacle, t: number) => o.road + o.v * (t - o.at);
/** How far a person has walked: they wait at the kerb until it is time to be in their lane when the penguin comes. */
const walkedAt = (o: Obstacle, t: number) => {
  if (!o.walk) return 0;
  const start = o.at - Math.abs(laneX(o.lane) + o.walk.from * -KERB_X) / o.walk.pace;
  return Math.min(KERB_X * 2, Math.max(0, (t - start) * o.walk.pace));
};
const sideAt = (o: Obstacle, t: number) => (o.walk ? o.walk.from * (KERB_X - walkedAt(o, t)) : laneX(o.lane));

export class RunnerEngine {
  private readonly street: Street;
  private readonly penguin: Penguin;
  private readonly stars = new Group();
  private raf = 0;
  private last = 0;
  private mode: 'waiting' | 'running' | 'paused' | 'over' = 'waiting';

  // The run
  private time = 0;
  private travelled = 0;
  private coins = 0;
  private missed = 0;
  private adCoins = 0;
  private readonly plan = new CoinPlan();
  private nextRow = 34; // a little clear road to begin on
  private nextOutletAt = 11;
  private outletIndex = 0;

  // The penguin
  private lane = 1;
  private x = 0;
  private y = 0;
  private vy = 0;
  /** A jump asked for just before landing still counts. */
  private wantJump = 0;
  private hit: { kind: ObstacleKind; on: Obstacle; t: number; from: number } | null = null;

  private obstacles: Obstacle[] = [];
  private coinItems: Coin[] = [];
  private outlets: Outlet[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly opts: EngineOptions,
  ) {
    this.street = new Street(canvas, opts.fonts, opts.penguin, opts.reducedMotion, opts.coinText);
    this.penguin = new Penguin(this.street.atlas, this.street.paints);
    this.penguin.onStep = (side) => this.street.puff(new Vector3(this.x + side * 0.16, 0.05, 0.12), '#CFC4AE', 2, 0.9, 0.055);
    this.street.scene.add(this.penguin.root);
    const star = new OctahedronGeometry(0.09, 0);
    const gold = new MeshBasicMaterial({ color: '#F5D900' });
    for (let i = 0; i < 5; i++) {
      const m = new Mesh(star, gold);
      m.position.set(Math.cos((i / 5) * Math.PI * 2) * 0.52, 0, Math.sin((i / 5) * Math.PI * 2) * 0.52);
      this.stars.add(m);
    }
    this.stars.visible = false;
    this.street.scene.add(this.stars);
    // The first stretch is laid out before the run starts.
    this.layOut();
    this.street.scroll(0);
    this.place();
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private get speed() {
    return speedAt(this.time);
  }

  /** Call when the canvas changes size. */
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.street.resize(Math.max(240, Math.round(rect.width)), Math.max(320, Math.round(rect.height)));
    this.draw(0);
  }

  // --- Control -------------------------------------------------------------------------------

  start() {
    if (this.mode === 'running' || this.mode === 'over') return;
    this.mode = 'running';
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  pause() {
    if (this.mode === 'over') return;
    this.mode = 'paused';
    cancelAnimationFrame(this.raf);
  }

  resume() {
    this.start();
  }

  /** Ends the run where it is. The last picture stays on the screen. */
  stop() {
    this.mode = 'over';
    cancelAnimationFrame(this.raf);
  }

  /** Frees the graphics memory. Call once, when the screen closes. */
  destroy() {
    this.stop();
    for (const o of this.outlets) o.view?.dispose();
    this.penguin.dispose();
    this.street.dispose();
  }

  /** One lane left (-1) or right (1). The penguin stays on the road. */
  move(dir: -1 | 1) {
    if (this.mode !== 'running' || this.hit) return;
    const lane = Math.max(0, Math.min(2, this.lane + dir));
    if (lane !== this.lane) this.opts.events.moved('lane');
    this.lane = lane;
  }

  jump() {
    if (this.mode !== 'running' || this.hit) return;
    this.wantJump = 0.16;
  }

  /** `coins` is what the coins from the road are worth together. */
  get stats() {
    const distance = Math.round(this.travelled);
    return { coins: this.coins, missed: this.missed, distance, seconds: this.time };
  }

  /** Coins this run is worth so far, as the counter on the screen shows them. */
  private get earned() {
    return this.coins + this.adCoins - this.missed * this.opts.missPenalty;
  }

  get isRunning() {
    return this.mode === 'running';
  }

  // --- The loop ------------------------------------------------------------------------------

  private frame = (now: number) => {
    if (this.mode === 'paused' || this.mode === 'over') return;
    const real = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    this.step(Math.min(0.05, real));
    if (this.mode === 'running' && real < 0.25) this.street.pace(real);
    // `step` can pause or end the run.
    if (this.isLive()) this.raf = requestAnimationFrame(this.frame);
  };

  private isLive() {
    return this.mode === 'waiting' || this.mode === 'running';
  }

  /** Moves everything on by `dt` seconds and draws it. */
  private step(dt: number) {
    if (this.mode === 'waiting') this.penguin.idle(dt);
    else if (this.hit) this.tumble(this.hit, dt);
    else this.run(dt);
    this.draw(dt);
  }

  private run(dt: number) {
    this.time += dt;
    const speed = this.speed;
    this.travelled = roadAt(this.time);

    // Across: quick off the mark, soft into the new lane.
    const gap = laneX(this.lane) - this.x;
    this.x += gap * (1 - Math.exp(-13 * dt));

    // Up and down.
    this.wantJump = Math.max(0, this.wantJump - dt);
    if (this.y === 0 && this.wantJump > 0) {
      this.vy = JUMP;
      this.wantJump = 0;
      this.opts.events.moved('jump');
      this.street.puff(new Vector3(this.x, 0.05, 0.1), '#CFC4AE', 5, 1.5, 0.07);
    }
    if (this.vy !== 0 || this.y > 0) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.penguin.land();
        this.opts.events.moved('land');
        this.street.puff(new Vector3(this.x, 0.05, 0.1), '#CFC4AE', 7, 1.7, 0.075);
      }
    }
    this.penguin.run({ dt, speed, y: this.y, vy: this.vy, steer: Math.max(-1, Math.min(1, gap / (LANE * 0.7))), still: this.opts.reducedMotion });
    this.penguin.root.position.x = this.x;

    this.layOut();
    this.street.scroll(this.travelled);
    this.place();
    this.collide();
    this.tidy();
  }

  private tumble(hit: NonNullable<RunnerEngine['hit']>, dt: number) {
    hit.t += dt;
    this.penguin.fall(hit.t, hit.kind === 'pothole', hit.from);
    this.stars.visible = hit.t > 0.35;
    this.penguin.headGroup.getWorldPosition(this.stars.position);
    this.stars.position.y += 0.55;
    this.stars.rotation.y = hit.t * 5;
    if (hit.on.mover instanceof Walker) hit.on.mover.startle(hit.t);
    if (hit.t > CRASH_SECONDS) {
      this.stop();
      this.opts.events.crash(hit.kind);
    }
  }

  /** Works out where everything is now, and builds what has just come into view. */
  private place() {
    const t = this.time;
    for (const o of this.obstacles) {
      o.x = sideAt(o, t);
      o.z = this.travelled - placeAt(o, t);
      if (!o.mover && !o.mesh && o.z > -FAR) this.build(o);
    }
    for (const c of this.coinItems) c.z = this.travelled - c.road;
    for (const o of this.outlets) {
      o.z = this.travelled - o.road;
      if (!o.view && o.z > -FAR - 4) o.view = this.street.addOutlet(o.side, o.name);
    }
  }

  private tidy() {
    this.obstacles = this.obstacles.filter((o) => this.keep(o.z - OBSTACLES[o.kind].halfLength < 9, () => this.remove(o)));
    this.coinItems = this.coinItems.filter((c) => !c.taken && c.z < 7);
    this.outlets = this.outlets.filter((o) => this.keep(o.z < 14, () => o.view?.dispose()));
  }

  private keep(stays: boolean, remove: () => void) {
    if (!stays) remove();
    return stays;
  }

  private remove(o: Obstacle) {
    const object = o.mover?.object ?? o.mesh;
    if (object) this.street.scene.remove(object);
  }

  // --- What comes up the road ------------------------------------------------------------------

  /** Plans outlets and rows up to LAY_AHEAD metres in front, outlets first: rows keep out of their way. */
  private layOut() {
    const limit = this.travelled + LAY_AHEAD;
    while (this.opts.outlets && roadAt(this.nextOutletAt) < limit + 60) {
      const side: Side = Math.random() < 0.5 ? -1 : 1;
      const names = this.opts.outletNames.length ? this.opts.outletNames : ['ChaJoy'];
      const name = names[this.outletIndex++ % names.length];
      const road = this.street.reserveLot(side, roadAt(this.nextOutletAt));
      this.outlets.push({ side, road, z: -LAY_AHEAD, name, entered: false, missed: false, announced: false });
      this.nextOutletAt += between(11, 14);
    }
    while (this.nextRow < limit) {
      const length = this.layRow(this.nextRow);
      this.nextRow += length + speedAt(timeAt(this.nextRow)) * 1.12 + between(3, 7);
    }
  }

  /** The lane an outlet's mat is in, when anything between these two places would be in its way. */
  private matLane(from: number, to: number): number | null {
    const o = this.outlets.find((x) => x.road - x.side * OUTLET_DOOR > from - 14 && x.road - x.side * OUTLET_DOOR < to + 14);
    return o ? (o.side < 0 ? 0 : 2) : null;
  }

  /**
   * One row: what reaches the penguin at this point of the road, and its coins. Returns how much road it takes up, counting
   * that a slow bus going our way takes longer to run past than one standing still.
   */
  private layRow(road: number): number {
    const at = timeAt(road);
    const speed = speedAt(at);
    this.plan.reach(at);

    // One lane blocked most of the time, two more often as the run goes on; never all three, and the mat's lane stays clear.
    const mat = this.matLane(road, road + 12);
    const lanes = LANES.filter((l) => l !== mat);
    const two = Math.min(0.5, 0.12 + at * 0.008);
    const count = Math.min(lanes.length, 2, Math.random() < two ? 2 : Math.random() < 0.9 ? 1 : 0);
    const blocked: Obstacle[] = [];
    // Somebody else may be in the way of the first idea: then try another kind, lane or direction.
    for (let tries = 0; tries < 30 && blocked.length < count; tries++) {
      const lane = pick(lanes);
      if (blocked.some((o) => o.lane === lane)) continue;
      const o = this.candidate(lane, road, at, speed);
      if (!this.clearOf(o)) continue;
      blocked.push(o);
      this.obstacles.push(o);
    }
    const length = Math.max(0, ...blocked.map((o) => (OBSTACLES[o.kind].halfLength * 2 * speed) / (speed - o.v)));

    const jumpable = blocked.find((o) => OBSTACLES[o.kind].clear > 0);
    // A rainbow of coins over something that can be jumped, the best one at the top.
    const rainbow = jumpable && Math.random() < 0.6 ? this.plan.take(5, 2) : null;
    if (jumpable && rainbow) {
      const reach = speed * 0.62;
      for (let i = 0; i < 5; i++) this.coinItems.push({ value: rainbow[i], lane: jumpable.lane, y: 0.75 + Math.sin((Math.PI * (i + 0.5)) / 5) * 1.05, road: jumpable.road + (i / 4 - 0.5) * reach, z: -LAY_AHEAD, taken: false });
      return length;
    }
    const free = LANES.filter((l) => !blocked.some((o) => o.lane === l));
    const n = 3 + Math.floor(Math.random() * 4);
    const line = Math.random() < 0.8 ? this.plan.take(n, n - 1) : null;
    if (line) {
      const lane = pick(free);
      for (let i = 0; i < n; i++) this.coinItems.push({ value: line[i], lane, y: 0.62 + (COIN_LOOK[line[i]].size - 1) * 0.3, road: road - 3 + i * COIN_GAP, z: -LAY_AHEAD, taken: false });
    }
    return length;
  }

  /** Something to put in a lane, with a way of its own if it is a vehicle or a person. */
  private candidate(lane: number, road: number, at: number, speed: number): Obstacle {
    let roll = Math.random();
    const kind = MIX.find(([, share]) => (roll -= share) < 0)?.[0] ?? 'rickshaw';
    const o: Obstacle = { kind, lane, road: road + OBSTACLES[kind].halfLength, at, v: 0, turn: 0, x: laneX(lane), z: -LAY_AHEAD };
    if (isVehicle(kind)) {
      // Bangladesh drives on the left: most of what comes towards us is on the right.
      const towards = Math.random() < [0.12, 0.45, 0.8][lane];
      const v = between(...DRIVE[kind]) * (0.75 + (0.25 * speed) / START_SPEED);
      o.v = towards ? -v : v;
      o.turn = towards ? Math.PI : 0;
    } else if (kind === 'person') {
      const from: Side = Math.random() < 0.5 ? -1 : 1;
      o.walk = { from, pace: between(1.3, 1.75) };
      o.turn = from * (Math.PI / 2); // facing the other side
    } else if (kind === 'cow') o.turn = (Math.random() < 0.5 ? 1 : -1) * between(1.15, 1.5);
    else if (kind === 'barrier') o.turn = between(-0.07, 0.07);
    return o;
  }

  /** Follows a newcomer until the penguin has passed: true when it never touches anything else while either can be seen. */
  private clearOf(o: Obstacle): boolean {
    const size = OBSTACLES[o.kind];
    for (const other of this.obstacles) {
      if (!o.v && !o.walk && !other.v && !other.walk) continue;
      const theirs = OBSTACLES[other.kind];
      const until = Math.min(o.at, other.at) + 0.9;
      for (let t = this.time; t < until; t += 0.12) {
        const mine = placeAt(o, t);
        if (mine - roadAt(t) > FAR) continue;
        if (Math.abs(mine - placeAt(other, t)) < size.halfLength + theirs.halfLength + 1.3 && Math.abs(sideAt(o, t) - sideAt(other, t)) < size.halfWidth + theirs.halfWidth + 0.25) return false;
      }
    }
    return true;
  }

  private build(o: Obstacle) {
    const { models, paints, scene } = this.street;
    if (o.kind === 'pothole') o.mesh = this.street.put(pick(models.pothole), o.x, 0, o.z);
    else if (o.kind === 'barrier') o.mesh = this.street.put(models.barrier, o.x, 0, o.z, o.turn);
    else {
      const still = this.opts.reducedMotion;
      o.mover = o.kind === 'person' ? new Walker(models, paints, still) : o.kind === 'cow' ? new Cow(models, paints) : new Vehicle(models, o.kind, paints, still);
      o.mover.object.rotation.y = o.turn;
      scene.add(o.mover.object);
    }
  }

  // --- Touching things -------------------------------------------------------------------------

  private collide() {
    for (const c of this.coinItems) {
      if (c.taken || Math.abs(c.z) > 0.75 || Math.abs(laneX(c.lane) - this.x) > 1.05 || Math.abs(c.y - (this.y + 0.7)) > 0.95) continue;
      c.taken = true;
      this.coins += c.value;
      const { face, size } = COIN_LOOK[c.value];
      this.street.puff(new Vector3(laneX(c.lane), c.y, c.z), face, Math.round(6 * size * size), 2.6 * size, 0.06 * size, 7);
      if (c.value > 1) this.street.say(`+${this.opts.coinText[c.value]}`, face, laneX(c.lane), c.y + 1.3, c.z);
      this.opts.events.coin(c.value);
      this.opts.events.coins(this.earned);
    }
    for (const o of this.obstacles) {
      const { halfWidth, halfLength, clear } = OBSTACLES[o.kind];
      // Forgiving at the edges: a brush past is not a crash.
      if (Math.abs(o.z) > halfLength + 0.12 || Math.abs(o.x - this.x) > halfWidth + 0.14) continue;
      if (clear > 0 && this.y >= clear * 0.8) continue;
      this.hit = { kind: o.kind, on: o, t: 0, from: this.y };
      this.street.jolt();
      this.opts.events.hit(o.kind);
      this.street.puff(new Vector3(this.x, 0.9 + this.y, -0.4), '#FFFFFF', 14, 3.4, 0.09, 5);
      return;
    }
    for (const o of this.outlets) {
      if (o.entered || o.missed) continue;
      const lane = o.side < 0 ? 0 : 2;
      const mat = o.z + o.side * OUTLET_DOOR;
      if (!o.announced && mat > -this.speed * 3.4) {
        o.announced = true;
        this.opts.events.outletAhead(o.side < 0 ? 'left' : 'right', o.name);
      }
      if (Math.abs(mat) < 1 && Math.abs(laneX(lane) - this.x) < 1.1) {
        o.entered = true;
        this.mode = 'paused';
        cancelAnimationFrame(this.raf);
        this.opts.events.enterOutlet(o.name);
        return;
      }
      if (mat > 1.6) {
        o.missed = true;
        this.missed += 1;
        if (this.opts.missText) this.street.say(this.opts.missText, '#FF5C70', laneX(lane), 1.5, 0);
        this.opts.events.coins(this.earned);
        this.opts.events.missOutlet(this.missed);
      }
    }
  }

  /** Coins earned by watching a poster: `text` floats up when the run carries on. */
  addBonus(coins: number, text: string) {
    this.adCoins += coins;
    this.opts.events.coins(this.earned);
    this.street.say(text, '#B7E84A', this.x, 2, 0);
  }

  // --- Drawing ---------------------------------------------------------------------------------

  private draw(dt: number) {
    const t = this.time;
    const still = this.opts.reducedMotion;
    for (const o of this.obstacles) {
      const object = o.mover?.object ?? o.mesh;
      if (!object) continue;
      // People step up onto the footpath at either side.
      object.position.set(o.x, o.walk && Math.abs(o.x) > ROAD_HALF ? KERB_HEIGHT : 0, o.z);
      o.mover?.update(o.walk ? walkedAt(o, t) : Math.abs(o.v) * (t + 50), still ? 0 : t);
    }
    const spin = still ? 0 : t * 3.4;
    const piles = this.street.coins;
    for (const value of COIN_VALUES) piles[value].count = 0;
    for (const c of this.coinItems) {
      const pile = piles[c.value];
      if (c.taken || pile.count >= COINS_SHOWN || c.z < -FAR) continue;
      TURN.setFromAxisAngle(UP, spin + c.z * 0.18);
      pile.setMatrixAt(pile.count++, PLACE.compose(AT.set(laneX(c.lane), c.y + (still ? 0 : Math.sin(t * 3 + c.z) * 0.05), c.z), TURN, ONE));
    }
    for (const value of COIN_VALUES) piles[value].instanceMatrix.needsUpdate = true;
    for (const o of this.outlets) if (o.view) this.street.moveOutlet(o.view, o.side, o.z, t, !o.entered && !o.missed);
    this.street.effects(dt);
    this.street.follow(this.x, this.y);
    this.street.render();
  }
}

const UP = new Vector3(0, 1, 0);
const AT = new Vector3();
const ONE = new Vector3(1, 1, 1);
const TURN = new Quaternion();
const PLACE = new Matrix4();
