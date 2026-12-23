/**
 * Everything the penguin meets on the road, and the street around it: a cycle rickshaw with its puller and painted hood, a
 * CNG, a Dhaka city bus, people crossing, a cow, a pothole, a road-works board, ChaJoy's outlet, houses, trees, poles and
 * tea stalls. What moves on its own (wheels, legs, arms, a cow's head) is a separate piece, put together in `movers.ts`.
 *
 * Sizes are in metres. A model stands on y = 0 around x = 0 and points towards -z, away from the player, so its back is
 * what the player sees first. Each piece is one geometry (see `Kit`), built once and shared by every copy on the road.
 */
import { Color, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, Quaternion, Shape, ShapeGeometry, Vector3, type BufferGeometry } from 'three';
import type { CoinValue } from '@/lib/domain/game';
import { COIN_LOOK } from './coins';
import { Kit, seeded, type Atlas, type V3 } from './kit';
import type { Art } from './textures';

const TYRE = '#1C1C1E';
const STEEL = '#B9C0C6';
const DARK = '#22252A';

export type VehicleKind = 'rickshaw' | 'cng' | 'bus';
/** Vehicles drive and people walk across; potholes, road works and cows stay where they are. */
export type ObstacleKind = VehicleKind | 'person' | 'pothole' | 'cow' | 'barrier';

/** What the engine needs to know about an obstacle: half its width and length, and how high a jump clears it (0: never). */
export const OBSTACLES: Record<ObstacleKind, { halfWidth: number; halfLength: number; clear: number }> = {
  rickshaw: { halfWidth: 0.66, halfLength: 1.35, clear: 0 },
  cng: { halfWidth: 0.7, halfLength: 1.3, clear: 0 },
  bus: { halfWidth: 1.06, halfLength: 3.6, clear: 0 },
  person: { halfWidth: 0.34, halfLength: 0.3, clear: 0 },
  cow: { halfWidth: 0.95, halfLength: 0.5, clear: 0 },
  pothole: { halfWidth: 0.85, halfLength: 0.6, clear: 0.12 },
  barrier: { halfWidth: 1, halfLength: 0.22, clear: 0.62 },
};

export type VehicleParts = {
  body: BufferGeometry;
  /** One wheel around its own middle, where the vehicle's wheels go, and how big they are. */
  wheel: BufferGeometry;
  wheelsAt: V3[];
  radius: number;
  /** The rickshaw puller's legs. */
  puller?: { thigh: BufferGeometry; shin: BufferGeometry };
};
/** A person facing -z: the body from the hips up, and the parts of a leg and an arm, each hanging from its joint. */
export type PersonParts = { body: BufferGeometry; thigh: BufferGeometry; shin: BufferGeometry; arm: BufferGeometry };

/** The puller's legs, as `movers.ts` needs them to pedal: hip, middle of the pedals, and lengths. */
export const PEDALS = { hip: [0.095, 1.08, -0.34] as V3, crank: [0, 0.44, -0.52] as V3, arm: 0.15, thigh: 0.44, shin: 0.42 };
export const PERSON = { hip: 0.9, hipX: 0.095, thigh: 0.43, shin: 0.42, ankle: 0.07, shoulder: [0.235, 1.38, 0] as V3 };

export type Models = {
  /** Each kind of vehicle comes in a few colours. */
  vehicles: Record<VehicleKind, VehicleParts[]>;
  people: PersonParts[];
  cow: { body: BufferGeometry; head: BufferGeometry; tail: BufferGeometry }[];
  pothole: BufferGeometry[];
  barrier: BufferGeometry;
  coin: Record<CoinValue, BufferGeometry>;
  outlet: BufferGeometry;
  mat: BufferGeometry;
  /** The bouncing arrow over the mat. */
  marker: BufferGeometry;
  houses: BufferGeometry[];
  trees: BufferGeometry[];
  pole: BufferGeometry;
  stall: BufferGeometry;
};

function spokedWheel(k: Kit, r: number) {
  const [x, y, z] = [0, 0, 0];
  const r90: V3 = [0, Math.PI / 2, 0];
  k.ring(r, 0.034, TYRE, { p: [x, y, z], r: r90 }, Math.PI * 2, 28);
  k.ring(r - 0.045, 0.014, STEEL, { p: [x, y, z], r: r90 }, Math.PI * 2, 28);
  k.tube(0.035, 0.035, 0.12, STEEL, { p: [x, y, z], r: [0, 0, Math.PI / 2] }, 8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.bar([x + (i % 2 ? 0.03 : -0.03), y, z], [x, y + Math.sin(a) * (r - 0.05), z + Math.cos(a) * (r - 0.05)], 0.006, '#D5DADE', 4);
  }
}

function solidWheel(k: Kit, r: number, width: number) {
  const across: V3 = [0, 0, Math.PI / 2];
  k.tube(r, r, width, TYRE, { r: across }, 20);
  k.tube(r * 0.6, r * 0.6, width + 0.02, '#A3AAB0', { r: across }, 16);
  k.tube(r * 0.2, r * 0.2, width + 0.05, '#3A3F45', { r: across }, 8);
  // Holes round the hub: without them nobody could see it turn.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    k.tube(r * 0.11, r * 0.11, width + 0.03, '#23272C', { p: [0, Math.sin(a) * r * 0.4, Math.cos(a) * r * 0.4], r: across }, 7);
  }
}

function rickshaw(atlas: Atlas, art: Art, i: number): VehicleParts {
  const k = new Kit(atlas);
  const paint = ['#C81E3C', '#1459A8', '#0E8A6A'][i % 3];
  const trim = '#FFD23F';
  const hood = art.hood[i % art.hood.length];
  // Mudguards over the two back wheels, and the axle.
  for (const x of [-0.56, 0.56]) k.ring(0.49, 0.022, trim, { p: [x, 0.44, 0.62], r: [0, Math.PI / 2, 0], s: [1, 1, 3.4] }, Math.PI, 18);
  k.bar([-0.6, 0.44, 0.62], [0.6, 0.44, 0.62], 0.03, DARK);
  // The seat box, its painted plate and the steel bumper under it.
  k.soft([0.98, 0.34, 0.66], 0.06, paint, { p: [0, 0.76, 0.6] });
  k.quad(0.96, 0.4, art.rickshawBack[i % art.rickshawBack.length], { p: [0, 0.72, 0.945] });
  k.bar([-0.5, 0.94, 0.95], [0.5, 0.94, 0.95], 0.02, STEEL);
  k.bar([-0.46, 0.34, 0.98], [0.46, 0.34, 0.98], 0.026, STEEL);
  for (const x of [-0.42, 0.42]) k.bar([x, 0.34, 0.98], [x, 0.62, 0.9], 0.02, STEEL);
  for (const x of [-0.4, 0.4]) k.ball(0.04, '#FF3B30', { p: [x, 0.5, 0.97] }, 8);
  k.soft([0.92, 0.13, 0.56], 0.06, '#8E1B2C', { p: [0, 0.99, 0.55] });
  k.soft([0.94, 0.5, 0.12], 0.05, '#A82338', { p: [0, 1.24, 0.86], r: [0.12, 0, 0] });
  // The folding hood: bamboo ribs under printed cloth, open at the front, with a tasselled edge.
  const R = 0.64;
  const cy = 1.14;
  const cz = 0.5;
  const from = -0.3;
  const sweep = 2.25;
  const seg = 14;
  for (let s = 0; s < seg; s++) {
    const a0 = from + (sweep * s) / seg;
    const a1 = from + (sweep * (s + 1)) / seg;
    const mid = (a0 + a1) / 2;
    const len = 2 * R * Math.sin(sweep / seg / 2) + 0.012;
    const strip = { u0: hood.u0, u1: hood.u1, v0: hood.v0 + ((hood.v1 - hood.v0) * s) / seg, v1: hood.v0 + ((hood.v1 - hood.v0) * (s + 1)) / seg };
    k.quad(1.1, len, strip, { p: [0, cy + Math.sin(mid) * R, cz + Math.cos(mid) * R], r: [-mid, 0, 0] });
  }
  for (const x of [-0.55, 0.55]) {
    k.disc(R, paint, { p: [x, cy, cz], r: [0, -Math.PI / 2, 0] }, 22, from, sweep);
    k.disc(R * 0.72, trim, { p: [x * 1.012, cy, cz], r: [0, -Math.PI / 2, 0] }, 22, from, sweep);
    k.disc(R * 0.64, paint, { p: [x * 1.02, cy, cz], r: [0, -Math.PI / 2, 0] }, 22, from, sweep);
  }
  for (let s = 0; s <= 4; s++) {
    const a = from + (sweep * s) / 4;
    const [y, z] = [cy + Math.sin(a) * (R + 0.012), cz + Math.cos(a) * (R + 0.012)];
    k.bar([-0.57, y, z], [0.57, y, z], 0.02, trim);
  }
  const front = from + sweep;
  for (let t = -5; t <= 5; t++) k.ball(0.026, t % 2 ? '#FF4F81' : trim, { p: [t * 0.105, cy + Math.sin(front) * R - 0.05, cz + Math.cos(front) * R - 0.01] }, 6);
  // Frame, fork, handlebar and saddle.
  k.bar([-0.2, 0.62, 0.3], [0, 0.98, -0.98], 0.024, DARK);
  k.bar([0.2, 0.62, 0.3], [0, 0.98, -0.98], 0.024, DARK);
  k.bar([0, 0.5, 0.3], [0, 0.42, -0.5], 0.024, DARK);
  k.bar([0, 0.42, -0.5], [0, 0.96, -0.32], 0.022, DARK);
  k.bar([0, 1.12, -0.92], [0, 0.44, -1.12], 0.024, STEEL);
  k.bar([-0.27, 1.14, -0.86], [0.27, 1.14, -0.86], 0.018, STEEL);
  k.ball(0.05, '#F2F2F2', { p: [0.1, 1.18, -0.92] }, 10);
  k.soft([0.2, 0.07, 0.28], 0.03, '#1A1A1A', { p: [0, 1.0, -0.3] });
  // The puller, in a checked lungi with a gamcha round the neck. The legs are separate: they pedal.
  const skin = '#7B4A2B';
  const shirt = ['#E9E3D2', '#6FA3C9', '#D98B4B'][i % 3];
  const lungi = ['#2F5E8C', '#7A3B52', '#3B6B4A'][i % 3];
  k.ball(0.17, lungi, { p: [0, 1.1, -0.32], s: [1.1, 0.8, 1.1] }, 12);
  k.ring(0.1, 0.016, STEEL, { p: [0.05, PEDALS.crank[1], PEDALS.crank[2]], r: [0, Math.PI / 2, 0] }, Math.PI * 2, 18);
  k.bar([0, 1.16, -0.34], [0, 1.5, -0.5], 0.165, shirt, 12, true);
  for (const s of [-1, 1]) {
    k.bar([s * 0.19, 1.52, -0.5], [s * 0.27, 1.3, -0.68], 0.05, shirt, 8, true);
    k.bar([s * 0.27, 1.3, -0.68], [s * 0.23, 1.17, -0.86], 0.036, skin, 8, true);
  }
  k.ring(0.11, 0.045, '#C8342F', { p: [0, 1.67, -0.52], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 14);
  k.box([0.09, 0.26, 0.03], '#C8342F', { p: [0.08, 1.52, -0.33], r: [0.35, 0, 0.1] });
  k.ball(0.125, skin, { p: [0, 1.83, -0.55], s: [0.92, 1.08, 1] }, 14);
  k.ball(0.132, '#17110D', { p: [0, 1.865, -0.535], s: [0.95, 0.95, 1] }, 14);
  const wheel = new Kit(atlas);
  spokedWheel(wheel, 0.41);
  return {
    body: k.build(),
    wheel: wheel.build(),
    wheelsAt: [[-0.56, 0.44, 0.62], [0.56, 0.44, 0.62], [0, 0.44, -1.12]],
    radius: 0.44,
    puller: {
      thigh: new Kit(atlas).bar([0, 0, 0], [0, -PEDALS.thigh, 0], 0.085, lungi, 9, true).build(),
      shin: new Kit(atlas).bar([0, 0, 0], [0, -PEDALS.shin + 0.03, 0], 0.045, skin, 8, true).box([0.095, 0.045, 0.23], '#4A2F1C', { p: [0, -PEDALS.shin - 0.01, -0.05], r: [0.25, 0, 0] }).build(),
    },
  };
}

function cng(atlas: Atlas, art: Art): VehicleParts {
  const k = new Kit(atlas);
  const green = '#1F8A42';
  const deep = '#15632F';
  // The lower body with its low door sill and rounded nose, then the dark inside, then the canopy.
  k.profile([[1.26, 0.3], [1.3, 0.62], [1.24, 1.0], [0.42, 1.0], [0.36, 0.56], [-0.42, 0.56], [-0.56, 0.98], [-1.0, 0.98], [-1.2, 0.8], [-1.27, 0.52], [-1.18, 0.32]], 1.32, green, 0.05);
  k.profile([[1.14, 0.5], [1.1, 1.56], [-0.4, 1.58], [-0.88, 0.95], [-0.8, 0.5]], 1.08, '#1B2024', 0.02);
  k.profile([[1.24, 1.0], [1.2, 1.5], [1.04, 1.66], [-0.42, 1.69], [-0.62, 1.6], [-0.52, 1.52], [0.94, 1.52], [1.06, 1.0]], 1.3, deep, 0.05);
  // Pillars, windscreen and the steel mesh every CNG has on its doors.
  for (const x of [-0.6, 0.6]) {
    k.bar([x, 0.98, -0.98], [x, 1.58, -0.52], 0.035, green);
    k.bar([x, 0.56, 0.38], [x, 1.55, 0.38], 0.03, green);
    for (let i = 0; i < 8; i++) k.bar([x * 1.02, 0.56, -0.36 + i * 0.1], [x * 1.02, 1.52, -0.36 + i * 0.1], 0.009, STEEL, 5);
    for (let i = 0; i < 4; i++) k.bar([x * 1.02, 0.74 + i * 0.22, -0.42], [x * 1.02, 0.74 + i * 0.22, 0.38], 0.009, STEEL, 5);
    k.box([0.05, 0.07, 1.5], '#F0C419', { p: [x * 1.1, 0.5, 0.2] });
  }
  k.quad(1.14, 0.75, art.cngFront, { p: [0, 1.28, -0.79], r: [0.65, Math.PI, 0] });
  // The back: engine louvres, plate, lamps, bumper and exhaust.
  k.quad(1.24, 0.74, art.cngBack, { p: [0, 0.68, 1.355] });
  k.quad(0.84, 0.3, undefined, { p: [0, 1.28, 1.285], r: [-0.08, 0, 0] }, '#2C3A44');
  for (const x of [-0.52, 0.52]) {
    k.soft([0.12, 0.2, 0.06], 0.02, '#E8262A', { p: [x, 0.84, 1.36] });
    k.soft([0.12, 0.08, 0.06], 0.02, '#FF9D1E', { p: [x, 0.7, 1.36] });
  }
  k.bar([-0.6, 0.3, 1.38], [0.6, 0.3, 1.38], 0.035, STEEL);
  k.bar([0.35, 0.24, 1.0], [0.35, 0.24, 1.42], 0.028, '#5A5F64');
  // The nose: lamps, a yellow stripe, the front mudguard, mirrors and wiper.
  for (const x of [-0.34, 0.34]) {
    k.ball(0.1, STEEL, { p: [x, 0.74, -1.2], s: [1, 1, 0.6] }, 14);
    k.ball(0.082, '#FFF6CF', { p: [x, 0.74, -1.235], s: [1, 1, 0.5] }, 14);
    k.bar([x * 1.9, 1.12, -0.86], [x * 2.25, 1.26, -0.94], 0.012, DARK);
    k.soft([0.14, 0.1, 0.03], 0.02, DARK, { p: [x * 2.3, 1.3, -0.95] });
  }
  k.ring(0.27, 0.05, green, { p: [0, 0.27, -1.02], r: [0, Math.PI / 2, 0], s: [1, 1, 2] }, Math.PI, 14);
  const wheel = new Kit(atlas);
  solidWheel(wheel, 0.25, 0.15);
  return { body: k.build(), wheel: wheel.build(), wheelsAt: [[0, 0.25, -1.02], [-0.6, 0.25, 0.92], [0.6, 0.25, 0.92]], radius: 0.25 };
}

function bus(atlas: Atlas, art: Art, i: number): VehicleParts {
  const k = new Kit(atlas);
  const skin = art.bus[i % art.bus.length];
  const body = ['#C7352C', '#1F66A8'][i % 2];
  const [W, H, L] = [2.1, 2.55, 7.1];
  const y = 0.42 + H / 2;
  k.soft([W, H, L], 0.16, body, { p: [0, y, 0] });
  k.quad(W - 0.1, H - 0.12, skin.back, { p: [0, y, L / 2 + 0.012] });
  k.quad(W - 0.1, H - 0.12, skin.front, { p: [0, y, -L / 2 - 0.012], r: [0, Math.PI, 0] });
  k.quad(L - 0.24, H - 0.24, skin.side, { p: [W / 2 + 0.012, y, 0], r: [0, Math.PI / 2, 0] });
  k.quad(L - 0.24, H - 0.24, skin.side, { p: [-W / 2 - 0.012, y, 0], r: [0, -Math.PI / 2, 0] });
  k.soft([W - 0.12, 0.12, L - 0.4], 0.05, '#E7E2D6', { p: [0, 0.42 + H, 0] });
  // Roof rack with a few bundles, a ladder up the back, bumpers, mirrors.
  for (const x of [-0.82, 0.82]) {
    k.bar([x, 3.22, -2.4], [x, 3.22, 2.9], 0.022, STEEL);
    for (let z = -2.4; z <= 2.95; z += 1.06) k.bar([x, 3.0, z], [x, 3.22, z], 0.018, STEEL);
  }
  k.bar([-0.82, 3.22, 2.9], [0.82, 3.22, 2.9], 0.022, STEEL);
  k.soft([0.8, 0.34, 0.7], 0.12, '#B98B4E', { p: [-0.25, 3.2, 2.2], r: [0, 0.3, 0] });
  k.soft([0.6, 0.28, 0.9], 0.12, '#4C7A8C', { p: [0.4, 3.17, 1.2], r: [0, -0.2, 0] });
  for (const x of [0.62, 0.88]) k.bar([x, 0.7, L / 2 + 0.09], [x, 3.12, L / 2 + 0.09], 0.02, STEEL);
  for (let s = 0; s < 7; s++) k.bar([0.62, 0.92 + s * 0.34, L / 2 + 0.09], [0.88, 0.92 + s * 0.34, L / 2 + 0.09], 0.015, STEEL);
  for (const z of [L / 2 + 0.08, -L / 2 - 0.08]) k.soft([W + 0.02, 0.2, 0.16], 0.05, '#3A3F45', { p: [0, 0.46, z] });
  for (const x of [-1, 1]) {
    k.bar([x * 1.02, 2.5, -L / 2], [x * 1.24, 2.42, -L / 2 - 0.22], 0.018, DARK);
    k.soft([0.16, 0.34, 0.06], 0.03, DARK, { p: [x * 1.24, 2.22, -L / 2 - 0.22] });
    for (const z of [-2.35, 2.2]) {
      k.tube(0.55, 0.55, 0.06, '#101113', { p: [x * (W / 2 - 0.015), 0.5, z], r: [0, 0, Math.PI / 2] }, 22);
    }
  }
  k.bar([-0.6, 0.36, 3.3], [-0.6, 0.36, L / 2 + 0.2], 0.05, '#5A5F64');
  const wheel = new Kit(atlas);
  solidWheel(wheel, 0.45, 0.3);
  const wheelsAt: V3[] = [-1, 1].flatMap((x) => [-2.35, 2.2].map((z): V3 => [x * (W / 2 - 0.12), 0.45, z]));
  return { body: k.build(), wheel: wheel.build(), wheelsAt, radius: 0.45 };
}

type Look = { skin: string; hair: string; top: string; legs: string; shoes: string; bareShins?: boolean };
const LOOKS: Look[] = [
  { skin: '#8A5533', hair: '#17110D', top: '#D9803F', legs: '#2F5E8C', shoes: '#4A2F1C', bareShins: true }, // a vendor in a lungi, a basket on his head
  { skin: '#A56A42', hair: '#140E0B', top: '#C2185B', legs: '#C2185B', shoes: '#7A4A2A' }, // a woman in a sari, with a shopping bag
  { skin: '#9A623C', hair: '#17110D', top: '#F4F6F8', legs: '#24365C', shoes: '#1B1B1E' }, // a student with a backpack
  { skin: '#80502F', hair: '#5E5954', top: '#4FA3A5', legs: '#D8D0BE', shoes: '#3B2A1E' }, // an older man on his phone
];

function person(atlas: Atlas, i: number): PersonParts {
  const look = LOOKS[i];
  const k = new Kit(atlas);
  const sari = i === 1;
  const { hip } = PERSON;
  // Hips, chest and shoulders in one smooth shape: the cross-sections run up the body.
  const stand: V3 = [Math.PI / 2, 0, 0];
  k.loft([[-1.47, 0, 0, 0], [-1.44, 0, 0.1, 0.065], [-1.39, 0, 0.2, 0.095], [-1.25, 0, 0.205, 0.12], [-1.08, 0, 0.17, 0.112], [-0.94, 0, 0.17, 0.118], [-0.84, 0, 0.165, 0.115], [-0.8, 0, 0, 0]], look.top, { r: stand }, 18, 3);
  k.tube(0.05, 0.058, 0.12, look.skin, { p: [0, 1.48, 0] }, 10);
  k.ball(0.115, look.skin, { p: [0, 1.62, -0.012], s: [0.9, 1.14, 1] }, 16);
  k.ball(0.124, look.hair, { p: [0, 1.655, 0.012], s: [0.94, 1, 1] }, 16);
  k.ball(0.02, look.skin, { p: [0, 1.605, -0.128], s: [0.8, 1.2, 1] }, 8);
  for (const x of [-1, 1]) {
    k.ball(0.013, '#16100D', { p: [x * 0.04, 1.635, -0.112] }, 6);
    k.ball(0.022, look.skin, { p: [x * 0.105, 1.62, 0.0], s: [0.5, 1.2, 0.8] }, 8);
  }
  k.box([0.05, 0.01, 0.01], '#8A3B34', { p: [0, 1.565, -0.116] });
  if (i === 0) {
    // The basket of mangoes and greens, on a coiled gamcha.
    k.ring(0.075, 0.03, '#C8342F', { p: [0, 1.775, 0], r: stand }, Math.PI * 2, 14);
    k.tube(0.32, 0.2, 0.18, '#B98B4E', { p: [0, 1.88, 0] }, 18);
    k.ring(0.32, 0.022, '#8C6532', { p: [0, 1.97, 0], r: stand }, Math.PI * 2, 20);
    const rnd = seeded(77);
    for (let n = 0; n < 17; n++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * 0.22;
      k.ball(0.066, ['#F5B21B', '#8CC23C', '#E9862B', '#D9452F'][n % 4], { p: [Math.cos(a) * r, 2.0 + (0.22 - r) * 0.35, Math.sin(a) * r] }, 9);
    }
    k.ring(0.085, 0.03, '#C8342F', { p: [0, 1.46, 0], r: stand }, Math.PI * 2, 14);
  } else if (sari) {
    // The skirt to the ankles with a gold border, the end over the left shoulder, hair in a bun.
    k.tube(0.165, 0.265, hip - 0.1, look.legs, { p: [0, 0.1 + (hip - 0.1) / 2, 0], s: [1, 1, 0.82] }, 22);
    k.tube(0.263, 0.27, 0.07, '#F2C14E', { p: [0, 0.135, 0], s: [1.01, 1, 0.83] }, 22);
    for (let n = -2; n <= 2; n++) k.bar([n * 0.03, 0.88, -0.135], [n * 0.055, 0.14, -0.215], 0.013, '#9C1249', 5);
    k.bar([0.15, 0.95, -0.1], [-0.14, 1.41, -0.075], 0.06, look.top, 9, true);
    k.box([0.24, 0.78, 0.03], look.top, { p: [-0.12, 1.06, 0.135], r: [0.06, 0, 0.05] });
    k.box([0.245, 0.06, 0.034], '#F2C14E', { p: [-0.14, 0.69, 0.158], r: [0.06, 0, 0.05] });
    k.ball(0.07, look.hair, { p: [0, 1.63, 0.125] }, 12);
    k.ball(0.022, '#D01F3C', { p: [0, 1.675, -0.112], s: [0.7, 0.7, 0.4] }, 8);
  } else if (i === 2) {
    k.soft([0.29, 0.4, 0.16], 0.06, '#D9382F', { p: [0, 1.2, 0.19] });
    k.soft([0.22, 0.17, 0.05], 0.025, '#A82820', { p: [0, 1.11, 0.285] });
    for (const x of [-0.115, 0.115]) k.bar([x, 1.42, 0.07], [x, 1.1, -0.115], 0.02, '#A82820', 6);
    k.box([0.05, 0.27, 0.012], '#24365C', { p: [0, 1.24, -0.122], r: [-0.05, 0, 0] });
  } else {
    k.tube(0.175, 0.2, 0.36, look.top, { p: [0, 0.76, 0], s: [1, 1, 0.72] }, 18); // a long shirt
    k.box([0.09, 0.018, 0.012], '#5E5954', { p: [0, 1.585, -0.118] });
  }

  const thigh = new Kit(atlas).bar([0, 0, 0], [0, -PERSON.thigh, 0], sari ? 0.05 : 0.082, look.legs, 10, true);
  const shin = new Kit(atlas);
  if (look.bareShins) shin.bar([0, 0, 0], [0, -0.2, 0], 0.078, look.legs, 10, true).bar([0, -0.2, 0], [0, -PERSON.shin, 0], 0.042, look.skin, 8, true);
  else shin.bar([0, 0, 0], [0, -PERSON.shin, 0], sari ? 0.042 : 0.062, sari ? look.skin : look.legs, 9, true);
  shin.soft([0.095, 0.07, 0.25], 0.03, look.shoes, { p: [0, -PERSON.shin - 0.035, -0.055] });
  const arm = new Kit(atlas);
  arm.bar([0, 0, 0], [0, -0.26, 0.01], 0.055, look.top, 9, true).bar([0, -0.28, 0.01], [0, -0.52, -0.07], 0.036, look.skin, 8, true).ball(0.045, look.skin, { p: [0, -0.57, -0.085], s: [0.7, 1.2, 0.9] }, 10);
  if (sari) arm.soft([0.06, 0.26, 0.24], 0.02, '#F2B51D', { p: [0, -0.76, -0.08] }).ring(0.07, 0.01, '#8A5A2B', { p: [0, -0.62, -0.08], r: [0, Math.PI / 2, 0] }, Math.PI, 10);
  return { body: k.build(), thigh: thigh.build(), shin: shin.build(), arm: arm.build() };
}

/** A zebu, the humped cattle of Bangladesh. It stands across the lane; the head and tail move on their own. */
function cow(atlas: Atlas, i: number): Models['cow'][number] {
  const coat = ['#EDE6DA', '#9A5B32', '#F1EDE6'][i % 3];
  const patch = ['#EDE6DA', '#7E4522', '#2B2422'][i % 3];
  const rnd = seeded(100 + i);
  const spots = Array.from({ length: 7 }, () => new Vector3((rnd() - 0.5) * 0.9, 0.8 + rnd() * 0.6, (rnd() - 0.5) * 1.6));
  const hide = (at: Vector3, base: Color) => {
    const near = Math.min(...spots.map((s, n) => s.distanceTo(at) / (0.24 + (n % 3) * 0.08)));
    const c = near < 1 ? new Color(patch) : base;
    // Darker underneath, as if in its own shade.
    return c.multiplyScalar(0.72 + Math.min(0.28, Math.max(0, (at.y - 0.55) * 0.5)));
  };
  const body = new Kit(atlas);
  body.loft(
    [[0.99, 1.14, 0.0, 0.0], [0.97, 1.13, 0.12, 0.14], [0.86, 1.1, 0.24, 0.28], [0.62, 1.07, 0.3, 0.345], [0.25, 1.0, 0.345, 0.37], [-0.12, 0.99, 0.335, 0.385], [-0.44, 1.06, 0.285, 0.4], [-0.66, 1.16, 0.2, 0.34], [-0.82, 1.25, 0.12, 0.22], [-0.88, 1.28, 0.0, 0.0]],
    coat,
    { paint: hide },
  );
  // The hump over the shoulders and the loose skin under the neck.
  body.loft([[-0.12, 1.36, 0.0, 0.0], [-0.24, 1.42, 0.09, 0.1], [-0.42, 1.49, 0.14, 0.17], [-0.58, 1.46, 0.11, 0.14], [-0.7, 1.38, 0.0, 0.0]], coat, { paint: hide }, 16);
  body.loft([[-0.4, 0.74, 0.0, 0.0], [-0.52, 0.78, 0.035, 0.14], [-0.72, 0.92, 0.035, 0.18], [-0.9, 1.12, 0.03, 0.12], [-0.96, 1.2, 0.0, 0.0]], coat, { paint: hide }, 12);
  for (const x of [-0.19, 0.19]) {
    for (const z of [-0.48, 0.64]) {
      const back = z > 0;
      const knee = z + (back ? 0.09 : -0.01);
      body.ball(back ? 0.19 : 0.15, coat, { p: [x * 0.85, 0.94, z], s: [0.68, 1.35, 1.05], paint: hide }, 14);
      body.add(taper([x, 0.86, z], [x * 1.05, 0.46, knee], back ? 0.125 : 0.1, 0.056), coat, { paint: hide });
      body.ball(0.06, coat, { p: [x * 1.05, 0.46, knee], paint: hide }, 10);
      body.add(taper([x * 1.05, 0.46, knee], [x * 1.05, 0.1, z], 0.05, 0.04), coat, { paint: hide });
      body.tube(0.048, 0.07, 0.11, '#2A211B', { p: [x * 1.05, 0.055, z - 0.012] }, 10);
    }
  }
  const head = new Kit(atlas); // around the base of the neck
  // Neck, skull and muzzle in one skin, dark at the nose.
  head.loft(
    [[0.12, -0.02, 0.0, 0.0], [0.06, 0.0, 0.16, 0.24], [-0.12, 0.12, 0.15, 0.21], [-0.28, 0.25, 0.135, 0.17], [-0.42, 0.33, 0.145, 0.15], [-0.56, 0.3, 0.13, 0.135], [-0.7, 0.23, 0.098, 0.105], [-0.84, 0.165, 0.095, 0.092], [-0.91, 0.135, 0.07, 0.07], [-0.935, 0.13, 0.0, 0.0]],
    coat,
    { paint: (at, base) => (at.z < -0.78 ? new Color('#4B3A33') : at.z > -0.05 ? base.multiplyScalar(0.9) : base) },
    18,
  );
  for (const x of [-1, 1]) {
    head.ball(0.028, '#130F0D', { p: [x * 0.128, 0.355, -0.53], s: [0.7, 1, 1.2] }, 10);
    head.ball(0.014, '#0F0A08', { p: [x * 0.045, 0.165, -0.92] }, 6);
    head.ball(0.085, coat, { p: [x * 0.24, 0.33, -0.38], s: [1.5, 0.32, 0.7], r: [0, x * 0.3, x * -0.3] }, 12);
    head.ball(0.06, '#D79A8B', { p: [x * 0.245, 0.318, -0.4], s: [1.4, 0.26, 0.55], r: [0, x * 0.3, x * -0.3] }, 10);
    head.add(taper([x * 0.085, 0.44, -0.4], [x * 0.2, 0.6, -0.38], 0.034, 0.026), '#D8CBB2');
    head.add(taper([x * 0.2, 0.6, -0.38], [x * 0.17, 0.79, -0.44], 0.026, 0.006), '#7F715A');
  }
  head.ring(0.185, 0.017, '#B3202C', { p: [0, 0.1, -0.1], r: [0.62, 0, 0], s: [0.86, 1.18, 1] });
  head.ball(0.042, '#D9A514', { p: [0, -0.13, -0.24] }, 10);
  const tail = new Kit(atlas); // around where it joins the back
  tail.bar([0, 0, 0], [0, -0.3, 0.1], 0.03, coat, 8, true);
  tail.bar([0, -0.3, 0.1], [0, -0.66, 0.08], 0.02, coat, 8, true);
  tail.ball(0.05, '#1E1815', { p: [0, -0.74, 0.08], s: [1, 2, 1] }, 8);
  return { body: body.build(), head: head.build(), tail: tail.build() };
}

/** A round bar that thins from one end to the other: legs and horns. */
function taper(a: V3, b: V3, from: number, to: number): BufferGeometry {
  const [start, end] = [new Vector3(...a), new Vector3(...b)];
  const g = new CylinderGeometry(to, from, start.distanceTo(end), 12, 1);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), end.clone().sub(start).normalize()));
  const middle = start.add(end).multiplyScalar(0.5);
  return g.translate(middle.x, middle.y, middle.z);
}

function crumbly(radius: number, seed: number, wobble: number, stretch = 1) {
  const rnd = seeded(seed);
  const s = new Shape();
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const a = ((i % n) / n) * Math.PI * 2;
    const r = i === n ? 0 : radius * (1 - wobble / 2 + rnd() * wobble);
    if (i === n) s.closePath();
    else if (i === 0) s.moveTo(Math.cos(a) * r * stretch, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r * stretch, Math.sin(a) * r);
  }
  return new ShapeGeometry(s);
}

/** Broken asphalt round a hole with muddy water in it, and the stick with a red rag that warns drivers. */
function pothole(atlas: Atlas, i: number): BufferGeometry {
  const k = new Kit(atlas);
  const flat: V3 = [-Math.PI / 2, 0, 0];
  const seed = 200 + i * 10;
  k.add(crumbly(0.84, seed, 0.22, 1.2), '#8E8F90', { r: flat, p: [0, 0.012, 0] });
  k.add(crumbly(0.74, seed + 1, 0.2, 1.2), '#4A4542', { r: flat, p: [0, 0.02, 0] });
  k.add(crumbly(0.62, seed + 2, 0.18, 1.2), '#241F1C', { r: flat, p: [0, 0.028, 0] });
  k.add(crumbly(0.48, seed + 3, 0.16, 1.25), '#7A6A52', { r: flat, p: [0.03, 0.036, 0.05] });
  k.add(crumbly(0.3, seed + 4, 0.2, 1.7), '#B9C6CB', { r: flat, p: [-0.08, 0.044, 0.0] });
  const rnd = seeded(seed + 5);
  for (let s = 0; s < 22; s++) {
    const a = rnd() * Math.PI * 2;
    const r = 0.74 + rnd() * 0.26;
    const size = 0.035 + rnd() * 0.06;
    k.add(new DodecahedronGeometry(size, 0), ['#77787A', '#5B5C5E', '#9A5A3C', '#A3A09A'][Math.floor(rnd() * 4)], { p: [Math.cos(a) * r * 1.15, size * 0.5, Math.sin(a) * r * 0.85], r: [rnd() * 3, rnd() * 3, 0] });
  }
  k.bar([0.12, 0.0, -0.1], [0.24, 1.0, -0.18], 0.022, '#9B7A45');
  k.quad(0.34, 0.24, undefined, { p: [0.4, 0.88, -0.175], r: [0, 0.25, -0.12] }, '#D9252B');
  return k.build();
}

function barrier(atlas: Atlas, art: Art): BufferGeometry {
  const k = new Kit(atlas);
  // The words on the top board, the stripes alone on the lower one.
  const stripes = { ...art.barrier, u1: art.barrier.u0 + (art.barrier.u1 - art.barrier.u0) * 0.24 };
  for (const [y, h, face] of [[0.56, 0.3, art.barrier], [0.2, 0.13, stripes]] as const) {
    k.box([2.0, h, 0.045], '#E9E4D6', { p: [0, y, 0] });
    k.quad(2.0, h, face, { p: [0, y, 0.025] });
    k.quad(2.0, h, face, { p: [0, y, -0.025], r: [0, Math.PI, 0] });
  }
  for (const x of [-0.84, 0.84]) {
    k.bar([x, 0, 0.26], [x, 0.74, 0], 0.026, '#E3B81B');
    k.bar([x, 0, -0.26], [x, 0.74, 0], 0.026, '#E3B81B');
    k.bar([x, 0.13, 0.22], [x, 0.13, -0.22], 0.018, '#E3B81B');
    k.tube(0.06, 0.07, 0.06, DARK, { p: [x, 0.75, 0] }, 10);
    k.ball(0.062, '#FF8A1E', { p: [x, 0.815, 0] }, 10);
  }
  k.soft([0.42, 0.13, 0.22], 0.06, '#C9B68A', { p: [-0.55, 0.06, 0.2], r: [0, 0.2, 0] });
  k.soft([0.42, 0.13, 0.22], 0.06, '#BBA778', { p: [0.55, 0.06, 0.2], r: [0, -0.3, 0] });
  return k.build();
}

function coin(atlas: Atlas, art: Art, value: CoinValue): BufferGeometry {
  const k = new Kit(atlas);
  const { face, deep, size } = COIN_LOOK[value];
  k.tube(0.3, 0.3, 0.06, value === 1 ? '#E3A90B' : deep, { r: [Math.PI / 2, 0, 0] }, 26);
  k.ring(0.29, 0.035, value === 1 ? '#FFC61A' : face, {}, Math.PI * 2, 26);
  k.disc(0.28, '#ffffff', { p: [0, 0, 0.034], tex: art.coin[value] }, 26);
  k.disc(0.28, '#ffffff', { p: [0, 0, -0.034], r: [0, Math.PI, 0], tex: art.coin[value] }, 26);
  return k.build().scale(size, size, size);
}

/** Where the outlet's door is along its front: the mat on the road lines up with it. */
export const OUTLET_DOOR = 1.9;
/** ChaJoy's outlet, built for the right side of the road (its front looks towards -x). Its name board is added by the scene. */
function outlet(atlas: Atlas, art: Art): BufferGeometry {
  const k = new Kit(atlas);
  const facing: V3 = [0, -Math.PI / 2, 0];
  k.box([5, 4.6, 7], '#F7F5EA', { p: [2.5, 2.3, 0] });
  k.box([5.1, 0.35, 7.1], '#97C334', { p: [2.5, 4.72, 0] });
  k.box([0.08, 0.45, 7.02], '#7BA326', { p: [-0.03, 0.22, 0] });
  // The walls that face up and down the road: lime panels with a big menu board.
  for (const z of [-1, 1]) {
    k.box([5, 4.2, 0.06], '#97C334', { p: [2.5, 2.3, z * 3.52] });
    k.quad(1.7, 2.3, art.menu, { p: [1.25, 1.75, z * 3.57], r: [0, z < 0 ? Math.PI : 0, 0] });
  }
  // A lime carpet from the kerb to the door, and the arm that holds the hanging sign.
  k.box([1.1, 0.03, 1.7], '#97C334', { p: [-0.56, 0.02, OUTLET_DOOR] });
  k.bar([0, 4.55, 0], [-2.15, 4.55, 0], 0.05, '#171717');
  k.box([1.96, 1.36, 0.1], '#171717', { p: [-1.12, 3.8, 0] });
  // Glass front with the counter and tubs behind it, and an open door.
  k.box([0.06, 2.1, 3.7], '#26343C', { p: [-0.02, 1.35, -1.2] });
  k.box([0.05, 1.96, 3.56], '#A9D4DD', { p: [-0.05, 1.35, -1.2] });
  k.box([0.1, 0.72, 3.4], '#FFF6E0', { p: [-0.07, 0.7, -1.2] });
  ['#FF8A9A', '#C5E47D', '#FFF0C9', '#8A5A3B', '#F5D900', '#B79BE0'].forEach((c, i) => k.ball(0.19, c, { p: [-0.16, 1.12, -2.6 + i * 0.56], s: [0.6, 0.9, 1] }, 12));
  k.box([0.07, 2.4, 1.6], '#171717', { p: [-0.03, 1.2, OUTLET_DOOR] });
  k.box([0.05, 2.25, 1.44], '#FFE9A6', { p: [-0.06, 1.15, OUTLET_DOOR] });
  // A striped awning over the front.
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    const z = -3.4 + (i + 0.5) * (6.8 / stripes);
    const color = i % 2 ? '#FFFFFF' : '#F5D900';
    k.box([1.25, 0.05, 6.8 / stripes], color, { p: [-0.55, 2.72, z], r: [0, 0, 0.34] });
    k.box([0.04, 0.24, 6.8 / stripes], color, { p: [-1.13, 2.4, z] });
  }
  for (const z of [-3.3, 3.3]) k.bar([0, 2.4, z], [-1.12, 2.5, z], 0.025, STEEL);
  k.box([0.14, 1.15, 6.4], '#171717', { p: [-0.08, 3.75, 0] });
  // A giant cone on the roof.
  k.tube(0.62, 0.06, 1.7, '#D99A4E', { p: [0.8, 5.75, 1.6] }, 18);
  for (let i = 0; i < 3; i++) k.ring(0.24 + i * 0.16, 0.02, '#B87B35', { p: [0.8, 5.3 + i * 0.42, 1.6], r: [Math.PI / 2, 0, 0] });
  k.ball(0.72, '#FFF7E8', { p: [0.8, 6.85, 1.6], s: [1, 0.8, 1] }, 20);
  k.ball(0.54, '#FF8A9A', { p: [0.8, 7.45, 1.6], s: [1, 0.85, 1] }, 18);
  k.ball(0.34, '#C5E47D', { p: [0.8, 7.95, 1.6] }, 16);
  k.ball(0.13, '#D01F3C', { p: [0.8, 8.32, 1.6] }, 10);
  for (const z of [-2.9, 2.95]) {
    k.tube(0.24, 0.18, 0.42, '#C7663B', { p: [-0.5, 0.21, z] }, 12);
    k.add(new IcosahedronGeometry(0.4, 1), '#4E9B3A', { p: [-0.5, 0.75, z] });
  }
  k.quad(2.3, 0.14, undefined, { p: [-0.16, 2.35, OUTLET_DOOR], r: facing }, '#97C334');
  return k.build();
}

function house(atlas: Atlas, art: Art, i: number): BufferGeometry {
  const rnd = seeded(300 + i * 7);
  const k = new Kit(atlas);
  const wall = ['#E8B796', '#9CC4BE', '#EBD9A0', '#D9A0A0', '#C9CDD2'][i % 5];
  const front = art.facade[i % art.facade.length];
  const length = 8.4 + rnd() * 2.4;
  const shops = 3.1;
  const height = 6.5 + rnd() * 6;
  const facing: V3 = [0, -Math.PI / 2, 0];
  k.box([6, shops + height, length], wall, { p: [3, (shops + height) / 2, 0] });
  k.quad(length, height, front, { p: [-0.02, shops + height / 2, 0], r: facing });
  for (const z of [-1, 1]) k.quad(6, height, front, { p: [3, shops + height / 2, z * (length / 2 + 0.02)], r: [0, z < 0 ? Math.PI : 0, 0] });
  // Shops along the ground floor: shutters or open fronts, tilted signs and faded awnings.
  const bays = 2;
  for (let b = 0; b < bays; b++) {
    const z = -length / 2 + (length / bays) * (b + 0.5);
    const w = length / bays - 0.7;
    if (rnd() < 0.4) k.quad(w, 2.2, art.shutter, { p: [-0.03, 1.15, z], r: facing });
    else {
      k.box([0.04, 2.2, w], '#2A221B', { p: [-0.02, 1.15, z] });
      for (let row = 0; row < 3; row++) for (let n = 0; n < 6; n++) k.box([0.1, 0.24, w / 7.5], ['#D9503F', '#F2B51D', '#3F8FBF', '#5EA85A', '#EDE7D9', '#B05AA0'][Math.floor(rnd() * 6)], { p: [-0.05, 0.55 + row * 0.62, z - w / 2 + (n + 0.75) * (w / 6.5)] });
      k.box([0.5, 0.55, w * 0.9], '#8B6B44', { p: [-0.26, 0.28, z] });
    }
    const sign = art.signs[Math.floor(rnd() * art.signs.length)];
    k.box([0.1, 0.86, w + 0.35], '#2B2B2B', { p: [-0.2, 2.72, z], r: [0, 0, 0.12] });
    k.quad(w + 0.3, 0.8, sign, { p: [-0.262, 2.73, z], r: [0, -Math.PI / 2, 0] });
    if (rnd() < 0.6) k.box([1.2, 0.04, w + 0.2], ['#2F6FA5', '#B8433B', '#3E8E5A', '#D9A13A'][Math.floor(rnd() * 4)], { p: [-0.72, 2.12, z], r: [0, 0, 0.28] });
  }
  // Balconies with washing on the line.
  const floors = Math.max(2, Math.round(height / 3));
  for (let f = 0; f < floors; f++) {
    if (rnd() < 0.35) continue;
    const y = shops + 0.12 + f * (height / floors);
    const z = (rnd() - 0.5) * length * 0.45;
    k.box([0.95, 0.12, 3], '#CFC8BA', { p: [-0.48, y, z] });
    for (let n = 0; n <= 8; n++) k.bar([-0.9, y, z - 1.45 + n * 0.3625], [-0.9, y + 0.85, z - 1.45 + n * 0.3625], 0.014, '#3B3F44', 4);
    k.bar([-0.9, y + 0.86, z - 1.48], [-0.9, y + 0.86, z + 1.48], 0.026, '#3B3F44');
    for (let n = 0; n < 4; n++) if (rnd() < 0.75) k.box([0.03, 0.5 + rnd() * 0.25, 0.4], ['#E2574C', '#F3E9D2', '#4B8FBF', '#F2C14E', '#7FB069'][Math.floor(rnd() * 5)], { p: [-0.96, y + 0.62, z - 1.05 + n * 0.68] });
  }
  // The roof: water tanks, and rods left up for the next floor.
  const top = shops + height;
  k.box([6.2, 0.3, length + 0.2], '#BDB5A5', { p: [3, top + 0.1, 0] });
  k.tube(0.62, 0.66, 1.25, '#17181A', { p: [1.4, top + 0.9, length * 0.22] }, 16);
  k.tube(0.2, 0.5, 0.2, '#17181A', { p: [1.4, top + 1.6, length * 0.22] }, 14);
  for (const z of [-0.42, 0.42]) for (const x of [0.25, 0.55]) for (const d of [-0.1, 0.1]) k.bar([x, top, z * length + d], [x + d * 0.4, top + 1.1, z * length + d * 1.3], 0.018, '#8A4B2C', 4);
  return k.build();
}

function tree(atlas: Atlas, i: number): BufferGeometry {
  const k = new Kit(atlas);
  const rnd = seeded(400 + i);
  const leaf = ['#4E9B3A', '#5DA63F', '#3E8A3F'][i % 3];
  const light = new Color('#A9D65A');
  k.box([1.1, 0.3, 1.1], '#A8553A', { p: [0, 0.15, 0] });
  k.box([0.92, 0.32, 0.92], '#5B4330', { p: [0, 0.16, 0] });
  k.bar([0, 0, 0], [0.1, 1.9, 0.05], 0.13, '#7A5A3E', 9, true);
  k.bar([0.1, 1.8, 0.05], [0.65, 2.7, 0.2], 0.075, '#7A5A3E', 7, true);
  k.bar([0.1, 1.8, 0.05], [-0.5, 2.8, -0.2], 0.075, '#7A5A3E', 7, true);
  for (let n = 0; n < 9; n++) {
    const r = 0.62 + rnd() * 0.42;
    const g = new IcosahedronGeometry(r, 2);
    // Rough up the surface so it reads as leaves, not as a ball.
    const pos = g.getAttribute('position');
    const v = new Vector3();
    for (let q = 0; q < pos.count; q++) {
      v.fromBufferAttribute(pos, q);
      const bump = 1 + 0.13 * Math.sin(v.x * 9 + n) * Math.sin(v.y * 11 + n * 2) * Math.sin(v.z * 10);
      pos.setXYZ(q, v.x * bump, v.y * bump * 0.85, v.z * bump);
    }
    g.computeVertexNormals();
    k.add(g, leaf, {
      p: [(rnd() - 0.5) * 1.9, 3 + rnd() * 1.5, (rnd() - 0.5) * 1.9],
      paint: (at, base) => base.lerp(light, Math.min(0.75, Math.max(0, (at.y - 2.7) * 0.26))).multiplyScalar(0.86 + 0.2 * Math.abs(Math.sin(at.x * 13 + at.z * 17))),
    });
  }
  return k.build();
}

/** The gap between poles, so the wires of one reach the next. */
export const POLE_GAP = 26;
/** Dhaka's electric pole: a transformer, coils of spare cable, and far too many wires. */
function pole(atlas: Atlas): BufferGeometry {
  const k = new Kit(atlas);
  k.tube(0.09, 0.15, 7.2, '#9A9C9B', { p: [0, 3.6, 0] }, 10);
  for (const y of [6.7, 6.1]) {
    k.box([1.5, 0.1, 0.1], '#6B5138', { p: [0, y, 0] });
    for (const x of [-0.65, -0.3, 0.3, 0.65]) k.tube(0.035, 0.05, 0.16, '#7B2E1E', { p: [x, y + 0.13, 0] }, 7);
  }
  k.tube(0.3, 0.3, 0.8, '#7F8B8E', { p: [0.42, 5.1, 0] }, 14);
  for (let i = 0; i < 6; i++) k.box([0.66, 0.6, 0.02], '#68757A', { p: [0.42, 5.1, -0.25 + i * 0.1] });
  for (const [y, r] of [[4.4, 0.32], [4.2, 0.26], [4.55, 0.22]] as const) k.ring(r, 0.03, '#1A1A1A', { p: [-0.12, y, 0.1], r: [0.2, 0.5, 0] });
  const rnd = seeded(55);
  for (let w = 0; w < 9; w++) {
    const x = -0.65 + (w % 5) * 0.32;
    const y = w < 5 ? 6.8 : 4.3 + rnd() * 0.7;
    const sag = 0.5 + rnd() * 0.9;
    const steps = 7;
    const at = (t: number): V3 => [x, y - sag * 4 * t * (1 - t), -t * POLE_GAP];
    for (let s = 0; s < steps; s++) k.bar(at(s / steps), at((s + 1) / steps), 0.013, '#1B1B1D', 3);
  }
  return k.build();
}

/** A tong, the roadside tea stall: a tin roof on bamboo, a kettle, jars of biscuits, bananas and strips of chips. */
function stall(atlas: Atlas): BufferGeometry {
  const k = new Kit(atlas);
  for (const x of [-0.65, 0.65]) for (const z of [-0.95, 0.95]) k.bar([x, 0, z], [x, x < 0 ? 2.15 : 2.45, z], 0.035, '#A98147');
  k.box([1.8, 0.04, 2.4], '#A9B3B8', { p: [0, 2.32, 0], r: [0, 0, 0.22] });
  for (let i = 0; i < 12; i++) k.bar([-0.88, 2.15, -1.1 + i * 0.2], [0.88, 2.54, -1.1 + i * 0.2], 0.022, i % 3 ? '#8F9A9F' : '#A5633F', 5);
  k.box([1.15, 0.85, 1.85], '#2E7D6B', { p: [0.05, 0.43, 0] });
  k.box([1.3, 0.06, 2], '#8A5F35', { p: [0.05, 0.88, 0] });
  k.ball(0.17, '#C9CFD3', { p: [-0.25, 1.08, 0.5], s: [1, 0.85, 1] }, 14);
  k.bar([-0.4, 1.08, 0.5], [-0.56, 1.2, 0.5], 0.026, '#C9CFD3');
  k.ring(0.1, 0.014, '#2B2B2B', { p: [-0.25, 1.24, 0.5] }, Math.PI, 10);
  for (let i = 0; i < 4; i++) {
    k.tube(0.09, 0.09, 0.24, ['#E7C48A', '#C98A4B', '#F1E1B5', '#D9763F'][i], { p: [-0.32, 1.03, 0.1 - i * 0.24] }, 10);
    k.tube(0.095, 0.095, 0.04, '#C23B31', { p: [-0.32, 1.17, 0.1 - i * 0.24] }, 10);
  }
  for (let i = 0; i < 6; i++) for (let n = 0; n < 4; n++) k.box([0.03, 0.17, 0.15], ['#E3342F', '#F6B40E', '#2F7FD1', '#3BA55D'][(i + n) % 4], { p: [-0.72, 1.98 - n * 0.19, -0.8 + i * 0.2] });
  for (let i = 0; i < 7; i++) k.bar([-0.6, 1.62 - (i % 3) * 0.05, 0.72 + i * 0.028], [-0.72, 1.44 - (i % 3) * 0.05, 0.7 + i * 0.034], 0.024, '#F4CE2B', 6, true);
  k.box([0.32, 0.05, 1.5], '#7A5230', { p: [-1.2, 0.42, 0] });
  for (const z of [-0.6, 0.6]) k.box([0.28, 0.42, 0.06], '#7A5230', { p: [-1.2, 0.21, z] });
  return k.build();
}

export function buildModels(atlas: Atlas, art: Art): Models {
  const mat = new Kit(atlas).quad(2.3, 1.9, art.mat, { r: [-Math.PI / 2, 0, 0] }).build();
  return {
    vehicles: { rickshaw: [0, 1, 2].map((i) => rickshaw(atlas, art, i)), cng: [cng(atlas, art)], bus: [0, 1].map((i) => bus(atlas, art, i)) },
    people: LOOKS.map((_, i) => person(atlas, i)),
    cow: [0, 1, 2].map((i) => cow(atlas, i)),
    pothole: [0, 1].map((i) => pothole(atlas, i)),
    barrier: barrier(atlas, art),
    coin: { 1: coin(atlas, art, 1), 5: coin(atlas, art, 5), 10: coin(atlas, art, 10) },
    outlet: outlet(atlas, art),
    mat,
    marker: new Kit(atlas).tube(0.34, 0.02, 0.42, '#F5D900', {}, 4).box([0.24, 0.36, 0.24], '#F5D900', { p: [0, 0.38, 0], r: [0, Math.PI / 4, 0] }).build(),
    houses: [0, 1, 2, 3, 4, 5].map((i) => house(atlas, art, i)),
    trees: [0, 1, 2].map((i) => tree(atlas, i)),
    pole: pole(atlas),
    stall: stall(atlas),
  };
}
