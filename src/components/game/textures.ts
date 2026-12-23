/**
 * The painted details of Penguin Run, drawn once into the atlas when the game opens: rickshaw art, the backs and fronts of
 * Dhaka's buses and CNGs, house fronts, shop signs and the road itself. The words on vehicles and signs are in Bangla in
 * both languages, as they are on the street.
 */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import type { CoinValue } from '@/lib/domain/game';
import { COIN_LOOK } from './coins';
import { canvas, seeded, type Atlas, type Draw, type Region } from './kit';

export type Fonts = { display: string; body: string };
/** What is written on each coin, in the customer's own digits. */
export type CoinText = Record<CoinValue, string>;

export type Art = {
  rickshawBack: Region[];
  hood: Region[];
  bus: { back: Region; front: Region; side: Region }[];
  cngBack: Region;
  cngFront: Region;
  barrier: Region;
  coin: Record<CoinValue, Region>;
  mat: Region;
  shutter: Region;
  facade: Region[];
  signs: Region[];
  menu: Region;
};

type Ctx = CanvasRenderingContext2D;

const fill = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
const round = (c: Ctx, color: string | CanvasGradient, x: number, y: number, w: number, h: number, r: number) => {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};
const dot = (c: Ctx, color: string, x: number, y: number, r: number) => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};
/** Text that is made smaller until it fits. */
function words(c: Ctx, text: string, x: number, y: number, size: number, max: number, color: string, font: string, weight = 800) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let s = size;
  do {
    c.font = `${weight} ${s}px ${font}`;
    s -= 2;
  } while (s > 8 && c.measureText(text).width > max);
  c.fillStyle = color;
  c.fillText(text, x, y);
}
/** Dust, rust and scratches: what makes a painted panel look used. */
function wear(c: Ctx, w: number, h: number, seed: number, amount = 1) {
  const rnd = seeded(seed);
  for (let i = 0; i < 26 * amount; i++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(96,62,32,0.16)' : 'rgba(30,24,18,0.12)';
    const x = rnd() * w;
    c.fillRect(x, h * (0.35 + rnd() * 0.6), 1 + rnd() * 3, h * (0.05 + rnd() * 0.3));
  }
  c.strokeStyle = 'rgba(255,255,255,0.22)';
  c.lineWidth = 1.2;
  for (let i = 0; i < 9 * amount; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (rnd() - 0.3) * w * 0.18, y + (rnd() - 0.5) * 8);
    c.stroke();
  }
  const g = c.createLinearGradient(0, h * 0.7, 0, h);
  g.addColorStop(0, 'rgba(120,98,70,0)');
  g.addColorStop(1, 'rgba(120,98,70,0.4)');
  c.fillStyle = g;
  c.fillRect(0, h * 0.7, w, h * 0.3);
}

function flower(c: Ctx, x: number, y: number, r: number, petal: string, heart: string) {
  for (let i = 0; i < 6; i++) dot(c, petal, x + Math.cos((i / 6) * Math.PI * 2) * r * 0.62, y + Math.sin((i / 6) * Math.PI * 2) * r * 0.62, r * 0.42);
  dot(c, heart, x, y, r * 0.36);
}

/** The painted tin plate on the back of every Dhaka rickshaw: a framed scene with flowers or a peacock. */
const rickshawPlate =
  (sky: string, seed: number): Draw =>
  (c, w, h) => {
    fill(c, '#B3122B', 0, 0, w, h);
    c.strokeStyle = '#FFD23F';
    c.lineWidth = 7;
    c.strokeRect(9, 9, w - 18, h - 18);
    const g = c.createLinearGradient(0, 20, 0, h - 20);
    g.addColorStop(0, sky);
    g.addColorStop(1, '#FFF1B8');
    c.fillStyle = g;
    c.fillRect(20, 20, w - 40, h - 40);
    // A river, two palms and a rising sun, with a peacock in the middle.
    dot(c, '#FF7B2E', w * 0.74, h * 0.46, h * 0.13);
    fill(c, '#2C8FC9', 20, h * 0.62, w - 40, h * 0.26);
    fill(c, '#3E9B3E', 20, h * 0.58, w - 40, h * 0.07);
    for (const x of [0.17, 0.87]) {
      fill(c, '#7A4A1F', w * x - 2, h * 0.3, 5, h * 0.32);
      c.strokeStyle = '#1E7A33';
      c.lineWidth = 5;
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.moveTo(w * x, h * 0.3);
        c.quadraticCurveTo(w * x + Math.cos(i) * 20, h * 0.18, w * x + Math.cos((i / 5) * Math.PI) * 32, h * 0.33);
        c.stroke();
      }
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 8) * Math.PI;
      c.strokeStyle = i % 2 ? '#0FA58D' : '#1C6DD0';
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(w * 0.46, h * 0.68);
      c.lineTo(w * 0.46 + Math.cos(a) * h * 0.38, h * 0.68 + Math.sin(a) * h * 0.38);
      c.stroke();
      dot(c, '#FFD23F', w * 0.46 + Math.cos(a) * h * 0.38, h * 0.68 + Math.sin(a) * h * 0.38, 6);
    }
    c.fillStyle = '#173FA0';
    c.beginPath();
    c.ellipse(w * 0.46, h * 0.68, h * 0.09, h * 0.16, 0, 0, Math.PI * 2);
    c.fill();
    dot(c, '#173FA0', w * 0.46, h * 0.47, h * 0.055);
    const rnd = seeded(seed);
    for (let i = 0; i < 7; i++) flower(c, 30 + ((w - 60) * i) / 6, h * 0.87, 13 + rnd() * 3, i % 2 ? '#FF4F81' : '#FFFFFF', '#FFD23F');
    wear(c, w, h, seed, 0.5);
  };

const hoodCloth =
  (base: string, a: string, b: string, seed: number): Draw =>
  (c, w, h) => {
    fill(c, base, 0, 0, w, h);
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const y = (h / rows) * (r + 0.5);
      fill(c, r % 2 ? a : b, 0, (h / rows) * r, w, 5);
      for (let i = 0; i < 7; i++) {
        const x = (w / 7) * (i + 0.5);
        if ((i + r) % 2) flower(c, x, y, h * 0.06, a, b);
        else {
          c.save();
          c.translate(x, y);
          c.rotate(Math.PI / 4);
          fill(c, b, -h * 0.032, -h * 0.032, h * 0.064, h * 0.064);
          c.restore();
        }
      }
    }
    for (const y of [0, h - 12]) {
      fill(c, '#FFD23F', 0, y, w, 12);
      for (let x = 6; x < w; x += 14) dot(c, '#D01F3C', x, y + 6, 4);
    }
    wear(c, w, h, seed, 0.5);
  };

/** Series 00 is never issued, so no plate here belongs to a real vehicle. */
const PLATE = 'ঢাকা মেট্রো';

type BusPaint = { body: string; band: string; name: string; route: string };

const busBack =
  (p: BusPaint, f: Fonts, seed: number): Draw =>
  (c, w, h) => {
    fill(c, p.body, 0, 0, w, h);
    fill(c, p.band, 0, h * 0.48, w, h * 0.13);
    // Rear window with the sky in it, a cracked corner and the hand-painted name above.
    round(c, '#15181C', w * 0.12, h * 0.15, w * 0.76, h * 0.3, 14);
    const g = c.createLinearGradient(0, h * 0.15, w * 0.5, h * 0.45);
    g.addColorStop(0, '#7E98AB');
    g.addColorStop(0.5, '#3C4C5A');
    g.addColorStop(1, '#222B33');
    round(c, g, w * 0.145, h * 0.17, w * 0.71, h * 0.26, 10);
    fill(c, '#15181C', w * 0.49, h * 0.17, w * 0.02, h * 0.26);
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.moveTo(w * 0.8, h * 0.4);
      c.lineTo(w * (0.68 + i * 0.045), h * (0.24 + (i % 2) * 0.06));
      c.stroke();
    }
    words(c, p.name, w / 2, h * 0.08, h * 0.1, w * 0.8, '#FFFFFF', f.display);
    words(c, '১০০ হাত দূরে থাকুন', w / 2, h * 0.548, h * 0.082, w * 0.86, '#171717', f.display);
    // Engine grille, number plate, lamps.
    round(c, '#22262B', w * 0.2, h * 0.65, w * 0.6, h * 0.15, 8);
    for (let i = 0; i < 6; i++) fill(c, '#4B525A', w * 0.22, h * (0.667 + i * 0.021), w * 0.56, h * 0.008);
    round(c, '#0E6B3A', w * 0.31, h * 0.835, w * 0.38, h * 0.1, 5);
    words(c, `${PLATE}-ব`, w / 2, h * 0.862, h * 0.04, w * 0.34, '#fff', f.body, 700);
    words(c, '০০-১২৩৪', w / 2, h * 0.908, h * 0.05, w * 0.34, '#fff', f.body, 700);
    for (const x of [0.03, 0.84]) {
      round(c, '#2A0C0C', w * x, h * 0.64, w * 0.13, h * 0.22, 8);
      round(c, '#FF2D2D', w * (x + 0.015), h * 0.652, w * 0.1, h * 0.085, 6);
      round(c, '#FF9D1E', w * (x + 0.015), h * 0.745, w * 0.1, h * 0.05, 6);
      round(c, '#F3F3F3', w * (x + 0.015), h * 0.803, w * 0.1, h * 0.045, 6);
    }
    wear(c, w, h, seed, 1.6);
  };

const busFront =
  (p: BusPaint, f: Fonts, seed: number): Draw =>
  (c, w, h) => {
    fill(c, p.body, 0, 0, w, h);
    round(c, '#141414', w * 0.08, h * 0.03, w * 0.84, h * 0.12, 8);
    words(c, p.route, w / 2, h * 0.093, h * 0.085, w * 0.78, '#FFD23F', f.display);
    round(c, '#15181C', w * 0.05, h * 0.18, w * 0.9, h * 0.35, 16);
    const g = c.createLinearGradient(0, h * 0.18, w * 0.6, h * 0.53);
    g.addColorStop(0, '#A9C3D3');
    g.addColorStop(0.45, '#4D6373');
    g.addColorStop(1, '#26323B');
    round(c, g, w * 0.075, h * 0.2, w * 0.85, h * 0.31, 12);
    fill(c, '#15181C', w * 0.49, h * 0.2, w * 0.02, h * 0.31);
    c.strokeStyle = '#0B0D0F';
    c.lineWidth = 5;
    for (const x of [0.2, 0.62]) {
      c.beginPath();
      c.moveTo(w * x, h * 0.52);
      c.lineTo(w * (x + 0.18), h * 0.36);
      c.stroke();
    }
    fill(c, p.band, 0, h * 0.56, w, h * 0.11);
    words(c, p.name, w / 2, h * 0.618, h * 0.085, w * 0.6, '#171717', f.display);
    round(c, '#1B1E22', w * 0.26, h * 0.7, w * 0.48, h * 0.13, 8);
    for (let i = 0; i < 5; i++) fill(c, '#79828B', w * 0.28, h * (0.715 + i * 0.022), w * 0.44, h * 0.007);
    for (const x of [0.13, 0.87]) {
      dot(c, '#1B1E22', w * x, h * 0.765, w * 0.085);
      dot(c, '#FFFBE6', w * x, h * 0.765, w * 0.066);
      dot(c, '#FFE99A', w * x, h * 0.765, w * 0.035);
    }
    round(c, '#0E6B3A', w * 0.33, h * 0.87, w * 0.34, h * 0.08, 5);
    words(c, `${PLATE}-ব ০০-১২৩৪`, w / 2, h * 0.912, h * 0.04, w * 0.31, '#fff', f.body, 700);
    wear(c, w, h, seed, 1.2);
  };

const busSide =
  (p: BusPaint, f: Fonts, seed: number): Draw =>
  (c, w, h) => {
    fill(c, p.body, 0, 0, w, h);
    fill(c, p.band, 0, h * 0.53, w, h * 0.12);
    const rnd = seeded(seed);
    const count = 8;
    for (let i = 0; i < count; i++) {
      const x = w * 0.03 + (w * 0.94 * i) / count;
      const ww = (w * 0.94) / count - 9;
      round(c, '#15181C', x, h * 0.13, ww, h * 0.34, 7);
      const g = c.createLinearGradient(x, h * 0.13, x + ww, h * 0.47);
      g.addColorStop(0, '#8FA9BA');
      g.addColorStop(1, '#2A353E');
      round(c, g, x + 4, h * 0.15, ww - 8, h * 0.3, 5);
      // Somebody sits by most windows.
      if (rnd() < 0.7) {
        dot(c, '#2A1B12', x + ww * (0.35 + rnd() * 0.3), h * 0.33, h * 0.055);
        round(c, ['#D9503F', '#EDE7D9', '#3F7FBF', '#E2B33C'][Math.floor(rnd() * 4)], x + ww * 0.24, h * 0.385, ww * 0.5, h * 0.065, 6);
      }
      fill(c, '#C9D2D8', x + 4, h * 0.29, ww - 8, 3);
    }
    words(c, `${p.name}  •  ${p.route}`, w / 2, h * 0.595, h * 0.09, w * 0.9, '#171717', f.display);
    wear(c, w, h, seed, 2.4);
  };

const cngBack =
  (f: Fonts): Draw =>
  (c, w, h) => {
    fill(c, '#1E7B3C', 0, 0, w, h);
    round(c, '#16602E', w * 0.06, h * 0.05, w * 0.88, h * 0.5, 12);
    for (let i = 0; i < 9; i++) round(c, '#0C3A1B', w * 0.14, h * (0.1 + i * 0.045), w * 0.72, h * 0.022, 4);
    words(c, 'CNG', w * 0.5, h * 0.64, h * 0.13, w * 0.4, '#FFFFFF', f.display);
    round(c, '#0E6B3A', w * 0.27, h * 0.74, w * 0.46, h * 0.2, 5);
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.strokeRect(w * 0.285, h * 0.755, w * 0.43, h * 0.17);
    words(c, `${PLATE}-থ`, w / 2, h * 0.8, h * 0.075, w * 0.4, '#fff', f.body, 700);
    words(c, '০০-৫৬৭৮', w / 2, h * 0.878, h * 0.09, w * 0.4, '#fff', f.body, 700);
    wear(c, w, h, 9, 1);
  };

const cngFront =
  (f: Fonts): Draw =>
  (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w * 0.7, h);
    g.addColorStop(0, '#C6DBE6');
    g.addColorStop(0.5, '#5B7282');
    g.addColorStop(1, '#2B3840');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#1B1B1B';
    c.lineWidth = 12;
    c.strokeRect(0, 0, w, h);
    // The driver behind the glass.
    round(c, '#3A6FA8', w * 0.32, h * 0.66, w * 0.36, h * 0.4, 18);
    dot(c, '#7B4A2B', w * 0.5, h * 0.5, h * 0.17);
    c.fillStyle = '#1A120D';
    c.beginPath();
    c.arc(w * 0.5, h * 0.46, h * 0.175, Math.PI, 0);
    c.fill();
    words(c, 'ধীরে চলুন', w / 2, h * 0.12, h * 0.13, w * 0.8, '#FFD23F', f.display);
    c.strokeStyle = '#111';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(w * 0.5, h * 0.98);
    c.lineTo(w * 0.78, h * 0.42);
    c.stroke();
  };

const barrierBoard =
  (f: Fonts): Draw =>
  (c, w, h) => {
    fill(c, '#F7F4EC', 0, 0, w, h);
    c.fillStyle = '#D9252B';
    for (let x = -h; x < w + h; x += h * 0.9) {
      c.beginPath();
      c.moveTo(x, h);
      c.lineTo(x + h * 0.45, h);
      c.lineTo(x + h * 1.45, 0);
      c.lineTo(x + h, 0);
      c.fill();
    }
    round(c, '#F5D900', w * 0.26, h * 0.16, w * 0.48, h * 0.68, 8);
    words(c, 'রাস্তার কাজ চলছে', w / 2, h * 0.52, h * 0.44, w * 0.44, '#171717', f.display);
    wear(c, w, h, 21, 1.2);
  };

const coinFace =
  (f: Fonts, text: string, value: CoinValue): Draw =>
  (c, w, h) => {
    const look = COIN_LOOK[value];
    const g = c.createRadialGradient(w * 0.4, h * 0.35, w * 0.05, w / 2, h / 2, w * 0.6);
    g.addColorStop(0, look.light);
    g.addColorStop(0.55, look.face);
    g.addColorStop(1, look.deep);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = look.deep;
    c.lineWidth = w * 0.035;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.39, 0, Math.PI * 2);
    c.stroke();
    // The taka sign is raised in gold; a number is dark on light, to be read from far off.
    const [size, room] = value === 1 ? [0.62, w] : [0.72, w * 0.7];
    words(c, text, w / 2 + 2, h * 0.55 + 3, h * size, room, value === 1 ? look.ink : look.light, f.display);
    words(c, text, w / 2, h * 0.55, h * size, room, value === 1 ? '#FFF6C2' : look.ink, f.display);
  };

const limeMat: Draw = (c, w, h) => {
  fill(c, '#F5D900', 0, 0, w, h);
  round(c, '#97C334', 12, 12, w - 24, h - 24, 16);
  c.strokeStyle = 'rgba(23,23,23,0.16)';
  c.lineWidth = 3;
  for (let y = 26; y < h - 14; y += 11) {
    c.beginPath();
    c.moveTo(18, y);
    c.lineTo(w - 18, y);
    c.stroke();
  }
  // Points along the picture's +x, which is turned towards the shop.
  c.fillStyle = '#171717';
  c.beginPath();
  c.moveTo(w * 0.8, h * 0.5);
  c.lineTo(w * 0.55, h * 0.2);
  c.lineTo(w * 0.55, h * 0.39);
  c.lineTo(w * 0.22, h * 0.39);
  c.lineTo(w * 0.22, h * 0.61);
  c.lineTo(w * 0.55, h * 0.61);
  c.lineTo(w * 0.55, h * 0.8);
  c.fill();
};

const shutter: Draw = (c, w, h) => {
  for (let y = 0; y < h; y += 9) {
    fill(c, '#8D979E', 0, y, w, 9);
    fill(c, '#B4BDC3', 0, y, w, 3);
    fill(c, '#616A70', 0, y + 7, w, 2);
  }
  wear(c, w, h, 5, 2);
};

/** A house front: windows with grilles and sunshades, air conditioners, and years of rain down the paint. */
const facade =
  (wall: string, trim: string, seed: number, floors = 4, cols = 3): Draw =>
  (c, w, h) => {
    const rnd = seeded(seed);
    fill(c, wall, 0, 0, w, h);
    const fh = h / floors;
    const cw = w / cols;
    for (let y = 0; y < floors; y++) {
      fill(c, trim, 0, y * fh, w, fh * 0.07);
      fill(c, 'rgba(0,0,0,0.18)', 0, y * fh + fh * 0.07, w, fh * 0.035);
      for (let x = 0; x < cols; x++) {
        const ww = cw * 0.56;
        const wh = fh * 0.5;
        const wx = x * cw + (cw - ww) / 2;
        const wy = y * fh + fh * 0.27;
        fill(c, 'rgba(0,0,0,0.22)', wx - 5, wy - fh * 0.045, ww + 16, fh * 0.11);
        fill(c, trim, wx - 9, wy - fh * 0.075, ww + 18, fh * 0.065);
        fill(c, '#EFE9DC', wx - 4, wy, ww + 8, wh + 4);
        const lit = rnd() < 0.22;
        const g = c.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, lit ? '#FFE7A8' : '#7993A3');
        g.addColorStop(1, lit ? '#D9A951' : '#26343E');
        c.fillStyle = g;
        c.fillRect(wx, wy, ww, wh);
        if (rnd() < 0.5) fill(c, ['rgba(214,84,70,0.75)', 'rgba(235,196,90,0.75)', 'rgba(74,140,150,0.75)'][Math.floor(rnd() * 3)], wx, wy, ww * 0.34, wh);
        c.strokeStyle = 'rgba(24,24,24,0.75)';
        c.lineWidth = 1.6;
        for (let i = 1; i < 6; i++) {
          c.beginPath();
          c.moveTo(wx + (ww * i) / 6, wy);
          c.lineTo(wx + (ww * i) / 6, wy + wh);
          c.stroke();
        }
        for (let i = 1; i < 4; i++) {
          c.beginPath();
          c.moveTo(wx, wy + (wh * i) / 4);
          c.lineTo(wx + ww, wy + (wh * i) / 4);
          c.stroke();
        }
        if (rnd() < 0.32) {
          const ax = wx + ww + 3;
          round(c, '#E9ECEE', ax, wy + wh * 0.5, cw * 0.17, fh * 0.17, 3);
          dot(c, '#7D868C', ax + cw * 0.085, wy + wh * 0.5 + fh * 0.085, fh * 0.055);
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      c.fillStyle = `rgba(52,46,36,${0.04 + rnd() * 0.09})`;
      c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 9, h * (0.05 + rnd() * 0.25));
    }
  };

const signboard =
  (text: string, sub: string, bg: string, fg: string, f: Fonts): Draw =>
  (c, w, h) => {
    fill(c, bg, 0, 0, w, h);
    fill(c, 'rgba(255,255,255,0.16)', 0, 0, w, h * 0.3);
    c.strokeStyle = fg;
    c.lineWidth = 4;
    c.strokeRect(5, 5, w - 10, h - 10);
    words(c, text, w / 2, h * 0.42, h * 0.52, w * 0.88, fg, f.display);
    words(c, sub, w / 2, h * 0.8, h * 0.2, w * 0.8, fg, f.body, 600);
  };

const menuBoard =
  (f: Fonts): Draw =>
  (c, w, h) => {
    fill(c, '#171717', 0, 0, w, h);
    c.strokeStyle = '#97C334';
    c.lineWidth = 7;
    c.strokeRect(5, 5, w - 10, h - 10);
    words(c, 'মেনু', w / 2, h * 0.12, h * 0.13, w * 0.8, '#F5D900', f.display);
    const cones = ['#FF8A9A', '#C5E47D', '#FFF3D6', '#8A5A3B', '#F5D900', '#B79BE0'];
    cones.forEach((color, i) => {
      const x = w * (0.22 + (i % 3) * 0.28);
      const y = h * (0.36 + Math.floor(i / 3) * 0.34);
      c.fillStyle = '#E0A458';
      c.beginPath();
      c.moveTo(x - 17, y + 4);
      c.lineTo(x + 17, y + 4);
      c.lineTo(x, y + 48);
      c.fill();
      dot(c, color, x, y - 6, 20);
      dot(c, 'rgba(255,255,255,0.5)', x - 6, y - 13, 5);
    });
  };

export function paintAtlas(atlas: Atlas, f: Fonts, coinText: CoinText): Art {
  const buses: BusPaint[] = [
    { body: '#C7352C', band: '#F3E9D2', name: 'সোনার বাংলা', route: 'মিরপুর – গুলিস্তান' },
    { body: '#1F66A8', band: '#F5C63A', name: 'পদ্মা এক্সপ্রেস', route: 'উত্তরা – মতিঝিল' },
  ];
  // The atlas fills row by row, so things of a similar height go in together. The order matters: another one may not fit.
  const sides = buses.map((p, i) => atlas.add(900, 330, busSide(p, f, 40 + i)));
  const ends = buses.map((p, i) => ({ back: atlas.add(360, 420, busBack(p, f, 50 + i)), front: atlas.add(360, 420, busFront(p, f, 60 + i)) }));
  const mat = atlas.add(300, 220, limeMat);
  const menu = atlas.add(220, 300, menuBoard(f));
  const houses: [string, string][] = [['#E8B796', '#C98B66'], ['#9CC4BE', '#6F9C96'], ['#EBD9A0', '#C8A95E'], ['#D9A0A0', '#B56F72'], ['#C9CDD2', '#8E969E']];
  const fronts = houses.map(([wall, trim], i) => atlas.add(330, 520, facade(wall, trim, 71 + i)));
  const metal = atlas.add(260, 200, shutter);
  const plates = [atlas.add(330, 170, rickshawPlate('#67C7F2', 81)), atlas.add(330, 170, rickshawPlate('#FFB3C7', 82))];
  const hoods = [
    atlas.add(330, 250, hoodCloth('#C81E3C', '#FFD23F', '#FFFFFF', 91)),
    atlas.add(330, 250, hoodCloth('#1459A8', '#FF8A3D', '#FFE36E', 92)),
    atlas.add(330, 250, hoodCloth('#0E8A6A', '#FFD23F', '#FF6F91', 93)),
  ];
  const tail = atlas.add(260, 200, cngBack(f));
  const glass = atlas.add(260, 170, cngFront(f));
  const board = atlas.add(520, 110, barrierBoard(f));
  const face = (value: CoinValue) => atlas.add(128, 128, coinFace(f, coinText[value], value));
  const coins = { 1: face(1), 5: face(5), 10: face(10) };
  const shops = [
    ['ভাই ভাই স্টোর', 'মুদি ও মনোহারি', '#B3202C', '#FFE36E'],
    ['জনতা ফার্মেসি', '২৪ ঘণ্টা খোলা', '#0B7A4B', '#FFFFFF'],
    ['নিউ ঢাকা হোটেল', 'ভাত • বিরিয়ানি • চা', '#F2B51D', '#7A1010'],
    ['ঢাকা টেলিকম', 'মোবাইল রিচার্জ', '#5B2A86', '#FFFFFF'],
    ['বইঘর লাইব্রেরি', 'বই • খাতা • কলম', '#15508F', '#FFFFFF'],
    ['নিউ ফ্যাশন টেইলার্স', 'শার্ট • পাঞ্জাবি', '#111827', '#F9A8D4'],
  ].map(([a, b, bg, fg]) => atlas.add(420, 96, signboard(a, b, bg, fg, f)));
  return {
    bus: sides.map((side, i) => ({ side, ...ends[i] })),
    facade: fronts,
    rickshawBack: plates,
    hood: hoods,
    cngBack: tail,
    cngFront: glass,
    barrier: board,
    coin: coins,
    mat,
    shutter: metal,
    menu,
    signs: shops,
  };
}

// ---------------------------------------------------------------------------------------------
// Pictures that repeat or fill the screen, so they cannot live in the atlas
// ---------------------------------------------------------------------------------------------

/** One stretch of road, `ROAD_TILE` metres long: patched asphalt with lane dashes and yellow edge lines. */
export const ROAD_TILE = 12;
export function roadTexture(roadWidth: number, laneWidth: number): CanvasTexture {
  const [el, c] = canvas(512, 768);
  const [w, h] = [el.width, el.height];
  const px = w / roadWidth;
  const rnd = seeded(7);
  fill(c, '#6A6D73', 0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    const v = rnd();
    c.fillStyle = v < 0.45 ? 'rgba(40,42,46,0.22)' : v < 0.85 ? 'rgba(168,170,174,0.16)' : 'rgba(214,206,190,0.16)';
    const s = 1 + rnd() * 2.2;
    c.fillRect(rnd() * w, rnd() * h, s, s);
  }
  // Darker wheel tracks, tar patches and cracks.
  for (let lane = 0; lane < 3; lane++) {
    const x = w / 2 + (lane - 1) * laneWidth * px;
    for (const dx of [-0.55, 0.55]) {
      const g = c.createLinearGradient(x + (dx - 0.3) * px, 0, x + (dx + 0.3) * px, 0);
      g.addColorStop(0, 'rgba(38,40,44,0)');
      g.addColorStop(0.5, 'rgba(38,40,44,0.2)');
      g.addColorStop(1, 'rgba(38,40,44,0)');
      c.fillStyle = g;
      c.fillRect(x + (dx - 0.3) * px, 0, 0.6 * px, h);
    }
  }
  round(c, 'rgba(46,48,53,0.6)', w * 0.18, h * 0.14, 88, 120, 10);
  round(c, 'rgba(46,48,53,0.5)', w * 0.62, h * 0.6, 120, 74, 12);
  c.strokeStyle = 'rgba(28,29,32,0.65)';
  c.lineWidth = 1.8;
  for (let i = 0; i < 9; i++) {
    let x = rnd() * w;
    let y = 60 + rnd() * (h - 160);
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x += (rnd() - 0.5) * 38;
      y += rnd() * 16;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  dot(c, '#4A4D52', w * 0.5, h * 0.86, 21);
  dot(c, '#5C6066', w * 0.5, h * 0.86, 17);
  // Two dashes per tile, worn by traffic.
  for (const lane of [-0.5, 0.5]) {
    const x = w / 2 + lane * laneWidth * px;
    for (const y of [0.1, 0.6]) {
      fill(c, '#F1EFE6', x - 4.5, h * y, 9, h * 0.25);
      for (let k = 0; k < 26; k++) fill(c, 'rgba(106,109,115,0.7)', x - 4.5 + rnd() * 8, h * y + rnd() * h * 0.25, 1 + rnd() * 3, 1 + rnd() * 5);
    }
  }
  for (const side of [-1, 1]) fill(c, '#E9C40F', w / 2 + side * (laneWidth * 1.5 + 0.02) * px - 3.5, 0, 7, h);
  return tiled(el);
}

/** The footpath: concrete tiles, some cracked, some stained. */
export function pathTexture(): CanvasTexture {
  const [el, c] = canvas(256, 256);
  const rnd = seeded(17);
  fill(c, '#B9AE9C', 0, 0, 256, 256);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 176 + Math.floor(rnd() * 26);
      fill(c, `rgb(${v + 12},${v},${v - 18})`, x * 64 + 2, y * 64 + 2, 60, 60);
      if ((x + y) % 2) fill(c, 'rgba(196,92,66,0.28)', x * 64 + 2, y * 64 + 2, 60, 60);
    }
  }
  for (let i = 0; i < 1400; i++) fill(c, rnd() < 0.5 ? 'rgba(80,66,48,0.14)' : 'rgba(255,255,255,0.1)', rnd() * 256, rnd() * 256, 2, 2);
  return tiled(el);
}

/** Kerbs painted black and white, as the city does before every festival. */
export function kerbTexture(): CanvasTexture {
  const [el, c] = canvas(16, 128);
  fill(c, '#ECE8DC', 0, 0, 16, 128);
  fill(c, '#2B2B2B', 0, 0, 16, 64);
  return tiled(el);
}

function tiled(el: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export const HAZE = '#DDE9EE';
/** A warm, hazy morning with a far skyline: the backdrop behind the road. `horizon` is how far down the picture it sits. */
export function skyTexture(horizon: number): CanvasTexture {
  const [el, c] = canvas(512, 1024);
  const [w, h] = [el.width, el.height];
  const y = h * horizon;
  const g = c.createLinearGradient(0, 0, 0, y);
  g.addColorStop(0, '#4FA9E2');
  g.addColorStop(0.55, '#A5D6EF');
  g.addColorStop(1, HAZE);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  fill(c, HAZE, 0, y, w, h - y);
  const sun = c.createRadialGradient(w * 0.76, y * 0.42, 6, w * 0.76, y * 0.42, 190);
  sun.addColorStop(0, 'rgba(255,250,220,1)');
  sun.addColorStop(0.16, 'rgba(255,241,186,0.75)');
  sun.addColorStop(1, 'rgba(255,241,186,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  const rnd = seeded(31);
  for (let i = 0; i < 6; i++) {
    const cx = rnd() * w;
    const cy = y * (0.15 + rnd() * 0.55);
    for (let k = 0; k < 8; k++) dot(c, 'rgba(255,255,255,0.32)', cx + (k - 4) * 17, cy + (rnd() - 0.5) * 13, 11 + rnd() * 15);
  }
  let x = 0;
  while (x < w) {
    const bw = 16 + rnd() * 34;
    const bh = 14 + rnd() * 74;
    fill(c, 'rgba(142,170,186,0.55)', x, y - bh, bw, bh + 8);
    x += bw + rnd() * 7;
  }
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  return t;
}
