/**
 * The building kit behind Penguin Run's models. Everything in the game is built in code from simple shapes: there are no
 * model files to download. `Kit` collects coloured and textured shapes and merges them into one geometry, so a whole
 * rickshaw is a single draw call, which is what keeps the game smooth on an ordinary phone.
 *
 * All painted details (rickshaw art, bus backs, shop signs, house fronts) sit in one picture, the `Atlas`; plain shapes
 * point at a white corner of it, so plain and painted parts share one material.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Matrix4,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];
export type Region = { u0: number; v0: number; u1: number; v1: number };
export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** Repeatable randomness, so a model looks the same every time it is built. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  return [c, ctx];
}

/** One big picture that every painted detail is drawn into, filled row by row. */
export class Atlas {
  readonly white: Region;
  private readonly el: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private row = 0;

  constructor(private readonly size = 2048) {
    [this.el, this.ctx] = canvas(size, size);
    this.white = this.add(24, 24, (c, w, h) => {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, w, h);
    });
  }

  add(w: number, h: number, draw: Draw): Region {
    const pad = 6;
    if (this.x + w + pad > this.size) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + h + pad > this.size) throw new Error('atlas is full');
    const { ctx, x, y, size } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    draw(ctx, w, h);
    ctx.restore();
    this.x += w + pad;
    this.row = Math.max(this.row, h + pad);
    // Half a pixel in, so a neighbour never bleeds over the edge.
    return { u0: (x + 0.5) / size, v0: 1 - (y + h - 0.5) / size, u1: (x + w - 0.5) / size, v1: 1 - (y + 0.5) / size };
  }

  texture(): CanvasTexture {
    const t = new CanvasTexture(this.el);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
}

export type PartOptions = {
  /** Position, rotation (radians) and scale. */
  p?: V3;
  r?: V3;
  s?: V3 | number;
  /** A painted region stretched over the shape. */
  tex?: Region;
  /** A colour per point, from the point's place in the finished model. Used for cow patches and leaves. */
  paint?: (at: Vector3, base: Color) => Color;
};

const UP = new Vector3(0, 1, 0);

export class Kit {
  private parts: BufferGeometry[] = [];

  constructor(private readonly atlas: Atlas) {}

  add(geometry: BufferGeometry, color: string | number, o: PartOptions = {}): this {
    const s = typeof o.s === 'number' ? new Vector3(o.s, o.s, o.s) : new Vector3(...(o.s ?? [1, 1, 1]));
    const matrix = new Matrix4().compose(new Vector3(...(o.p ?? [0, 0, 0])), new Quaternion().setFromEuler(new Euler(...(o.r ?? [0, 0, 0]))), s);
    return this.addAt(geometry, color, matrix, o);
  }

  private addAt(geometry: BufferGeometry, color: string | number, matrix: Matrix4, o: PartOptions): this {
    let g = geometry;
    if (!g.index) {
      const count = g.getAttribute('position').count;
      g.setIndex([...Array(count).keys()]);
    }
    g = g.applyMatrix4(matrix);
    const pos = g.getAttribute('position');
    const base = new Color(color);
    const colors = new Float32Array(pos.count * 3);
    const at = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      const c = o.paint ? o.paint(at.fromBufferAttribute(pos, i), base.clone()) : base;
      c.toArray(colors, i * 3);
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    const uv = g.getAttribute('uv');
    const uvs = new Float32Array(pos.count * 2);
    const t = o.tex ?? this.atlas.white;
    for (let i = 0; i < pos.count; i++) {
      const u = o.tex && uv ? uv.getX(i) : 0.5;
      const v = o.tex && uv ? uv.getY(i) : 0.5;
      uvs[i * 2] = t.u0 + (t.u1 - t.u0) * u;
      uvs[i * 2 + 1] = t.v0 + (t.v1 - t.v0) * v;
    }
    g.setAttribute('uv', new BufferAttribute(uvs, 2));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    g.morphAttributes = {};
    this.parts.push(g);
    return this;
  }

  box(size: V3, color: string | number, o?: PartOptions) {
    return this.add(new BoxGeometry(...size), color, o);
  }
  /** A box with soft edges, for anything pressed out of sheet metal. */
  soft(size: V3, radius: number, color: string | number, o?: PartOptions) {
    return this.add(new RoundedBoxGeometry(...size, 3, Math.min(radius, ...size.map((n) => n / 2))), color, o);
  }
  ball(radius: number, color: string | number, o?: PartOptions, detail = 16) {
    return this.add(new SphereGeometry(radius, detail, Math.max(6, Math.round(detail * 0.7))), color, o);
  }
  /** A cylinder standing up. `top` differs from `bottom` for a cone. */
  tube(top: number, bottom: number, height: number, color: string | number, o?: PartOptions, sides = 14) {
    return this.add(new CylinderGeometry(top, bottom, height, sides), color, o);
  }
  /** A flat picture facing +z. */
  quad(w: number, h: number, tex: Region | undefined, o: PartOptions = {}, color: string | number = '#ffffff') {
    return this.add(new PlaneGeometry(w, h), color, { ...o, tex });
  }
  /** A flat disc facing +z, or a slice of one. */
  disc(radius: number, color: string | number, o?: PartOptions, sides = 20, from = 0, sweep = Math.PI * 2) {
    return this.add(new CircleGeometry(radius, sides, from, sweep), color, o);
  }
  ring(radius: number, thickness: number, color: string | number, o?: PartOptions, arc = Math.PI * 2, segments = 24) {
    return this.add(new TorusGeometry(radius, thickness, 7, segments, arc), color, o);
  }
  /** A round bar from one point to another: frames, limbs, wires. */
  bar(a: V3, b: V3, radius: number, color: string | number, sides = 7, round = false) {
    const from = new Vector3(...a);
    const to = new Vector3(...b);
    const length = from.distanceTo(to);
    const geometry = round ? new CapsuleGeometry(radius, length, 4, sides) : new CylinderGeometry(radius, radius, length, sides);
    const q = new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize());
    return this.addAt(geometry, color, new Matrix4().compose(from.add(to).multiplyScalar(0.5), q, new Vector3(1, 1, 1)), {});
  }
  /**
   * A side view (points as [z, height], so the front is negative) pushed out to `width`, with soft edges: the way to get a
   * real vehicle's outline.
   */
  profile(points: [number, number][], width: number, color: string | number, bevel = 0.04, x = 0) {
    const shape = new Shape(points.map(([z, y]) => new Vector2(z, y)));
    const g = new ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 });
    // The shape's x runs along the vehicle and its depth across it.
    g.translate(0, 0, -(width - bevel * 2) / 2);
    return this.add(g, color, { r: [0, -Math.PI / 2, 0], p: [x, 0, 0] });
  }

  /**
   * A smooth body drawn through oval cross-sections, each [z, height of its middle, half width, half height]: for animals,
   * where balls stuck together would show their seams.
   */
  loft(sections: readonly (readonly [number, number, number, number])[], color: string | number, o?: PartOptions, around = 26, between = 4) {
    const rings: number[][] = [];
    for (let i = 0; i < sections.length - 1; i++) {
      const [a, b, c, d] = [sections[Math.max(0, i - 1)], sections[i], sections[i + 1], sections[Math.min(sections.length - 1, i + 2)]];
      for (let s = 0; s < between; s++) {
        const t = s / between;
        rings.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
      }
    }
    rings.push([...sections[sections.length - 1]]);
    const positions: number[] = [];
    const index: number[] = [];
    rings.forEach(([z, y, rx, ry], r) => {
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        positions.push(Math.cos(a) * Math.max(0.002, rx), y + Math.sin(a) * Math.max(0.002, ry), z);
        if (r === rings.length - 1) continue;
        const [p, q] = [r * around + i, r * around + ((i + 1) % around)];
        index.push(p, q, p + around, q, q + around, p + around);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return this.add(g, color, o);
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('could not merge a model');
    for (const p of this.parts) p.dispose();
    this.parts = [];
    merged.computeBoundingSphere();
    return merged;
  }
}

// ---------------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------------

/** How far the world curves away: x sideways and y down, per square metre of distance. Shared by every material. */
export type Bend = { value: Vector2 };

/** Curves a material's far end down over the horizon, as endless runners do; `rim` adds a soft light along the edges. */
export function bent<M extends Material>(material: M, bend: Bend, rim = false): M {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uBend = bend;
    shader.vertexShader = `uniform vec2 uBend;\n${shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        float away = max(0.0, -mvPosition.z - 8.0);
        vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
        mvPosition.xyz -= up * away * away * uBend.y;
        mvPosition.x += away * away * uBend.x;
        gl_Position = projectionMatrix * mvPosition;
      }`,
    )}`;
    if (rim) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.6);
        outgoingLight += edge * vec3(0.30, 0.36, 0.44);
        #include <opaque_fragment>`,
      );
    }
  };
  material.customProgramCacheKey = () => (rim ? 'bend-rim' : 'bend');
  return material;
}

export type Paints = { bend: Bend; atlas: CanvasTexture; gloss: MeshPhongMaterial; matte: MeshLambertMaterial; penguin: MeshPhongMaterial };

export function makePaints(atlas: CanvasTexture): Paints {
  const bend: Bend = { value: new Vector2(0, 0.0011) };
  return {
    bend,
    atlas,
    // Two-sided, so hoods, awnings and flags need only one layer of triangles.
    gloss: bent(new MeshPhongMaterial({ vertexColors: true, map: atlas, specular: 0x3a3a3a, shininess: 46, side: 2 }), bend),
    matte: bent(new MeshLambertMaterial({ vertexColors: true, map: atlas, side: 2 }), bend),
    penguin: bent(new MeshPhongMaterial({ vertexColors: true, map: atlas, specular: 0x2c323c, shininess: 30, side: 2 }), bend, true),
  };
}
