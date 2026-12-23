/**
 * ChaJoy's penguin as a jointed 3D figure, and the way it moves.
 *
 * The run is a real running gait, not a picture tilting from side to side. Each foot follows a path taken from how people
 * run: it lands ahead of the body, stays planted while the body passes over it, pushes off the toes, kicks up behind and
 * swings through. The hip and knee angles are solved from where the foot has to be, so feet meet the road instead of
 * sliding over it. Both feet are off the ground twice in every stride; the body is lowest over a planted foot and highest
 * in the air, leans into the speed, rolls over the standing leg and twists against the hips, while the flippers pump
 * opposite the legs, the head stays level and the scarf streams behind.
 */
import { Group, LatheGeometry, Mesh, Vector2, type BufferGeometry } from 'three';
import { bendLeg, footAt } from './gait';
import { Kit, type Atlas, type Paints } from './kit';

const BLACK = '#1E222B';
const BLACK_SOFT = '#2A303C';
const WHITE = '#FBFAF6';
const ORANGE = '#FFB01F';
const ORANGE_DARK = '#E48A0C';
const LIME = '#A6D92B';
const LIME_DARK = '#7FB01A';

const HIP = 0.52;
const HIP_X = 0.16;
const THIGH = 0.26;
const SHIN = 0.28;
const ANKLE = 0.07;
const TAIL_PIECES = 6;

type Leg = { hip: Group; knee: Group; ankle: Group; side: -1 | 1 };

export type Pose = {
  /** Seconds since the last frame. */
  dt: number;
  /** Metres a second along the road. */
  speed: number;
  /** Height above the road, and upward speed, while jumping. */
  y: number;
  vy: number;
  /** -1 to 1: how hard it is moving sideways. */
  steer: number;
  still: boolean;
};

export class Penguin {
  /** Place this on the road. */
  readonly root = new Group();
  private readonly body = new Group();
  private readonly torso = new Group();
  private readonly head = new Group();
  private readonly eyes: Mesh;
  private readonly flippers: { pivot: Group; side: -1 | 1 }[] = [];
  private readonly legs: Leg[] = [];
  private readonly scarf: Group[] = [];
  private readonly geometries: BufferGeometry[] = [];

  private phase = 0;
  private clock = 1;
  private air = 0;
  private squash = 0;
  private bank = 0;
  private facing = Math.PI;
  /** Called each time a foot lands, with its side: the scene puts dust there. */
  onStep: (side: -1 | 1) => void = () => undefined;

  constructor(atlas: Atlas, private readonly paints: Paints) {
    this.root.add(this.body);
    this.body.add(this.torso);

    this.torso.add(this.mesh(this.buildTorso(atlas)));
    this.head.position.set(0, 0.68, 0);
    this.head.add(this.mesh(this.buildHead(atlas)));
    this.eyes = this.mesh(this.buildEyes(atlas));
    this.eyes.position.set(0, 0.23, -0.35);
    this.head.add(this.eyes);
    this.torso.add(this.head);

    for (const side of [-1, 1] as const) {
      const pivot = new Group();
      pivot.position.set(side * 0.26, 0.54, 0);
      pivot.add(this.mesh(this.buildFlipper(atlas, side)));
      this.torso.add(pivot);
      this.flippers.push({ pivot, side });
      this.legs.push(this.buildLeg(atlas, side));
    }

    // The scarf's loose end: short pieces hinged one after another, so a wave can run down it.
    let parent: Group = this.torso;
    for (let i = 0; i < TAIL_PIECES; i++) {
      const joint = new Group();
      joint.position.set(i ? 0 : 0.1, i ? 0 : 0.6, i ? 0.12 : 0.2);
      const k = new Kit(atlas);
      k.soft([0.17 - i * 0.004, 0.035, 0.135], 0.015, LIME, { p: [0, 0, 0.06] });
      k.box([0.175 - i * 0.004, 0.037, 0.02], LIME_DARK, { p: [0, 0, 0.115] });
      if (i === TAIL_PIECES - 1) for (let f = -2; f <= 2; f++) k.box([0.02, 0.02, 0.07], LIME_DARK, { p: [f * 0.034, 0, 0.16] });
      joint.add(this.mesh(k.build()));
      parent.add(joint);
      this.scarf.push(joint);
      parent = joint;
    }
    this.root.rotation.y = this.facing;
  }

  private mesh(geometry: BufferGeometry): Mesh {
    this.geometries.push(geometry);
    const m = new Mesh(geometry, this.paints.penguin);
    m.castShadow = true;
    return m;
  }

  // --- Building -------------------------------------------------------------------------------

  private buildTorso(atlas: Atlas) {
    const k = new Kit(atlas);
    const side: [number, number][] = [[0, -0.12], [0.15, -0.11], [0.27, -0.05], [0.345, 0.07], [0.365, 0.2], [0.345, 0.34], [0.3, 0.47], [0.245, 0.58], [0.2, 0.68], [0, 0.7]];
    k.add(new LatheGeometry(side.map(([r, y]) => new Vector2(r, y)), 28), BLACK, { s: [1, 1, 0.94] });
    // The white front, set a little forward so only the belly shows.
    k.ball(0.32, WHITE, { p: [0, 0.2, -0.075], s: [0.92, 1.08, 0.93] }, 24);
    // A stub of a tail.
    k.tube(0.012, 0.09, 0.24, BLACK_SOFT, { p: [0, -0.01, 0.37], r: [1.05, 0, 0], s: [1.3, 1, 0.6] }, 10);
    // The scarf round the neck, with darker stitching.
    k.ring(0.225, 0.088, LIME, { p: [0, 0.63, 0], r: [Math.PI / 2, 0, 0], s: [1.06, 1.06, 0.9] }, Math.PI * 2, 30);
    k.ring(0.302, 0.013, LIME_DARK, { p: [0, 0.665, 0], r: [Math.PI / 2, 0, 0], s: [1.06, 1.06, 1] }, Math.PI * 2, 30);
    k.ring(0.302, 0.013, LIME_DARK, { p: [0, 0.6, 0], r: [Math.PI / 2, 0, 0], s: [1.06, 1.06, 1] }, Math.PI * 2, 30);
    k.ball(0.095, LIME, { p: [0.1, 0.62, 0.24], s: [1, 0.95, 0.8] }, 14);
    return k.build();
  }

  private buildHead(atlas: Atlas) {
    const k = new Kit(atlas);
    k.ball(0.385, BLACK, { p: [0, 0.27, 0], s: [1.08, 0.96, 1] }, 30);
    // The heart-shaped white face: two cheeks and a chin.
    for (const x of [-0.13, 0.13]) k.ball(0.235, WHITE, { p: [x, 0.25, -0.185], s: [0.98, 1.12, 0.93] }, 22);
    k.ball(0.2, WHITE, { p: [0, 0.14, -0.21], s: [1.35, 0.85, 0.92] }, 18);
    for (const x of [-0.235, 0.235]) k.ball(0.06, '#FFA9B8', { p: [x, 0.13, -0.355], s: [1.15, 0.72, 0.35], r: [0, x > 0 ? -0.55 : 0.55, 0] }, 12);
    k.ball(0.068, ORANGE, { p: [0, 0.165, -0.425], s: [1.25, 0.62, 1.15] }, 14);
    k.ball(0.052, ORANGE_DARK, { p: [0, 0.135, -0.41], s: [1.1, 0.5, 1] }, 12);
    // The tuft.
    k.ball(0.09, BLACK, { p: [0.02, 0.66, 0.02], s: [0.62, 1.35, 0.7], r: [0.35, 0, -0.35] }, 12);
    k.ball(0.075, BLACK, { p: [-0.07, 0.635, 0.03], s: [0.6, 1.25, 0.7], r: [0.35, 0, 0.35] }, 12);
    k.ball(0.06, BLACK, { p: [0.1, 0.625, 0.03], s: [0.6, 1.2, 0.7], r: [0.35, 0, -0.95] }, 12);
    return k.build();
  }

  private buildEyes(atlas: Atlas) {
    const k = new Kit(atlas);
    for (const x of [-0.135, 0.135]) {
      k.ball(0.052, '#14161A', { p: [x, 0.03, -0.035], s: [0.95, 1.25, 0.6] }, 14);
      k.ball(0.018, '#FFFFFF', { p: [x + 0.014, 0.062, -0.064] }, 8);
      k.ball(0.009, '#FFFFFF', { p: [x - 0.012, 0.012, -0.066] }, 6);
    }
    return k.build();
  }

  private buildFlipper(atlas: Atlas, side: -1 | 1) {
    const k = new Kit(atlas);
    k.ball(0.1, BLACK, { s: [0.85, 1, 1.05] }, 14);
    k.ball(0.25, BLACK, { p: [side * 0.035, -0.23, 0], s: [0.3, 1.12, 0.62] }, 20);
    k.ball(0.2, BLACK_SOFT, { p: [side * 0.01, -0.24, -0.01], s: [0.3, 1.05, 0.5] }, 16);
    return k.build();
  }

  private buildLeg(atlas: Atlas, side: -1 | 1): Leg {
    const [hip, knee, ankle] = [new Group(), new Group(), new Group()];
    const thigh = new Kit(atlas).bar([0, 0.05, 0], [0, -THIGH, 0], 0.098, BLACK, 12, true);
    const shin = new Kit(atlas).ball(0.068, ORANGE_DARK, {}, 12).bar([0, 0, 0], [0, -SHIN, 0], 0.052, ORANGE, 10, true);
    const foot = new Kit(atlas);
    foot.ball(0.1, ORANGE, { p: [0, -0.025, -0.055], s: [1.02, 0.45, 1.45] }, 16);
    for (const t of [-1, 0, 1]) foot.ball(0.046, ORANGE, { p: [t * 0.062, -0.03, -0.185 + Math.abs(t) * 0.022], s: [0.95, 0.72, 1.5], r: [0, t * -0.28, 0] }, 10);
    foot.ball(0.085, ORANGE_DARK, { p: [0, -0.045, -0.05], s: [1, 0.35, 1.4] }, 12);
    hip.position.set(side * HIP_X, HIP, 0);
    knee.position.y = -THIGH;
    ankle.position.y = -SHIN;
    hip.add(this.mesh(thigh.build()), knee);
    knee.add(this.mesh(shin.build()), ankle);
    ankle.add(this.mesh(foot.build()));
    ankle.scale.setScalar(1.14);
    this.body.add(hip);
    return { hip, knee, ankle, side };
  }

  // --- Moving ---------------------------------------------------------------------------------

  /** Bends a leg so its ankle is `ahead` of the hip and `up` above the road, with the toes pointing `pitch` down. */
  private reach(leg: Leg, ahead: number, up: number, pitch: number, hipHeight: number) {
    const angles = bendLeg(THIGH, SHIN, ahead, Math.max(0.05, hipHeight - ANKLE - up));
    leg.hip.rotation.x = angles.hip;
    leg.knee.rotation.x = angles.knee;
    leg.ankle.rotation.x = -pitch - leg.hip.rotation.x - leg.knee.rotation.x;
  }

  /** Waits facing the player, breathing and waving, until the run starts. */
  idle(dt: number) {
    this.clock += dt;
    const t = this.clock;
    const breath = Math.sin(t * 2.6);
    this.root.rotation.set(0, this.facing, 0);
    this.body.position.y = 0;
    this.torso.position.y = HIP + breath * 0.008;
    this.torso.rotation.set(0, 0, Math.sin(t * 1.3) * 0.045);
    this.torso.scale.set(1 + breath * 0.008, 1 - breath * 0.008, 1 + breath * 0.008);
    this.head.rotation.set(0, Math.sin(t * 0.9) * 0.18, Math.sin(t * 1.3) * 0.06);
    this.eyes.scale.y = t % 2.7 < 0.11 ? 0.12 : 1;
    for (const f of this.flippers) f.pivot.rotation.set(0, 0, f.side === 1 ? 2.35 + Math.sin(t * 9) * 0.35 : -0.28 - breath * 0.04);
    for (const leg of this.legs) this.reach(leg, 0.02, 0, 0, HIP);
    this.scarf.forEach((s, i) => s.rotation.set(i ? 0.03 : 1.3, 0, Math.sin(t * 2 - i * 0.5) * 0.05));
  }

  run({ dt, speed, y, vy, steer, still }: Pose) {
    this.clock += dt;
    const airborne = y > 0.001;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);

    // Strides a second go up with speed, but less than speed does: it also takes longer strides.
    const before = this.phase;
    if (!airborne) this.phase += dt * (1.95 + speed * 0.062);
    this.air += ((airborne ? 1 : 0) - this.air) * ease(18);
    this.bank += (steer - this.bank) * ease(16);
    this.squash *= Math.exp(-11 * dt);
    // It turns its back to the player as it sets off.
    this.facing += (0 - this.facing) * ease(9);

    const amount = still ? 0.45 : 1;
    const p = this.phase;
    const a = this.air;
    const twice = Math.cos(4 * Math.PI * (p - 0.18)); // 1 over a planted foot, -1 in the air between steps
    const stride = Math.sin(2 * Math.PI * (p + 0.35)); // 1 when the left foot is furthest ahead, -1 for the right
    const lift = -twice * 0.042 * amount * (1 - a);
    const lean = 0.2 + speed * 0.0085;

    this.root.position.y = y;
    this.root.rotation.set(0, this.facing - this.bank * 0.42, -this.bank * 0.2);

    // Legs: the running gait on the road, a tuck in the air.
    const hipHeight = HIP + lift;
    for (const leg of this.legs) {
      const foot = footAt(p + (leg.side === 1 ? 0.5 : 0));
      const tuck = leg.side === 1 ? 0.16 : -0.14;
      const rise = Math.max(-0.4, Math.min(1, vy * 0.16));
      this.reach(leg, foot.ahead * (1 - a) + tuck * a, foot.up * (1 - a) + (0.15 + 0.1 * rise) * a, foot.pitch * (1 - a) + 0.55 * a, hipHeight);
      leg.hip.position.y = hipHeight;
      leg.hip.position.z = stride * leg.side * 0.03 * amount; // the hips twist with the leg that reaches
    }

    // The body over them: bob, roll over the planted leg, twist, and a little give on each landing.
    const roll = Math.cos(2 * Math.PI * (p - 0.18)) * 0.085 * amount * (1 - a);
    const give = 1 - (twice > 0 ? twice * 0.035 : twice * 0.025) * amount * (1 - a) - this.squash * 0.24 + a * Math.max(0, vy) * 0.012;
    this.torso.position.y = hipHeight - 0.01;
    this.torso.position.x = -roll * 0.35;
    this.torso.rotation.set(-lean + a * 0.12, stride * 0.17 * amount * (1 - a), roll);
    this.torso.scale.set(1 / Math.sqrt(give), give, 1 / Math.sqrt(give));

    // The head stays level and looks where it is going.
    this.head.rotation.set(lean * 0.78 - a * 0.1 + twice * 0.03 * amount, -stride * 0.13 * amount * (1 - a) - this.bank * 0.4, -roll * 0.85 - this.bank * 0.12);
    this.eyes.scale.y = this.clock % 3.1 < 0.1 ? 0.12 : 1;

    // Flippers pump opposite the legs; in the air they spread and flap.
    const flap = Math.sin(this.clock * 26) * 0.3;
    for (const f of this.flippers) {
      const swing = stride * f.side * (0.85 + speed * 0.012) * amount;
      f.pivot.rotation.x = (swing + 0.12) * (1 - a) - 0.2 * a;
      f.pivot.rotation.z = f.side * ((0.42 + Math.abs(swing) * 0.16) * (1 - a) + (1.35 + flap) * a);
    }

    // The scarf streams back, waving faster and flatter the faster it runs, and lifts as the penguin falls.
    const flow = 5 + speed * 0.55;
    this.scarf.forEach((s, i) => {
      const wave = Math.sin(this.clock * flow - i * 0.95);
      s.rotation.x = (i ? 0 : 0.42 - speed * 0.012 + lean * 0.5) + wave * (0.12 + i * 0.045) * (still ? 0.4 : 1) + Math.max(-0.2, Math.min(0.2, vy * 0.03)) * a;
      s.rotation.y = Math.sin(this.clock * flow * 0.6 - i * 0.7) * 0.1 - this.bank * 0.22;
    });

    if (!airborne) {
      const crossed = (at: number) => Math.floor(p - at) > Math.floor(before - at);
      if (crossed(0.04)) this.onStep(-1);
      if (crossed(0.54)) this.onStep(1);
    }
  }

  /** The knees give when it comes down from a jump. */
  land() {
    this.squash = 1;
    this.phase = Math.round(this.phase * 2) / 2 + 0.06;
  }

  /** `t` seconds after hitting something: sat down on the road seeing stars, or down into the hole. */
  fall(t: number, hole: boolean, fromHeight: number) {
    const go = Math.min(1, t / 0.42);
    const out = 1 - (1 - go) ** 3;
    const wobble = Math.exp(-Math.max(0, t - 0.4) * 4) * Math.sin(t * 24) * 0.09;
    this.eyes.scale.y = 0.16;
    if (hole) {
      this.root.position.y = fromHeight * (1 - go) - 0.6 * out * out;
      this.root.rotation.set(0, this.facing * (1 - out) + Math.PI * out, wobble);
      this.torso.rotation.set(-0.12, 0, wobble);
      for (const f of this.flippers) f.pivot.rotation.set(0, 0, f.side * (1.5 + Math.sin(t * 20) * 0.35 * (1 - go * 0.6)));
    } else {
      // Bounced back, spun round to face the player, and down on its tail with its feet out.
      this.root.position.y = fromHeight * (1 - go) + Math.sin(go * Math.PI) * 0.6;
      this.root.position.z = out * 1.15;
      this.root.rotation.set(0, this.facing * (1 - out) + Math.PI * out, 0);
      this.body.position.y = -(HIP - 0.14) * out;
      this.body.rotation.set(0.1 * out, 0, wobble);
      this.torso.position.set(0, HIP - 0.01, 0);
      this.torso.rotation.set(0.12 * out, 0, wobble);
      this.torso.scale.set(1, 1, 1);
      for (const f of this.flippers) f.pivot.rotation.set(-0.25 * out, 0, f.side * (0.4 + out * 0.4 + Math.sin(go * Math.PI) * 1.1));
      for (const leg of this.legs) {
        leg.hip.position.set(leg.side * (HIP_X + 0.03 * out), HIP, 0);
        leg.hip.rotation.set(1.42 * out, leg.side * -0.3 * out, 0);
        leg.knee.rotation.x = -0.12;
        leg.ankle.rotation.x = 0.15 + Math.sin(t * 9 + leg.side) * 0.1 * Math.exp(-t);
      }
    }
    this.head.rotation.set(0.06 * out, Math.sin(t * 5) * 0.14, Math.sin(t * 6.5) * 0.13 * out + wobble);
    this.scarf.forEach((s, i) => (s.rotation.x = (i ? 0.12 : 0.9) + wobble));
  }

  /** The middle of the head, for the stars that circle it after a crash. */
  get headGroup(): Group {
    return this.head;
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
  }
}
