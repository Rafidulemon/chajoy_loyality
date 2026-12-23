/**
 * The game's sounds, made with the browser's own synthesiser: no files to download. They are meant to be easy on the ear:
 * soft tones from one five-note scale, so any two together still sound right, no sound for the running itself (the owner did not want one), and a limiter so that
 * nothing is ever loud. The browser only allows sound after a tap, so `unlock` is called from the Play button. The choice
 * to mute is kept on the phone.
 */
import type { CoinValue } from '@/lib/domain/game';
import type { ObstacleKind } from './models';

type Out = { ctx: BaseAudioContext; to: AudioNode; at: number };
type Tone = { f: number; to?: number; after?: number; dur: number; gain: number; type?: OscillatorType; attack?: number };
type Hiss = { f: number; to?: number; q?: number; after?: number; dur: number; gain: number; type?: BiquadFilterType };

/** One note: up quickly, then dying away. `to` slides its pitch. */
function tone({ ctx, to: out, at }: Out, { f, to, after = 0, dur, gain, type = 'sine', attack = 0.006 }: Tone) {
  const start = at + after;
  const osc = ctx.createOscillator();
  const level = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + dur);
  level.gain.setValueAtTime(0.0001, start);
  level.gain.exponentialRampToValueAtTime(gain, start + attack);
  level.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(level).connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

const HISS = new WeakMap<BaseAudioContext, AudioBuffer>();
/** A puff of filtered noise: landings, swishes and bumps. */
function hiss({ ctx, to: out, at }: Out, { f, to, q = 0.8, after = 0, dur, gain, type = 'bandpass' }: Hiss) {
  let noise = HISS.get(ctx);
  if (!noise) {
    noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    HISS.set(ctx, noise);
  }
  const start = at + after;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const level = ctx.createGain();
  source.buffer = noise;
  source.loop = true;
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(f, start);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, start + dur);
  level.gain.setValueAtTime(0.0001, start);
  level.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  level.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  source.connect(filter).connect(level).connect(out);
  source.start(start, Math.random() * 0.3);
  source.stop(start + dur + 0.02);
}

/** A small bell: a note with a little shimmer above it. */
function chime(o: Out, f: number, after: number, dur: number, gain: number) {
  tone(o, { f, after, dur, gain });
  tone(o, { f: f * 2, after, dur: dur * 0.6, gain: gain * 0.3 });
  tone(o, { f: f * 3.01, after, dur: dur * 0.3, gain: gain * 0.12 });
}

/** A wooden bar, like a marimba: warm, for the tunes. */
function bar(o: Out, f: number, after: number, dur: number, gain: number) {
  tone(o, { f, after, dur, gain, type: 'triangle' });
  tone(o, { f: f * 4, after, dur: dur * 0.18, gain: gain * 0.22 });
}

// C major pentatonic.
const [G4, C5, D5, E5, G5, A5, C6, D6, E6, G6, A6, C7] = [392, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];
const STREAK = [C6, D6, E6, G6, A6, C7];

/** Every sound. `n` is how far into a streak of coins this one is. */
export const RECIPES = {
  tick: (o) => bar(o, G5, 0, 0.16, 0.2),
  /** The run starts. */
  go: (o) => [C5, E5, G5, C6].forEach((f, i) => bar(o, f, i * 0.075, i === 3 ? 0.5 : 0.22, 0.22)),
  lane: (o) => hiss(o, { f: 800, to: 2000, q: 1.1, dur: 0.14, gain: 0.3 }),
  jump: (o) => tone(o, { f: 330, to: 740, dur: 0.17, gain: 0.13, type: 'triangle', attack: 0.012 }),
  land: (o) => {
    hiss(o, { f: 900, to: 260, dur: 0.11, gain: 0.34 });
    tone(o, { f: 230, to: 95, dur: 0.1, gain: 0.15 });
  },
  /** Coins picked up one after another climb the scale. */
  coin1: (o, n) => chime(o, STREAK[Math.min(n, STREAK.length - 1)], 0, 0.2, 0.11),
  coin5: (o) => [E6, A6].forEach((f, i) => chime(o, f, i * 0.07, 0.32, 0.14)),
  coin10: (o) => [G5, C6, E6, G6, C7].forEach((f, i) => chime(o, f, i * 0.06, i === 4 ? 0.6 : 0.26, 0.14)),
  /** An outlet is coming up. */
  outlet: (o) => [E5, G5].forEach((f, i) => chime(o, f, i * 0.13, 0.4, 0.13)),
  /** The bell over the shop door. */
  enter: (o) => [G6, E6].forEach((f, i) => chime(o, f, i * 0.2, 0.7, 0.12)),
  /** The poster was watched to the end. */
  bonus: (o) => {
    [C6, D6, E6, G6, A6, C7].forEach((f, i) => chime(o, f, i * 0.065, 0.24, 0.11));
    [C6, E6, G6].forEach((f) => chime(o, f, 0.42, 0.8, 0.08));
  },
  miss: (o) => {
    tone(o, { f: E5 / 2, dur: 0.24, gain: 0.2, type: 'triangle' });
    tone(o, { f: C5 / 2, to: 235, after: 0.2, dur: 0.38, gain: 0.2, type: 'triangle' });
  },
  /** Running into something: a soft thud and a cartoon bounce. */
  hit: (o) => {
    hiss(o, { f: 900, to: 140, type: 'lowpass', dur: 0.2, gain: 0.5 });
    tone(o, { f: 190, to: 60, dur: 0.24, gain: 0.42 });
    [0, 1, 2].forEach((i) => tone(o, { f: 250 - i * 30, to: 430 - i * 60, after: 0.12 + i * 0.13, dur: 0.14, gain: 0.13 - i * 0.03 }));
  },
  bell: (o) => [0, 1, 2, 3, 4, 5].forEach((i) => tone(o, { f: i % 2 ? 2350 : 2093, after: 0.05 + i * 0.045 + (i > 2 ? 0.09 : 0), dur: 0.16, gain: 0.055 })),
  horn: (o) => [0, 0.2].forEach((after) => [G4, 493.88].forEach((f) => tone(o, { f, after: 0.06 + after, dur: 0.17, gain: 0.09, type: 'triangle', attack: 0.02 }))),
  slide: (o) => tone(o, { f: 760, to: 170, after: 0.04, dur: 0.5, gain: 0.13, attack: 0.03 }),
  knock: (o) => [0.02, 0.13].forEach((after) => tone(o, { f: 520, to: 300, after, dur: 0.08, gain: 0.16, type: 'triangle' })),
  /** The run is over: down the scale, and home. */
  over: (o) => [G5, E5, D5, C5].forEach((f, i) => bar(o, f, i * 0.17, i === 3 ? 0.8 : 0.32, 0.2)),
  best: (o) => {
    [C5, E5, G5, C6, E6].forEach((f, i) => bar(o, f, i * 0.09, 0.3, 0.2));
    [C6, E6, G6].forEach((f) => chime(o, f, 0.48, 0.8, 0.08));
  },
  /** Enough coins for the reward. */
  reward: (o) => {
    [G4, C5, E5, G5, E5, G5, C6].forEach((f, i) => bar(o, f, i * 0.12, 0.34, 0.2));
    [C6, E6, G6, C7].forEach((f, i) => chime(o, f, 0.86 + i * 0.05, 1.1, 0.08));
  },
} satisfies Record<string, (o: Out, n: number) => void>;

export type GameSound = keyof typeof RECIPES;

/** Tunes wait for the one before to finish; how long each takes. Everything else plays at once. */
const TUNES: Partial<Record<GameSound, number>> = { over: 1.15, best: 1.2, reward: 1.9 };
const LOUDNESS = 1.6;
const KEY = 'chajoy-game-sound';

/** What each obstacle adds to the bump: a rickshaw's bell, a horn, a fall into the hole, a knock on the board. */
const BUMP: Partial<Record<ObstacleKind, GameSound>> = { rickshaw: 'bell', cng: 'horn', bus: 'horn', pothole: 'slide', barrier: 'knock' };

/** Everything goes through a limiter: many sounds at once are no louder than one. */
export function mixer(ctx: BaseAudioContext): GainNode {
  const level = ctx.createGain();
  const limit = ctx.createDynamicsCompressor();
  level.gain.value = LOUDNESS;
  limit.threshold.value = -14;
  limit.ratio.value = 12;
  limit.attack.value = 0.003;
  limit.release.value = 0.16;
  level.connect(limit).connect(ctx.destination);
  return level;
}

class GameSounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private off: boolean | null = null;
  private tunesEnd = 0;
  private streak = 0;
  private lastCoin = 0;

  get muted(): boolean {
    if (this.off === null) {
      try {
        this.off = localStorage.getItem(KEY) === 'off';
      } catch {
        this.off = false; // storage is blocked: sound on, for this visit
      }
    }
    return this.off;
  }

  setMuted(off: boolean) {
    this.off = off;
    try {
      localStorage.setItem(KEY, off ? 'off' : 'on');
    } catch {
      // Not kept for the next visit, then.
    }
    if (off) this.rest();
    else this.unlock();
  }

  /** Call from a tap: browsers keep a page silent until then. Safe to call again and again. */
  unlock() {
    if (this.muted || typeof AudioContext === 'undefined') return;
    try {
      if (!this.ctx) {
        // On an iPhone: play along with the person's own music, and respect the silent switch.
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) session.type = 'ambient';
        this.ctx = new AudioContext({ latencyHint: 'interactive' });
      }
      this.out ??= mixer(this.ctx);
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
    } catch {
      // A phone without working sound still plays the game.
    }
  }

  /** Silence at once: muted, in the background, or the game was closed. Whatever was still ringing is dropped. */
  rest() {
    this.out?.disconnect();
    this.out = null;
    this.tunesEnd = 0;
    if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => undefined);
  }

  play(sound: GameSound, n = 0) {
    const { ctx, out } = this;
    // While the browser holds sound back, sounds would pile up and all play at once later.
    if (!ctx || !out || ctx.state !== 'running' || this.muted) return;
    let at = ctx.currentTime + 0.005;
    const length = TUNES[sound];
    if (length) {
      at = Math.max(at, this.tunesEnd);
      this.tunesEnd = at + length;
    }
    RECIPES[sound]({ ctx, to: out, at }, n);
  }

  coin(value: CoinValue) {
    const now = this.ctx?.currentTime ?? 0;
    this.streak = now - this.lastCoin < 0.6 ? this.streak + 1 : 0;
    this.lastCoin = now;
    this.play(value === 10 ? 'coin10' : value === 5 ? 'coin5' : 'coin1', this.streak);
  }

  bump(kind: ObstacleKind) {
    this.play('hit');
    const extra = BUMP[kind];
    if (extra) this.play(extra);
  }
}

/** One for the whole app: a browser allows only a few audio outputs, and the tap that unlocks it is on another screen. */
export const sounds = new GameSounds();
