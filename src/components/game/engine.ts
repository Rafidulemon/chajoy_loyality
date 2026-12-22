/**
 * Penguin Run's engine: a three-lane runner on a Dhaka road, drawn on a canvas with no assets but the penguin.
 *
 * The road scrolls down the screen while the penguin waddles "up" it. Coins come in short lines; rickshaws, CNGs, buses,
 * potholes and the odd cow block lanes (never all three). Every 11 to 14 seconds a ChaJoy outlet appears on one side with
 * a lime mat across the nearest lane: running onto the mat enters the outlet (the engine pauses and asks the screen to
 * show a poster ad), running past it counts as a miss.
 *
 * Coins are laid out at most about two a second (a token bucket), well under the server's cap of three a second, and
 * outlets at least 11 seconds apart, over its minimum of eight: an honest run is never cut by the server.
 *
 * The engine knows nothing about React or the network: the screen drives it with `start`, `pause`, `resume` and `move`,
 * and hears back through `events`.
 */

export type ObstacleKind = 'rickshaw' | 'cng' | 'bus' | 'pothole' | 'cow';

export type EngineEvents = {
  /** The coins picked up so far in this run changed. */
  coins: (total: number) => void;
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
  penguin: HTMLImageElement;
  /** False when there is no live ad: then no outlets appear. */
  outlets: boolean;
  outletNames: string[];
  fonts: { display: string; body: string };
  /** Bangla or English for the few words drawn on the road. */
  lang: 'bn' | 'en';
  reducedMotion: boolean;
  events: EngineEvents;
};

type Item = {
  kind: 'coin' | ObstacleKind;
  lane: number;
  /** Centre, in CSS pixels from the top. */
  y: number;
  /** Height as a share of the screen height. */
  h: number;
  taken?: boolean;
  /** A colour scheme for vehicles. */
  tint: number;
};

type Outlet = { side: -1 | 1; y: number; name: string; entered: boolean; missed: boolean; announced: boolean };
type Decor = { kind: 'tree' | 'pole' | 'stall' | 'shop' | 'banner'; side: -1 | 1; y: number; tint: number };
type Floater = { text: string; x: number; y: number; life: number; color: string; size: number };

const RICKSHAW_TINTS = ['#E63946', '#1D70B8', '#2A9D8F', '#F4A261', '#9B5DE5'];
const SHOP_TINTS = ['#E76F51', '#2A9D8F', '#E9C46A', '#577590', '#F28482', '#84A59D'];
const COIN_BUDGET_PER_SECOND = 2.1;

export class RunnerEngine {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private raf = 0;
  private last = 0;
  private running = false;
  private over = false;

  // The run
  private time = 0;
  private travelled = 0;
  private scroll = 0;
  private coins = 0;
  private missed = 0;
  private coinBudget = 4;
  private nextRow = 0;
  private nextOutletAt = 7;
  private nextDecor = 0;
  private outletIndex = 0;

  // The penguin
  private lane = 1;
  private x = 0;
  private hitAt = 0;
  private crashKind: ObstacleKind | null = null;

  private items: Item[] = [];
  private outlets: Outlet[] = [];
  private decor: Decor[] = [];
  private floaters: Floater[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: EngineOptions,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    this.ctx = ctx;
    this.resize();
    this.x = this.laneX(1);
    // Fill the roadside before the first frame so the road does not start bare.
    for (let y = -this.h * 0.2; y < this.h * 1.1; y += this.h * 0.16) this.addDecor(y);
    this.nextDecor = this.h * 0.16;
    this.nextRow = this.h * 0.5;
    this.draw();
  }

  // --- Layout --------------------------------------------------------------------------------

  private get side() {
    return Math.round(this.w * 0.17);
  }
  private get laneW() {
    return (this.w - 2 * this.side) / 3;
  }
  private laneX(lane: number) {
    return this.side + this.laneW * (lane + 0.5);
  }
  private get penguinY() {
    return this.h * 0.78;
  }
  /** Pixels a second: starts gently and builds up over the first minute. */
  private get speed() {
    return this.h * (0.42 + Math.min(0.58, this.time * 0.0105));
  }

  /** Call when the canvas changes size. Everything on the road keeps its place relative to the screen. */
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const oldH = this.h;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(240, Math.round(rect.width));
    this.h = Math.max(320, Math.round(rect.height));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    if (oldH) {
      const k = this.h / oldH;
      for (const list of [this.items, this.outlets, this.decor] as { y: number }[][]) for (const o of list) o.y *= k;
    }
    this.x = this.laneX(this.lane);
    if (!this.running) this.draw();
  }

  // --- Control -------------------------------------------------------------------------------

  start() {
    if (this.running || this.over) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  pause() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.draw();
  }

  resume() {
    this.start();
  }

  destroy() {
    this.running = false;
    this.over = true;
    cancelAnimationFrame(this.raf);
  }

  /** One lane left (-1) or right (1). The penguin stays on the road. */
  move(dir: -1 | 1) {
    if (!this.running) return;
    this.lane = Math.max(0, Math.min(2, this.lane + dir));
  }

  get stats() {
    return { coins: this.coins, missed: this.missed, distance: Math.round(this.travelled / (this.h / 14)), seconds: this.time };
  }

  get isRunning() {
    return this.running;
  }

  // --- The loop ------------------------------------------------------------------------------

  private frame = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.update(dt);
    this.draw();
    if (this.running) this.raf = requestAnimationFrame(this.frame);
  };

  private update(dt: number) {
    if (this.crashKind) {
      // A short tumble before the result screen.
      this.hitAt += dt;
      this.floaters.forEach((f) => (f.life -= dt));
      if (this.hitAt > 0.9) {
        this.running = false;
        this.over = true;
        this.opts.events.crash(this.crashKind);
      }
      return;
    }
    this.time += dt;
    const dy = this.speed * dt;
    this.travelled += dy;
    this.scroll = (this.scroll + dy) % (this.h * 0.12);
    this.coinBudget = Math.min(8, this.coinBudget + COIN_BUDGET_PER_SECOND * dt);

    // Slide towards the chosen lane.
    const target = this.laneX(this.lane);
    const step = this.laneW * 9 * dt;
    this.x = Math.abs(target - this.x) <= step ? target : this.x + Math.sign(target - this.x) * step;

    for (const o of this.items) o.y += dy;
    for (const o of this.outlets) o.y += dy;
    for (const d of this.decor) d.y += dy;
    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= 40 * dt;
    }

    this.nextRow -= dy;
    if (this.nextRow <= 0) {
      this.spawnRow();
      this.nextRow = this.h * (0.34 + Math.random() * 0.14);
    }
    this.nextDecor -= dy;
    if (this.nextDecor <= 0) {
      this.addDecor(-this.h * 0.12);
      this.nextDecor = this.h * (0.13 + Math.random() * 0.08);
    }
    if (this.opts.outlets && this.time >= this.nextOutletAt) {
      this.spawnOutlet();
      this.nextOutletAt = this.time + 11 + Math.random() * 3;
    }

    this.collide();

    this.items = this.items.filter((o) => o.y < this.h + this.h * 0.3 && !(o.kind === 'coin' && o.taken));
    this.outlets = this.outlets.filter((o) => o.y < this.h + this.h * 0.4);
    this.decor = this.decor.filter((d) => d.y < this.h + this.h * 0.25);
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  /** The lane an outlet's mat is in, while the mat is still near the top: nothing else is put there. */
  private reservedLane(): number | null {
    const o = this.outlets.find((x) => !x.entered && !x.missed && x.y < this.h * 0.45);
    return o ? (o.side < 0 ? 0 : 2) : null;
  }

  private spawnRow() {
    const y = -this.h * 0.15;
    const reserved = this.reservedLane();
    const lanes = [0, 1, 2].filter((l) => l !== reserved);
    // One lane blocked most of the time, two later on; never all three, and the outlet lane stays clear.
    const blockCount = Math.min(lanes.length - 1, this.time > 20 && Math.random() < 0.35 ? 2 : Math.random() < 0.85 ? 1 : 0);
    const shuffled = [...lanes].sort(() => Math.random() - 0.5);
    const blocked = shuffled.slice(0, blockCount);
    for (const lane of blocked) {
      const roll = Math.random();
      const kind: ObstacleKind = roll < 0.32 ? 'rickshaw' : roll < 0.58 ? 'cng' : roll < 0.72 ? 'bus' : roll < 0.9 ? 'pothole' : 'cow';
      const h = { rickshaw: 0.12, cng: 0.11, bus: 0.24, pothole: 0.06, cow: 0.1 }[kind];
      this.items.push({ kind, lane, y: y - (kind === 'bus' ? this.h * 0.06 : 0), h, tint: Math.floor(Math.random() * RICKSHAW_TINTS.length) });
    }
    const free = [0, 1, 2].filter((l) => !blocked.includes(l));
    const count = 3 + Math.floor(Math.random() * 3);
    if (free.length && Math.random() < 0.75 && this.coinBudget >= count) {
      this.coinBudget -= count;
      const lane = free[Math.floor(Math.random() * free.length)];
      for (let i = 0; i < count; i++) this.items.push({ kind: 'coin', lane, y: y - this.h * 0.02 - i * this.h * 0.065, h: 0.05, tint: 0 });
    }
  }

  private spawnOutlet() {
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
    const names = this.opts.outletNames.length ? this.opts.outletNames : ['ChaJoy'];
    const name = names[this.outletIndex++ % names.length];
    const y = -this.h * 0.25;
    const lane = side < 0 ? 0 : 2;
    // Clear the mat's lane around it, so walking onto it is always possible.
    this.items = this.items.filter((o) => !(o.lane === lane && o.kind !== 'coin' && Math.abs(o.y - y) < this.h * 0.4));
    this.outlets.push({ side, y, name, entered: false, missed: false, announced: false });
  }

  private addDecor(y: number) {
    for (const side of [-1, 1] as const) {
      const roll = Math.random();
      const kind: Decor['kind'] = roll < 0.34 ? 'tree' : roll < 0.52 ? 'pole' : roll < 0.68 ? 'stall' : roll < 0.88 ? 'shop' : 'banner';
      // Keep the roadside free where an outlet is.
      if (this.outlets.some((o) => o.side === side && Math.abs(o.y - y) < this.h * 0.2)) continue;
      this.decor.push({ kind, side, y: y + (Math.random() - 0.5) * this.h * 0.05, tint: Math.floor(Math.random() * SHOP_TINTS.length) });
    }
  }

  private collide() {
    const py = this.penguinY;
    const pw = this.laneW * 0.42;
    const ph = this.h * 0.06;
    const currentLane = Math.round((this.x - this.side) / this.laneW - 0.5);
    for (const o of this.items) {
      const ox = this.laneX(o.lane);
      const oh = o.h * this.h;
      if (Math.abs(ox - this.x) > (o.kind === 'coin' ? this.laneW * 0.5 : this.laneW * 0.55)) continue;
      if (o.kind === 'coin') {
        if (!o.taken && Math.abs(o.y - py) < ph + oh * 0.3) {
          o.taken = true;
          this.coins += 1;
          this.opts.events.coins(this.coins);
          if (!this.opts.reducedMotion) this.floaters.push({ text: '+1', x: ox, y: o.y, life: 0.5, color: '#F5D900', size: 16 });
        }
        continue;
      }
      // Obstacles forgive a little at the edges.
      if (Math.abs(o.y - py) < oh * 0.4 + ph * 0.5 && Math.abs(ox - this.x) < this.laneW * 0.5 - pw * 0.1) {
        this.crashKind = o.kind;
        this.hitAt = 0;
        this.floaters.push({ text: '💥', x: this.x, y: py - this.h * 0.05, life: 1, color: '#fff', size: 34 });
        return;
      }
    }
    for (const o of this.outlets) {
      if (o.entered || o.missed) continue;
      const lane = o.side < 0 ? 0 : 2;
      if (!o.announced && o.y > -this.h * 0.05) {
        o.announced = true;
        this.opts.events.outletAhead(o.side < 0 ? 'left' : 'right', o.name);
      }
      const matY = o.y + this.h * 0.03;
      if (currentLane === lane && Math.abs(matY - py) < this.h * 0.05) {
        o.entered = true;
        this.running = false;
        cancelAnimationFrame(this.raf);
        this.draw();
        this.opts.events.enterOutlet(o.name);
        return;
      }
      if (matY - py > this.h * 0.06) {
        o.missed = true;
        this.missed += 1;
        this.floaters.push({ text: '−5', x: this.laneX(lane), y: py - this.h * 0.08, life: 1.1, color: '#FF5C70', size: 24 });
        this.opts.events.missOutlet(this.missed);
      }
    }
  }

  /** Shows the bonus from an ad over the penguin when the run carries on. */
  celebrate(text: string) {
    this.floaters.push({ text, x: this.x, y: this.penguinY - this.h * 0.1, life: 1.4, color: '#97C334', size: 28 });
  }

  // --- Drawing -------------------------------------------------------------------------------

  private draw() {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawGround();
    for (const d of this.decor) this.drawDecor(d);
    for (const o of this.outlets) this.drawOutlet(o);
    // Lower things are nearer: draw from the top down so they overlap correctly.
    const sorted = [...this.items].sort((a, b) => a.y - b.y);
    for (const o of sorted) if (o.kind === 'pothole') this.drawPothole(o);
    for (const o of sorted) {
      if (o.kind === 'coin') this.drawCoin(o);
      else if (o.kind !== 'pothole') this.drawObstacle(o);
    }
    this.drawPenguin();
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 2));
      ctx.font = `800 ${f.size}px ${this.opts.fonts.display}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(23,23,23,0.7)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
  }

  private drawGround() {
    const { ctx, w, h } = this;
    const s = this.side;
    // Footpaths: worn concrete tiles.
    ctx.fillStyle = '#D8CFBE';
    ctx.fillRect(0, 0, s, h);
    ctx.fillRect(w - s, 0, s, h);
    ctx.strokeStyle = 'rgba(120,105,85,0.25)';
    ctx.lineWidth = 1;
    const tile = h * 0.06;
    for (let y = (this.scroll % tile) - tile; y < h; y += tile) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s, y);
      ctx.moveTo(w - s, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Kerbs.
    ctx.fillStyle = '#9C9384';
    ctx.fillRect(s - 4, 0, 4, h);
    ctx.fillRect(w - s, 0, 4, h);
    // The road.
    ctx.fillStyle = '#3B3E44';
    ctx.fillRect(s, 0, w - 2 * s, h);
    // Yellow edge lines and white lane dashes.
    ctx.fillStyle = '#F5D900';
    ctx.fillRect(s + 5, 0, 3, h);
    ctx.fillRect(w - s - 8, 0, 3, h);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const dash = h * 0.12;
    for (let lane = 1; lane < 3; lane++) {
      const x = s + this.laneW * lane - 2;
      for (let y = this.scroll - dash; y < h; y += dash) ctx.fillRect(x, y, 4, dash * 0.5);
    }
  }

  private drawDecor(d: Decor) {
    const { ctx } = this;
    const s = this.side;
    const x = d.side < 0 ? s * 0.45 : this.w - s * 0.45;
    const y = d.y;
    switch (d.kind) {
      case 'tree': {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        circle(ctx, x + 4, y + 5, s * 0.36);
        ctx.fillStyle = '#4F8A2B';
        circle(ctx, x, y, s * 0.36);
        ctx.fillStyle = '#6FAF3A';
        circle(ctx, x - s * 0.1, y - s * 0.08, s * 0.2);
        break;
      }
      case 'pole': {
        // Dhaka's electric poles, with their tangle of wires across the footpath.
        ctx.strokeStyle = 'rgba(30,30,30,0.55)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(d.side < 0 ? 0 : this.w, y - 8 + i * 5);
          ctx.quadraticCurveTo(x, y + 6 + i * 3, d.side < 0 ? s : this.w - s, y - 4 + i * 6);
          ctx.stroke();
        }
        ctx.fillStyle = '#6B6B6B';
        circle(ctx, x, y, 5);
        ctx.fillStyle = '#8A8A8A';
        circle(ctx, x - 1, y - 1, 3);
        break;
      }
      case 'stall': {
        // A tea stall: a little roof and a kettle.
        ctx.fillStyle = SHOP_TINTS[d.tint];
        roundRect(ctx, x - s * 0.36, y - s * 0.24, s * 0.72, s * 0.48, 4);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = `700 ${Math.round(s * 0.2)}px ${this.opts.fonts.body}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.opts.lang === 'bn' ? 'চা' : 'Tea', x, y + 1);
        ctx.textBaseline = 'alphabetic';
        break;
      }
      case 'shop': {
        ctx.fillStyle = '#B9AE9B';
        ctx.fillRect(d.side < 0 ? 0 : this.w - s * 0.7, y - s * 0.5, s * 0.7, s);
        ctx.fillStyle = SHOP_TINTS[d.tint];
        for (let i = 0; i < 4; i++) ctx.fillRect(d.side < 0 ? s * 0.62 : this.w - s * 0.7, y - s * 0.5 + i * s * 0.26, s * 0.08, s * 0.16);
        break;
      }
      case 'banner': {
        // A rickshaw-art style banner.
        const colors = ['#E63946', '#F4A261', '#2A9D8F', '#F5D900'];
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = colors[(i + d.tint) % 4];
          ctx.fillRect(x - s * 0.3, y - s * 0.3 + i * s * 0.15, s * 0.6, s * 0.15);
        }
        break;
      }
    }
  }

  private drawOutlet(o: Outlet) {
    const { ctx } = this;
    const s = this.side;
    const lw = this.laneW;
    const left = o.side < 0;
    const bw = s + lw * 0.15;
    const bx = left ? 0 : this.w - bw;
    const by = o.y - this.h * 0.11;
    const bh = this.h * 0.2;
    // The shop: a lime roof with yellow and white stripes along the front.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(bx + (left ? 4 : -4), by + 6, bw, bh);
    ctx.fillStyle = '#97C334';
    roundRect(ctx, bx, by, bw, bh, 6);
    const stripeX = left ? bx + bw - lw * 0.22 : bx;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#FFFFFF' : '#F5D900';
      ctx.fillRect(stripeX, by + (bh / 8) * i, lw * 0.22, bh / 8);
    }
    // The sign on the roof.
    ctx.save();
    ctx.translate(bx + (bw - lw * 0.22) / 2 + (left ? 0 : lw * 0.22), by + bh / 2);
    ctx.fillStyle = '#171717';
    roundRect(ctx, -s * 0.46, -this.h * 0.03, s * 0.92, this.h * 0.06, 6);
    ctx.fillStyle = '#F5D900';
    ctx.font = `800 ${Math.round(Math.min(s * 0.3, 16))}px ${this.opts.fonts.display}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ChaJoy', 0, 1);
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
    // The mat across the edge lane, from the kerb, with an arrow pointing into the shop.
    if (!o.entered) {
      const my = o.y + this.h * 0.03;
      const mh = this.h * 0.07;
      const mw = lw * 0.95;
      const mx = left ? s : this.w - s - mw;
      ctx.fillStyle = o.missed ? 'rgba(151,195,52,0.35)' : '#97C334';
      roundRect(ctx, mx, my - mh / 2, mw, mh, 8);
      if (!o.missed) {
        const pulse = this.opts.reducedMotion ? 1 : 0.5 + 0.5 * Math.sin(this.time * 8);
        ctx.strokeStyle = `rgba(245,217,0,${0.45 + pulse * 0.55})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(mx + 1.5, my - mh / 2 + 1.5, mw - 3, mh - 3, 7);
        ctx.stroke();
        // An arrow towards the shop: shaft and head.
        const dir = left ? -1 : 1;
        const cx = mx + mw / 2;
        ctx.fillStyle = '#171717';
        ctx.fillRect(cx - lw * 0.18, my - mh * 0.1, lw * 0.3, mh * 0.2);
        ctx.beginPath();
        ctx.moveTo(cx + dir * lw * 0.3, my);
        ctx.lineTo(cx + dir * lw * 0.1, my - mh * 0.32);
        ctx.lineTo(cx + dir * lw * 0.1, my + mh * 0.32);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawCoin(o: Item) {
    const { ctx } = this;
    const x = this.laneX(o.lane);
    const r = Math.min(this.laneW * 0.16, this.h * 0.022);
    const spin = this.opts.reducedMotion ? 1 : Math.abs(Math.cos(this.time * 4 + o.y * 0.02));
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ellipse(ctx, x + 2, o.y + 3, r * Math.max(0.3, spin), r * 0.5);
    ctx.fillStyle = '#C99700';
    ellipse(ctx, x, o.y, r * Math.max(0.25, spin), r);
    ctx.fillStyle = '#F5D900';
    ellipse(ctx, x, o.y, r * 0.78 * Math.max(0.25, spin), r * 0.78);
    if (spin > 0.5) {
      ctx.fillStyle = '#C99700';
      ctx.font = `800 ${Math.round(r * 1.1)}px ${this.opts.fonts.display}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('৳', x, o.y + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  private drawPothole(o: Item) {
    const { ctx } = this;
    const x = this.laneX(o.lane);
    ctx.fillStyle = '#25272B';
    ellipse(ctx, x, o.y, this.laneW * 0.34, this.h * 0.03);
    ctx.fillStyle = 'rgba(120,160,200,0.35)';
    ellipse(ctx, x - this.laneW * 0.08, o.y - this.h * 0.006, this.laneW * 0.16, this.h * 0.012);
  }

  private drawObstacle(o: Item) {
    const { ctx } = this;
    const x = this.laneX(o.lane);
    const lw = this.laneW;
    const h = o.h * this.h;
    ctx.save();
    ctx.translate(x, o.y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    roundRect(ctx, -lw * 0.3 + 4, -h / 2 + 6, lw * 0.6, h, 10);
    switch (o.kind) {
      case 'rickshaw': {
        const tint = RICKSHAW_TINTS[o.tint % RICKSHAW_TINTS.length];
        // Wheels, the seat with its painted hood, and the rickshaw-wallah up front.
        ctx.fillStyle = '#222';
        roundRect(ctx, -lw * 0.3, h * 0.05, lw * 0.08, h * 0.32, 3);
        roundRect(ctx, lw * 0.22, h * 0.05, lw * 0.08, h * 0.32, 3);
        roundRect(ctx, -lw * 0.03, -h * 0.5, lw * 0.06, h * 0.18, 3);
        ctx.fillStyle = tint;
        roundRect(ctx, -lw * 0.24, -h * 0.05, lw * 0.48, h * 0.5, 12);
        ctx.fillStyle = '#F5D900';
        for (let i = 0; i < 3; i++) roundRect(ctx, -lw * 0.2, h * 0.02 + i * h * 0.13, lw * 0.4, h * 0.04, 2);
        ctx.fillStyle = '#8B5A2B';
        circle(ctx, 0, -h * 0.22, lw * 0.09);
        ctx.fillStyle = '#F1F1F1';
        roundRect(ctx, -lw * 0.1, -h * 0.17, lw * 0.2, h * 0.1, 4);
        break;
      }
      case 'cng': {
        // The green CNG auto-rickshaw, with its roof grille.
        ctx.fillStyle = '#1F7A3A';
        roundRect(ctx, -lw * 0.27, -h / 2, lw * 0.54, h, 16);
        ctx.fillStyle = '#2FA153';
        roundRect(ctx, -lw * 0.22, -h * 0.4, lw * 0.44, h * 0.7, 12);
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * lw * 0.08, -h * 0.35);
          ctx.lineTo(i * lw * 0.08, h * 0.25);
          ctx.stroke();
        }
        ctx.fillStyle = '#F5D900';
        roundRect(ctx, -lw * 0.27, h * 0.36, lw * 0.54, h * 0.08, 3);
        break;
      }
      case 'bus': {
        const tint = o.tint % 2 ? '#C0392B' : '#1D5FA8';
        ctx.fillStyle = tint;
        roundRect(ctx, -lw * 0.36, -h / 2, lw * 0.72, h, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        for (let i = 0; i < 6; i++) roundRect(ctx, -lw * 0.28, -h * 0.42 + i * h * 0.14, lw * 0.56, h * 0.09, 3);
        ctx.fillStyle = '#F5D900';
        ctx.fillRect(-lw * 0.36, h * 0.44, lw * 0.72, h * 0.04);
        break;
      }
      case 'cow': {
        ctx.fillStyle = '#F4F1EA';
        ellipse(ctx, 0, 0, lw * 0.22, h * 0.42);
        ctx.fillStyle = '#6B4A2E';
        ellipse(ctx, -lw * 0.08, -h * 0.05, lw * 0.08, h * 0.12);
        ellipse(ctx, lw * 0.09, h * 0.15, lw * 0.07, h * 0.1);
        ctx.fillStyle = '#F4F1EA';
        ellipse(ctx, 0, h * 0.5, lw * 0.12, h * 0.14);
        ctx.strokeStyle = '#D9C9A3';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-lw * 0.16, h * 0.52);
        ctx.lineTo(-lw * 0.08, h * 0.44);
        ctx.moveTo(lw * 0.16, h * 0.52);
        ctx.lineTo(lw * 0.08, h * 0.44);
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  private drawPenguin() {
    const { ctx } = this;
    const img = this.opts.penguin;
    const ph = Math.min(this.h * 0.12, this.laneW * 1.05);
    const pw = (ph * 374) / 480;
    const y = this.penguinY;
    const lean = ((this.laneX(this.lane) - this.x) / this.laneW) * -0.35;
    const t = this.time;
    const waddle = this.crashKind ? this.hitAt * 14 : this.opts.reducedMotion ? 0 : Math.sin(t * 13) * 0.12;
    const bob = this.crashKind || this.opts.reducedMotion ? 0 : Math.abs(Math.sin(t * 13)) * ph * 0.05;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(ctx, this.x, y + ph * 0.46, pw * 0.42, ph * 0.08);
    ctx.save();
    ctx.translate(this.x, y + ph * 0.45 - bob);
    ctx.rotate(waddle + lean);
    if (img.complete && img.naturalWidth) ctx.drawImage(img, -pw / 2, -ph, pw, ph);
    else {
      ctx.fillStyle = '#171717';
      ellipse(ctx, 0, -ph / 2, pw / 2, ph / 2);
    }
    ctx.restore();
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fill();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.fill();
}
