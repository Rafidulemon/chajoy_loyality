/**
 * The street Penguin Run happens on: renderer, camera, light, the road, and the houses, trees, poles and stalls that pass
 * by. The player stays at z = 0 and the street moves towards +z, so "z = -40" is 40 metres ahead.
 *
 * It also looks after speed on weak phones: when frames take too long it first draws fewer pixels, then drops shadows.
 */
import {
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Texture,
} from 'three';
import type { CoinValue } from '@/lib/domain/game';
import { Atlas, bent, canvas, makePaints, type Paints } from './kit';
import { OUTLET_DOOR, POLE_GAP, buildModels, type Models } from './models';
import { Vehicle } from './movers';
import { HAZE, ROAD_TILE, kerbTexture, paintAtlas, pathTexture, roadTexture, skyTexture, type Fonts, type CoinText } from './textures';

export const LANE = 2.4;
export const ROAD_HALF = LANE * 1.5 + 0.3;
/** Things come into the world this far ahead, already lost in the haze. */
export const FAR = 122;
/** The most coins of one kind drawn at a time. */
export const COINS_SHOWN = 72;
const LOT = 4; // half the road front an outlet needs
const FRONT = 7; // the line of house fronts
const OUTLET_FRONT = 5;
const BEHIND = 14;
/** How high the footpath is. */
export const KERB = 0.18;
const TAU = Math.PI * 2;

export type Side = -1 | 1;
export type OutletView = { group: Group; mat: Mesh; marker: Mesh; dispose: () => void };
type Prop = { object: Object3D; z: number; reach: number };
type Speck = { at: Vector3; v: Vector3; life: number; span: number; size: number; gravity: number; color: Color };
type Floater = { sprite: Sprite; life: number };

export class Street {
  readonly scene = new Scene();
  readonly atlas = new Atlas();
  readonly paints: Paints;
  readonly models: Models;
  readonly camera = new PerspectiveCamera(60, 1, 0.3, 170);
  private readonly renderer: WebGLRenderer;
  private readonly sun = new DirectionalLight('#FFF1D6', 2.7);
  private readonly textures: Texture[] = [];
  private readonly roadMap: CanvasTexture;
  private readonly pathMap: CanvasTexture;
  private readonly kerbMap: CanvasTexture;
  private props: Prop[] = [];
  /** Places kept free for outlets, by how far along the road they are. */
  private lots: { side: Side; road: number }[] = [];
  private travelled = 0;
  private readonly rowEnd: Record<Side, number> = { [-1]: BEHIND, 1: BEHIND };
  private readonly nextTree: Record<Side, number> = { [-1]: 4, 1: 0 };
  private readonly nextPole: Record<Side, number> = { [-1]: 6, 1: -8 };
  private readonly specks: Speck[] = [];
  private readonly speckMesh: InstancedMesh;
  readonly coins: Record<CoinValue, InstancedMesh>;
  private floaters: Floater[] = [];
  private turn = 0;
  private slow = 0;
  private quality = 0;
  private dpr = 1;
  private size = { w: 0, h: 0 };
  private shake = 0;

  constructor(
    el: HTMLCanvasElement,
    private readonly fonts: Fonts,
    private readonly mascot: HTMLImageElement,
    private readonly still: boolean,
    coinText: CoinText,
  ) {
    this.renderer = new WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.paints = makePaints(this.keep(this.atlas.texture()));
    this.models = buildModels(this.atlas, paintAtlas(this.atlas, fonts, coinText));
    this.paints.atlas.needsUpdate = true;

    this.scene.background = this.keep(skyTexture(0.4));
    this.scene.fog = new Fog(HAZE, 46, FAR - 4);
    this.scene.add(new HemisphereLight('#E4F2FF', '#B8A78A', 1.75), new AmbientLight('#FFFFFF', 0.28));
    this.sun.position.set(-9, 17, 9);
    this.sun.target.position.set(0, 0, -11);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -11, right: 11, top: 17, bottom: -15, near: 1, far: 58 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.intensity = 0.72;
    this.scene.add(this.sun, this.sun.target);

    this.roadMap = this.keep(roadTexture(ROAD_HALF * 2, LANE));
    this.pathMap = this.keep(pathTexture());
    this.kerbMap = this.keep(kerbTexture());
    this.buildGround();

    const pile = (value: CoinValue) => {
      const m = new InstancedMesh(this.models.coin[value], this.paints.gloss, COINS_SHOWN);
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.scene.add(m);
      return m;
    };
    this.coins = { 1: pile(1), 5: pile(5), 10: pile(10) };
    this.speckMesh = new InstancedMesh(new IcosahedronGeometry(1, 0), bent(new MeshBasicMaterial(), this.paints.bend), 90);
    this.speckMesh.frustumCulled = false;
    this.speckMesh.count = 0;
    this.scene.add(this.speckMesh);
  }

  private keep<T extends Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  private buildGround() {
    const length = FAR + BEHIND + 20;
    const middle = -(length / 2) + BEHIND;
    // Cut into short strips, so the road can curve over the horizon.
    const strip = (w: number, map: CanvasTexture, tileW: number, tileL: number) => {
      const g = new PlaneGeometry(w, length, 1, 90);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tileW, (uv.getY(i) * length) / tileL);
      const m = new Mesh(g, bent(new MeshLambertMaterial({ map }), this.paints.bend));
      m.rotation.x = -Math.PI / 2;
      m.position.z = middle;
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    strip(ROAD_HALF * 2, this.roadMap, ROAD_HALF * 2, ROAD_TILE);
    for (const side of [-1, 1]) {
      const path = strip(9, this.pathMap, 2.4, 2.4);
      path.position.set(side * (ROAD_HALF + 4.5), KERB, middle);
      const kerb = new BoxGeometry(0.22, KERB, length, 1, 1, 90);
      const uv = kerb.getAttribute('uv');
      const pos = kerb.getAttribute('position');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, -pos.getZ(i) / 2.4);
      const m = new Mesh(kerb, bent(new MeshLambertMaterial({ map: this.kerbMap }), this.paints.bend));
      m.position.set(side * (ROAD_HALF + 0.11), KERB / 2 + 0.004, middle);
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  // --- What stands along the road -------------------------------------------------------------

  /** Adds something with its shadow. */
  put(geometry: BufferGeometry, x: number, y: number, z: number, turn = 0, matte = false): Mesh {
    const m = new Mesh(geometry, matte ? this.paints.matte : this.paints.gloss);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  private prop(object: Object3D, side: Side, x: number, z: number, reach: number) {
    // Models are built for the right side; turned round they serve the left.
    object.position.set(side * x, KERB, z);
    object.rotation.y = side === 1 ? 0 : Math.PI;
    this.scene.add(object);
    this.props.push({ object, z, reach });
  }

  /** Keeps houses, trees and poles standing all the way to the haze, leaving outlets their lots. */
  private fill() {
    /** The end of the lot between these two places, if there is one. */
    const lotIn = (side: Side, near: number, far: number) => {
      const lot = this.lots.find((l) => l.side === side && this.travelled - l.road - LOT < near && this.travelled - l.road + LOT > far);
      return lot ? this.travelled - lot.road - LOT : null;
    };
    for (const side of [-1, 1] as const) {
      while (this.rowEnd[side] > -FAR) {
        const g = pick(this.models.houses);
        const length = houseLength(g);
        const start = this.rowEnd[side];
        const past = lotIn(side, start, start - length - 0.25);
        if (past !== null) {
          this.rowEnd[side] = past - 0.01;
          continue;
        }
        this.prop(this.put(g, 0, 0, 0, 0, true), side, FRONT, start - length / 2 - 0.25, length / 2);
        this.rowEnd[side] -= length + 0.5;
      }
      while (this.nextPole[side] > -FAR) {
        const z = this.nextPole[side];
        this.props.push({ object: this.put(this.models.pole, side * (ROAD_HALF + 0.55), KERB, z, 0, true), z, reach: POLE_GAP });
        this.nextPole[side] -= POLE_GAP;
      }
      while (this.nextTree[side] > -FAR) {
        const z = this.nextTree[side];
        const past = lotIn(side, z + 3, z - 3);
        if (past !== null) {
          this.nextTree[side] = past - 3.01;
          continue;
        }
        const roll = Math.random();
        if (roll < 0.5) this.prop(this.put(pick(this.models.trees), 0, 0, 0, 0, true), side, 5.35, z, 2);
        else if (roll < 0.72) this.prop(this.put(this.models.stall, 0, 0, 0, 0, true), side, 5.6, z, 1.5);
        else if (roll < 0.86) this.prop(new Vehicle(this.models, 'rickshaw', this.paints, true).object, side, 5.5, z, 1.5);
        this.nextTree[side] -= 8 + Math.random() * 6;
      }
    }
  }

  /** Keeps a place free for an outlet around `road` metres along. Returns exactly where: never behind a pole. */
  reserveLot(side: Side, road: number): number {
    // Poles stand every POLE_GAP metres; this is how far past one the place is.
    const pole = -(this.nextPole[side] - this.travelled);
    const past = (((road - pole) % POLE_GAP) + POLE_GAP) % POLE_GAP;
    const at = past < 5 ? road + 5 - past : past > POLE_GAP - 5 ? road - (past - (POLE_GAP - 5)) : road;
    this.lots.push({ side, road: at });
    return at;
  }

  /** Builds a ChaJoy outlet on its lot. */
  addOutlet(side: Side, name: string): OutletView {
    const group = new Group();
    const shop = new Mesh(this.models.outlet, this.paints.gloss);
    shop.castShadow = shop.receiveShadow = true;
    group.add(shop);
    const board = this.signTexture(name);
    const ink = bent(new MeshBasicMaterial({ map: board }), this.paints.bend);
    const boards = [
      { w: 6.2, h: 1.02, p: [-0.16, 3.75, 0], turn: -Math.PI / 2, from: 0.8, to: 1 },
      { w: 1.86, h: 1.26, p: [-1.12, 3.8, 0.056], turn: 0, from: 0, to: 0.78 },
      { w: 1.86, h: 1.26, p: [-1.12, 3.8, -0.056], turn: Math.PI, from: 0, to: 0.78 },
    ].map((b) => {
      const g = new PlaneGeometry(b.w, b.h);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, b.from + (b.to - b.from) * uv.getY(i));
      const m = new Mesh(g, ink);
      m.position.set(b.p[0], b.p[1], b.p[2]);
      m.rotation.y = b.turn;
      group.add(m);
      return g;
    });
    group.position.set(side * OUTLET_FRONT, KERB, -FAR);
    group.rotation.y = side === 1 ? 0 : Math.PI;
    this.scene.add(group);

    const glow = bent(new MeshLambertMaterial({ vertexColors: true, map: this.paints.atlas, emissive: '#F5D900', emissiveIntensity: 0 }), this.paints.bend);
    const mat = new Mesh(this.models.mat, glow);
    mat.rotation.y = side === 1 ? 0 : Math.PI;
    mat.receiveShadow = true;
    const marker = new Mesh(this.models.marker, bent(new MeshBasicMaterial({ color: '#F5D900' }), this.paints.bend));
    this.scene.add(mat, marker);
    return {
      group,
      mat,
      marker,
      dispose: () => {
        this.scene.remove(group, mat, marker);
        for (const g of boards) g.dispose();
        ink.dispose();
        glow.dispose();
        (marker.material as MeshBasicMaterial).dispose();
        board.dispose();
      },
    };
  }

  moveOutlet(view: OutletView, side: Side, z: number, time: number, open: boolean) {
    view.group.position.z = z;
    view.mat.position.set(side * LANE, 0.02, z + side * OUTLET_DOOR);
    const pulse = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 7);
    (view.mat.material as MeshLambertMaterial).emissiveIntensity = open ? pulse * 0.42 : 0;
    view.marker.visible = open;
    view.marker.position.set(side * LANE, 2.25 + (this.still ? 0 : Math.abs(Math.sin(time * 4)) * 0.45), z + side * OUTLET_DOOR);
    view.marker.rotation.y = this.still ? 0 : time * 2.4;
  }

  /** The outlet's name, drawn once for its two signs: a long board (top fifth) and the one hanging over the footpath. */
  private signTexture(name: string): CanvasTexture {
    const [el, c] = canvas(640, 540);
    const { display, body } = this.fonts;
    c.fillStyle = '#171717';
    c.fillRect(0, 0, 640, 540);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const text = (s: string, x: number, y: number, size: number, max: number, color: string, font: string) => {
      let px = size;
      do c.font = `800 ${px}px ${font}`;
      while (c.measureText(s).width > max && (px -= 2) > 12);
      c.fillStyle = color;
      c.fillText(s, x, y);
    };
    text('ChaJoy', 150, 56, 74, 250, '#97C334', display);
    text(name, 440, 56, 50, 340, '#F5D900', display);
    // The hanging sign: lime, with the penguin.
    c.fillStyle = '#97C334';
    c.fillRect(0, 118, 640, 422);
    c.fillStyle = '#F5D900';
    c.fillRect(0, 118, 640, 14);
    c.fillRect(0, 526, 640, 14);
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.arc(148, 326, 128, 0, TAU);
    c.fill();
    if (this.mascot.complete && this.mascot.naturalWidth) c.drawImage(this.mascot, 148 - 90, 326 - 116, 180, 232);
    text('ChaJoy', 456, 280, 118, 330, '#171717', display);
    text(name, 456, 400, 54, 330, '#171717', body);
    const t = new CanvasTexture(el);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /** Moves the street so that the player is `travelled` metres along it. */
  scroll(travelled: number) {
    const dy = travelled - this.travelled;
    this.travelled = travelled;
    this.lots = this.lots.filter((l) => travelled - l.road < BEHIND);
    this.roadMap.offset.y = (travelled / ROAD_TILE) % 1;
    this.pathMap.offset.y = (travelled / 2.4) % 1;
    this.kerbMap.offset.y = (travelled / 2.4) % 1;
    for (const p of this.props) {
      p.z += dy;
      p.object.position.z = p.z;
    }
    this.props = this.props.filter((p) => {
      const gone = p.z - p.reach > BEHIND;
      if (gone) this.scene.remove(p.object);
      return !gone;
    });
    for (const side of [-1, 1] as const) {
      // Where the next house, tree and pole go moves along too.
      this.rowEnd[side] += dy;
      this.nextTree[side] += dy;
      this.nextPole[side] += dy;
    }
    this.fill();
  }

  // --- Small effects --------------------------------------------------------------------------

  /** A few specks flying off: dust from a foot, sparkle from a coin. */
  puff(at: Vector3, color: string, count: number, power: number, size: number, gravity = 0) {
    if (this.still) return;
    for (let i = 0; i < count && this.specks.length < 90; i++) {
      const a = Math.random() * TAU;
      const span = 0.28 + Math.random() * 0.3;
      this.specks.push({ at: at.clone(), v: new Vector3(Math.cos(a) * power * Math.random(), power * (0.35 + Math.random() * 0.8), Math.sin(a) * power * Math.random() + power * 0.4), life: span, span, size: size * (0.6 + Math.random() * 0.8), gravity, color: new Color(color) });
    }
  }

  jolt() {
    if (!this.still) this.shake = 1;
  }

  /** Words that rise and fade: "+10", "−5". */
  say(text: string, color: string, x: number, y: number, z: number) {
    const [el, c] = canvas(256, 128);
    c.font = `800 84px ${this.fonts.display}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 16;
    c.lineJoin = 'round';
    c.strokeStyle = '#171717';
    c.strokeText(text, 128, 68);
    c.fillStyle = color;
    c.fillText(text, 128, 68);
    const map = new CanvasTexture(el);
    map.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map, depthTest: false, fog: false }));
    sprite.scale.set(1.9, 0.95, 1);
    sprite.position.set(x, y, z);
    this.scene.add(sprite);
    this.floaters.push({ sprite, life: 1.3 });
  }

  effects(dt: number) {
    for (const s of this.specks) {
      s.life -= dt;
      s.v.y -= s.gravity * dt;
      s.at.addScaledVector(s.v, dt);
    }
    for (let i = this.specks.length - 1; i >= 0; i--) if (this.specks[i].life <= 0) this.specks.splice(i, 1);
    this.specks.forEach((s, i) => {
      const size = s.size * Math.sin((Math.PI * Math.max(0, s.life)) / s.span / 1.25 + 0.2);
      this.speckMesh.setMatrixAt(i, M.compose(s.at, Q.identity(), V.set(size, size, size)));
      this.speckMesh.setColorAt(i, s.color);
    });
    this.speckMesh.count = this.specks.length;
    this.speckMesh.instanceMatrix.needsUpdate = true;
    if (this.speckMesh.instanceColor) this.speckMesh.instanceColor.needsUpdate = true;
    for (const f of this.floaters) {
      f.life -= dt;
      f.sprite.position.y += dt * 1.1;
      f.sprite.material.opacity = Math.min(1, Math.max(0, f.life * 2));
    }
    this.floaters = this.floaters.filter((f) => {
      if (f.life <= 0) this.dropFloater(f);
      return f.life > 0;
    });
    this.shake *= Math.exp(-6 * dt);
  }

  private dropFloater(f: Floater) {
    this.scene.remove(f.sprite);
    f.sprite.material.map?.dispose();
    f.sprite.material.dispose();
  }

  // --- Looking --------------------------------------------------------------------------------

  resize(w: number, h: number) {
    this.size = { w, h };
    this.dpr = Math.min(this.quality === 0 ? 2 : this.quality === 1 ? 1.35 : 1, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // A tall phone gets a taller view, so the three lanes always fit.
    this.camera.fov = Math.min(74, Math.max(50, (2 * Math.atan(0.41 / this.camera.aspect) * 180) / Math.PI));
    this.camera.updateProjectionMatrix();
  }

  /** The camera runs behind the penguin's shoulder, swinging a little less than it does. */
  follow(x: number, y: number) {
    const s = this.shake * 0.16;
    this.camera.position.set(x * 0.74 + (Math.random() - 0.5) * s, 3.85 + y * 0.3 + (Math.random() - 0.5) * s, 6.2);
    this.camera.lookAt(x * 0.86, 1.15 + y * 0.22, -5.2);
    // The road bends gently one way, then the other.
    this.turn = this.still ? 0 : Math.sin(this.travelled * 0.0045) * 0.00055;
    this.paints.bend.value.x = this.turn;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Called with each frame's length while running: steps the quality down when the phone cannot keep up. */
  pace(dt: number) {
    if (this.quality >= 2) return;
    this.slow = dt > 0.027 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow < 45) return;
    this.slow = 0;
    this.quality += 1;
    if (this.quality === 2) this.sun.castShadow = false;
    this.resize(this.size.w, this.size.h);
  }

  dispose() {
    for (const f of this.floaters) this.dropFloater(f);
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const material of Array.isArray(m.material) ? m.material : [m.material]) material.dispose();
    });
    for (const g of geometriesIn(this.models)) g.dispose();
    for (const t of this.textures) t.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

const M = new Matrix4();
const Q = new Quaternion();
const V = new Vector3();

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

function houseLength(g: BufferGeometry): number {
  if (!g.boundingBox) g.computeBoundingBox();
  const box = g.boundingBox!;
  return box.max.z - box.min.z;
}

/** Every geometry in the models, however they are grouped. */
function geometriesIn(x: unknown): BufferGeometry[] {
  if (!x || typeof x !== 'object') return [];
  return 'isBufferGeometry' in x ? [x as BufferGeometry] : Object.values(x).flatMap(geometriesIn);
}
