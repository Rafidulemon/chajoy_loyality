/**
 * What moves on the road besides the penguin: vehicles with turning wheels (and a rickshaw puller who really pedals),
 * people walking across, and a cow that looks about while it stands there. Each puts its pieces together once and then
 * only needs to be told how far it has come.
 */
import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import { WALK, WALK_DUTY, WALK_STANCE, bendLeg, footAt } from './gait';
import type { Paints } from './kit';
import { PEDALS, PERSON, type Models, type PersonParts, type VehicleKind, type VehicleParts } from './models';

export interface Mover {
  readonly object: Group;
  /** `moved` is how many metres it has gone along its own way; `time` drives small idle movements. */
  update(moved: number, time: number): void;
}

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

function piece(geometry: BufferGeometry, material: Material, parent: Group, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export class Vehicle implements Mover {
  readonly object = new Group();
  private readonly body = new Group();
  private readonly wheels: Mesh[];
  private readonly legs: { hip: Mesh; knee: Mesh; half: number }[] = [];
  private readonly parts: VehicleParts;
  private readonly seed = Math.random() * 10;

  constructor(models: Models, private readonly kind: VehicleKind, paints: Paints, private readonly still: boolean) {
    this.parts = pick(models.vehicles[kind]);
    this.object.add(this.body);
    piece(this.parts.body, paints.gloss, this.body);
    this.wheels = this.parts.wheelsAt.map(([x, y, z]) => piece(this.parts.wheel, paints.gloss, this.object, x, y, z));
    if (this.parts.puller) {
      for (const side of [-1, 1]) {
        const hip = piece(this.parts.puller.thigh, paints.gloss, this.body, side * PEDALS.hip[0], PEDALS.hip[1], PEDALS.hip[2]);
        const knee = new Mesh(this.parts.puller.shin, paints.gloss);
        knee.position.y = -PEDALS.thigh;
        knee.castShadow = true;
        hip.add(knee);
        this.legs.push({ hip, knee, half: side === 1 ? Math.PI : 0 });
      }
    }
    this.update(0, 0);
  }

  update(moved: number, time: number) {
    // Forward is -z, so the top of a wheel goes that way.
    for (const w of this.wheels) w.rotation.x = -moved / this.parts.radius;
    const turn = (moved / this.parts.radius) * 0.55;
    for (const { hip, knee, half } of this.legs) {
      const z = PEDALS.crank[2] - Math.sin(turn + half) * PEDALS.arm;
      const y = PEDALS.crank[1] + Math.cos(turn + half) * PEDALS.arm;
      const angles = bendLeg(PEDALS.thigh, PEDALS.shin, PEDALS.hip[2] - z, PEDALS.hip[1] - y);
      hip.rotation.x = angles.hip;
      knee.rotation.x = angles.knee;
    }
    if (this.still) return;
    // A rickshaw rocks with the pedalling; engines shake, and heavy bodies roll on their springs.
    const t = time + this.seed;
    if (this.kind === 'rickshaw') this.body.rotation.z = Math.sin(turn) * 0.014;
    else {
      this.body.position.y = Math.abs(Math.sin(t * 29)) * 0.007 + Math.sin(moved * 0.9 + this.seed) * 0.012;
      this.body.rotation.z = Math.sin(moved * 0.55 + this.seed) * (this.kind === 'bus' ? 0.012 : 0.016);
    }
  }
}

export class Walker implements Mover {
  readonly object = new Group();
  private readonly body: Mesh;
  private readonly legs: { hip: Mesh; knee: Mesh; half: number }[] = [];
  private readonly arms: { pivot: Mesh; side: number }[] = [];
  private readonly parts: PersonParts;
  private readonly seed = Math.random() * 10;
  private readonly carries: boolean;

  constructor(models: Models, paints: Paints, private readonly still: boolean) {
    const who = Math.floor(Math.random() * models.people.length);
    this.parts = models.people[who];
    this.carries = who === 0;
    this.body = piece(this.parts.body, paints.matte, this.object);
    for (const side of [-1, 1]) {
      const hip = piece(this.parts.thigh, paints.matte, this.object, side * PERSON.hipX, PERSON.hip, 0);
      const knee = new Mesh(this.parts.shin, paints.matte);
      knee.position.y = -PERSON.thigh;
      knee.castShadow = true;
      hip.add(knee);
      this.legs.push({ hip, knee, half: side === 1 ? 0.5 : 0 });
      const pivot = piece(this.parts.arm, paints.matte, this.object, side * PERSON.shoulder[0], PERSON.shoulder[1], PERSON.shoulder[2]);
      this.arms.push({ pivot, side });
    }
    this.update(0, 0);
  }

  /** While `moved` does not change the person stands and waits, looking at the traffic. */
  update(moved: number, time: number) {
    // One stride carries the body as far as the planted foot moves back, so feet never slide.
    const stride = moved / (WALK_STANCE / WALK_DUTY);
    const going = Math.min(1, moved * 3);
    const bob = Math.cos(4 * Math.PI * (stride - 0.3)) * 0.018 * going;
    for (const { hip, knee, half } of this.legs) {
      const foot = footAt(stride + half, WALK);
      const angles = bendLeg(PERSON.thigh, PERSON.shin, foot.ahead * going, PERSON.hip + bob - PERSON.ankle - foot.up * going);
      hip.position.y = PERSON.hip + bob;
      hip.rotation.x = angles.hip;
      knee.rotation.x = angles.knee;
    }
    const swing = Math.sin(2 * Math.PI * (stride + 0.3)) * going;
    this.body.position.y = bob;
    this.body.rotation.set(-0.035 * going, swing * 0.07 + (this.still ? 0 : Math.sin(time * 1.1 + this.seed) * 0.16 * (1 - going)), 0);
    for (const { pivot, side } of this.arms) {
      pivot.position.y = PERSON.shoulder[1] + bob;
      // One hand steadies the basket.
      if (this.carries && side === 1) pivot.rotation.set(0, 0, 2.72);
      else pivot.rotation.set(swing * side * 0.55, 0, side * 0.09);
    }
  }

  /** Throws the arms up: somebody has just run into them. */
  startle(t: number) {
    const up = Math.min(1, t * 6);
    for (const { pivot, side } of this.arms) if (!this.carries || side === -1) pivot.rotation.set(-0.3 * up, 0, side * (0.1 + 2.2 * up));
    this.body.rotation.x = 0.12 * up;
  }
}

export class Cow implements Mover {
  readonly object = new Group();
  private readonly head: Mesh;
  private readonly tail: Mesh;
  private readonly seed = Math.random() * 10;

  constructor(models: Models, paints: Paints) {
    const parts = pick(models.cow);
    piece(parts.body, paints.matte, this.object);
    this.head = piece(parts.head, paints.matte, this.object, 0, 1.12, -0.72);
    this.tail = piece(parts.tail, paints.matte, this.object, 0, 1.2, 0.96);
  }

  update(_moved: number, time: number) {
    const t = time + this.seed;
    this.head.rotation.set(Math.sin(t * 1.4) * 0.14, Math.sin(t * 0.8) * 0.35, 0);
    this.tail.rotation.set(0.12, 0, Math.sin(t * 3) * 0.45);
  }
}
