'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Pause, Play, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import { PenguinLoader } from '@/components/penguin-loader';
import { PosterAd } from '@/components/poster-ad';
import { Button } from '@/components/ui';
import { useBranches } from '@/lib/api/branches';
import { gameApi } from '@/lib/api/game';
import { errorText } from '@/lib/api/messages';
import { isApiError } from '@/lib/api/client';
import type { AdStartDto, GameStateDto, RunResultDto } from '@/lib/contracts/game';
import { rewardProgress, type CoinValue } from '@/lib/domain/game';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { COIN_LOOK } from './coins';
import { sounds } from './sounds';
// Only the types: the engine and its 3D library load when a run opens, so the card page does not carry them.
import type { ObstacleKind, RunnerEngine } from './engine';

const t = (bn: string, en: string): Text => ({ bn, en });

const CRASH: Record<ObstacleKind | 'quit', Text> = {
  rickshaw: t('উফ! রিকশার সাথে ধাক্কা!', 'Oops! You bumped into a rickshaw!'),
  cng: t('উফ! সিএনজির সাথে ধাক্কা!', 'Oops! You bumped into a CNG!'),
  bus: t('উফ! বাসের সামনে পড়ে গেছেন!', 'Oops! A bus got in the way!'),
  pothole: t('উফ! গর্তে পড়ে গেছেন!', 'Oops! You fell into a pothole!'),
  cow: t('উফ! রাস্তায় গরু!', 'Oops! A cow on the road!'),
  person: t('উফ! রাস্তা পার হওয়া মানুষের সাথে ধাক্কা!', 'Oops! You bumped into someone crossing the road!'),
  barrier: t('উফ! রাস্তার কাজের বোর্ডে ধাক্কা!', 'Oops! You ran into the road works!'),
  quit: t('রান শেষ', 'Run ended'),
};

const NO_3D = t('এই ব্রাউজারে গেমটি চালানো গেল না। ব্রাউজার আপডেট করুন বা অন্য ফোনে চেষ্টা করুন।', 'The game could not start in this browser. Update it, or try another phone.');

type Phase = 'loading' | 'countdown' | 'playing' | 'paused' | 'confirm-quit' | 'ad' | 'finishing' | 'result' | 'error';

/**
 * One run of Penguin Run, full screen: asks the server for a run, plays it on the canvas, opens a poster ad when the
 * penguin walks into an outlet, and sends the run's coins and distance when it ends. "Play again" starts a fresh run in place.
 */
export function PenguinRun({ state, onClose }: { state: GameStateDto; onClose: () => void }) {
  const [round, setRound] = useState(0);
  useEffect(() => {
    // The page behind must not scroll while the game has the screen.
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sounds.unlock();
    return () => {
      document.body.style.overflow = before;
      sounds.rest();
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="Penguin Run" onPointerUpCapture={() => sounds.unlock()} onClickCapture={() => sounds.unlock()} className="fixed inset-0 z-[60] flex justify-center bg-[#171717]">
      <Run key={round} state={state} onClose={onClose} onAgain={() => setRound((r) => r + 1)} />
    </div>
  );
}

function Run({ state, onClose, onAgain }: { state: GameStateDto; onClose: () => void; onAgain: () => void }) {
  const { tx, l, n } = useI18n();
  const { branches } = useBranches();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<RunnerEngine | null>(null);
  const runIdRef = useRef<string | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const phaseRef = useRef<Phase>('loading');
  const [count, setCount] = useState(3);
  const [coins, setCoins] = useState(0);
  const [missed, setMissed] = useState(0);
  const [adCoins, setAdCoins] = useState(0);
  const [banner, setBanner] = useState<Text | null>(null);
  const [outlet, setOutlet] = useState('');
  const [crash, setCrash] = useState<ObstacleKind | 'quit'>('quit');
  const [result, setResult] = useState<RunResultDto | null>(null);
  const [error, setError] = useState<Text | null>(null);
  const [muted, setMuted] = useState(sounds.muted);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const say = useCallback((text: Text, ms = 2600) => {
    setBanner(text);
    clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), ms);
  }, []);

  /** 3, 2, 1, run: before the first stretch and after every stop. */
  const countIn = useCallback(() => {
    go('countdown');
    setCount(3);
    sounds.play('tick');
    let left = 3;
    const id = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(id);
        go('playing');
        sounds.play('go');
        engineRef.current?.resume();
      } else {
        setCount(left);
        sounds.play('tick');
      }
    }, 650);
  }, [go]);

  const showResult = useCallback(
    (r: RunResultDto) => {
      setResult(r);
      if (hasReached(r, state)) sounds.play('reward');
      else if (r.newBest && r.distance > 0) sounds.play('best');
      go('result');
    },
    [go, state],
  );

  const finish = useCallback(
    async (kind: ObstacleKind | 'quit') => {
      const engine = engineRef.current;
      const runId = runIdRef.current;
      if (!engine || !runId) return;
      engine.stop();
      setCrash(kind);
      sounds.play('over');
      go('finishing');
      setError(null);
      try {
        const s = engine.stats;
        showResult(await gameApi.finish(runId, { coins: s.coins, missed: s.missed, distance: s.distance }));
      } catch (e) {
        setError(errorText(e));
        go('error');
      }
    },
    [go, showResult],
  );

  // Start a run on the server, then build the road.
  const names = branches.map((b) => l(b.name));
  const namesRef = useRef(names);
  namesRef.current = names;
  // One request per run, even when React mounts the effect twice in development.
  const startRef = useRef<ReturnType<typeof gameApi.start> | null>(null);
  useEffect(() => {
    let cancelled = false;
    const penguin = new Image();
    penguin.src = '/brand/chajoy-penguin.png';
    (async () => {
      try {
        startRef.current ??= gameApi.start();
        const root = getComputedStyle(document.documentElement);
        const fonts = { display: root.getPropertyValue('--font-baloo') || 'sans-serif', body: root.getPropertyValue('--font-hind') || 'sans-serif' };
        const [{ RunnerEngine: Engine }, run] = await Promise.all([
          import('./engine'),
          startRef.current,
          // The signs on the street are painted once, so their letters and the penguin have to be here first.
          ...[fonts.display, fonts.body].map((f) => document.fonts.load(`700 40px ${f}`, 'ঢাকাAa৳').catch(() => [])),
          penguin.decode().catch(() => undefined),
        ]);
        if (cancelled || !canvasRef.current) return;
        runIdRef.current = run.runId;
        const options: ConstructorParameters<typeof Engine>[1] = {
          penguin,
          outlets: state.adsAvailable,
          outletNames: [...namesRef.current].sort(() => Math.random() - 0.5),
          missPenalty: state.missPenalty,
          missText: state.missPenalty > 0 ? `−${n(state.missPenalty)}` : '',
          coinText: { 1: '৳', 5: n(5), 10: n(10) },
          fonts,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          events: {
            coins: setCoins,
            coin: (value) => sounds.coin(value),
            moved: (how) => sounds.play(how),
            hit: (kind) => sounds.bump(kind),
            outletAhead: (side, name) => {
              sounds.play('outlet');
              say(side === 'left' ? t(`বাঁ দিকে ChaJoy ${name}: সবুজ ম্যাটে পা দিন!`, `ChaJoy ${name} on the left: step on the lime mat!`) : t(`ডান দিকে ChaJoy ${name}: সবুজ ম্যাটে পা দিন!`, `ChaJoy ${name} on the right: step on the lime mat!`));
            },
            enterOutlet: (name) => {
              setOutlet(name);
              sounds.play('enter');
              go('ad');
            },
            missOutlet: (m) => {
              setMissed(m);
              if (state.missPenalty === 0) return;
              sounds.play('miss');
              say(t(`ChaJoy মিস! −${n(state.missPenalty)} কয়েন`, `Missed ChaJoy! −${n(state.missPenalty)} coins`), 2000);
            },
            crash: (kind) => void finish(kind),
          },
        };
        try {
          engineRef.current = new Engine(canvasRef.current, options);
        } catch {
          // No WebGL: an old browser, or one with graphics switched off.
          setError(NO_3D);
          go('error');
          return;
        }
        countIn();
      } catch (e) {
        if (cancelled) return;
        setError(errorText(e));
        go('error');
      }
    })();
    return () => {
      cancelled = true;
      engineRef.current?.destroy();
      clearTimeout(bannerTimer.current);
    };
    // One run per mount: "Play again" remounts this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the canvas sharp when the window changes size.
  useEffect(() => {
    const onResize = () => engineRef.current?.resize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const pause = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    engineRef.current?.pause();
    go('paused');
  }, [go]);

  const toggleSound = useCallback(() => {
    const off = !sounds.muted;
    sounds.setMuted(off);
    setMuted(off);
  }, []);

  // Stop when the app goes to the background, and listen to the keyboard.
  useEffect(() => {
    const onHidden = () => {
      if (!document.hidden) return;
      pause();
      sounds.rest();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'm' || e.key === 'M') toggleSound();
      if (phaseRef.current !== 'playing') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') engineRef.current?.move(-1);
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') engineRef.current?.move(1);
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') engineRef.current?.jump();
      else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') pause();
      else return;
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('keydown', onKey);
    };
  }, [pause, toggleSound]);

  // Swipe left, right or up, or tap the left or right half of the road. A swipe counts as soon as it is clear which way it
  // goes, not when the finger lifts, so the penguin answers at once.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    touch.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const start = touch.current;
    if (!start || phaseRef.current !== 'playing') return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    touch.current = null;
    if (Math.abs(dx) > Math.abs(dy)) engineRef.current?.move(dx < 0 ? -1 : 1);
    else if (dy < 0) engineRef.current?.jump();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || phaseRef.current !== 'playing') return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    engineRef.current?.move(e.clientX < rect.left + rect.width / 2 ? -1 : 1);
  };

  const adDone = (bonus: number) => {
    setAdCoins((c) => c + bonus);
    if (bonus > 0) engineRef.current?.addBonus(bonus, `+${n(bonus)}`);
    countIn();
  };

  const distance = engineRef.current?.stats.distance ?? 0;

  return (
    <div className="relative h-full w-full max-w-[520px] select-none overflow-hidden bg-[#3B3E44]">
      <canvas
        ref={canvasRef}
        aria-label={tx('খেলার রাস্তা। বাঁ বা ডানে সোয়াইপ বা ট্যাপ করে লেন বদলান, উপরে সোয়াইপ করে লাফ দিন।', 'The road. Swipe or tap left or right to change lanes, and swipe up to jump.')}
        role="img"
        className="absolute inset-0 h-full w-full touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />

      {/* What the run has earned, with its poster bonuses and misses. */}
      <div className="pointer-events-none absolute left-0 top-0 p-3 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 rounded-full bg-[#171717]/80 py-1 pl-1 pr-3 font-display text-[20px] font-bold text-white">
            <CoinIcon size={26} />
            <span className={cn('tabular-nums', coins < 0 && 'text-[#FF8A9A]')}>{signed(n, coins)}</span>
          </span>
          {adCoins > 0 && <span className="w-fit rounded-full bg-[#97C334] px-2.5 py-0.5 text-[13px] font-bold text-[#171717]">{tx(`পোস্টার +${n(adCoins)}`, `Posters +${adCoins}`)}</span>}
          {missed > 0 && <span className="w-fit rounded-full bg-[#FF5C70] px-2.5 py-0.5 text-[13px] font-bold text-[#171717]">{tx(`মিস ${n(missed)} · −${n(missed * state.missPenalty)}`, `Missed ${missed} · −${missed * state.missPenalty}`)}</span>}
        </div>
      </div>

      {/* Sound, and pause or close. Over the panels, so both can always be reached; the poster has its own top bar. */}
      {phase !== 'ad' && (
        <div className="absolute right-3 top-[max(12px,env(safe-area-inset-top))] z-30 flex gap-2">
          <button type="button" onClick={toggleSound} aria-pressed={!muted} aria-label={tx('শব্দ', 'Sound')} title={muted ? tx('শব্দ চালু করুন', 'Turn sound on') : tx('শব্দ বন্ধ করুন', 'Turn sound off')} className="flex size-11 items-center justify-center rounded-full bg-[#171717]/80 text-white">
            {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
          </button>
          {phase === 'paused' || phase === 'result' || phase === 'error' || phase === 'loading' ? (
            <button type="button" onClick={phase === 'paused' ? () => go('confirm-quit') : onClose} aria-label={tx('বন্ধ করুন', 'Close')} className="flex size-11 items-center justify-center rounded-full bg-white/90 text-[#171717]">
              <X size={20} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" onClick={pause} disabled={phase !== 'playing'} aria-label={tx('বিরতি', 'Pause')} className="flex size-11 items-center justify-center rounded-full bg-[#171717]/80 text-white disabled:opacity-50">
              <Pause size={20} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {banner && phase === 'playing' && (
        <p role="status" className="pointer-events-none absolute inset-x-3 top-[max(134px,calc(env(safe-area-inset-top)+122px))] mx-auto max-w-[400px] rounded-2xl bg-[#F5D900] px-4 py-2.5 text-center text-[15px] font-bold text-[#171717] shadow-lg">
          {l(banner)}
        </p>
      )}

      {/* Big lane buttons for anyone who would rather tap a button than swipe. */}
      {phase === 'playing' && (
        <div className="absolute inset-x-0 bottom-0 flex justify-between p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <button type="button" onPointerUp={(e) => e.stopPropagation()} onClick={() => engineRef.current?.move(-1)} aria-label={tx('বাঁয়ে যান', 'Move left')} className="flex size-14 items-center justify-center rounded-full bg-white/85 text-[#171717] shadow-lg active:scale-95">
            <ArrowLeft size={26} strokeWidth={2.6} aria-hidden="true" />
          </button>
          <button type="button" onPointerUp={(e) => e.stopPropagation()} onClick={() => engineRef.current?.jump()} aria-label={tx('লাফ দিন', 'Jump')} className="flex size-14 items-center justify-center rounded-full bg-[#97C334]/90 text-[#171717] shadow-lg active:scale-95">
            <ArrowUp size={26} strokeWidth={2.6} aria-hidden="true" />
          </button>
          <button type="button" onPointerUp={(e) => e.stopPropagation()} onClick={() => engineRef.current?.move(1)} aria-label={tx('ডানে যান', 'Move right')} className="flex size-14 items-center justify-center rounded-full bg-white/85 text-[#171717] shadow-lg active:scale-95">
            <ArrowRight size={26} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </div>
      )}

      {phase === 'loading' && (
        <Overlay>
          <PenguinLoader label={tx('রাস্তা তৈরি হচ্ছে…', 'Getting the road ready…')} />
        </Overlay>
      )}

      {phase === 'countdown' && (
        <div aria-live="assertive" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span key={count} className="font-display text-[110px] font-extrabold text-[#F5D900] drop-shadow-[0_4px_0_#171717] motion-safe:animate-[ping_0.65s_ease-out_1]">{n(count)}</span>
        </div>
      )}

      {phase === 'paused' && (
        <Overlay>
          <Panel>
            <h2 className="font-display text-[28px] font-bold">{tx('বিরতি', 'Paused')}</h2>
            <p className="text-[15px] text-muted">{tx(`এই রানে ${signed(n, coins)} কয়েন`, `${signed(n, coins)} coins in this run`)}</p>
            <Button size="lg" onClick={countIn} className="w-full"><Play size={20} aria-hidden="true" />{tx('আবার চালান', 'Keep running')}</Button>
            <Button variant="secondary" onClick={() => go('confirm-quit')} className="w-full">{tx('রান শেষ করুন', 'End this run')}</Button>
          </Panel>
        </Overlay>
      )}

      {phase === 'confirm-quit' && (
        <Overlay>
          <Panel>
            <h2 className="font-display text-[24px] font-bold">{tx('রান শেষ করবেন?', 'End this run?')}</h2>
            <p className="text-[15px] text-muted">{tx('এই রানে পাওয়া কয়েন আপনার ব্যালান্সে যোগ হবে।', 'The coins from this run are added to your balance.')}</p>
            <Button size="lg" onClick={() => void finish('quit')} className="w-full">{tx('হ্যাঁ, শেষ করুন', 'Yes, end it')}</Button>
            <Button variant="secondary" onClick={countIn} className="w-full">{tx('না, চালিয়ে যান', 'No, keep running')}</Button>
          </Panel>
        </Overlay>
      )}

      {phase === 'ad' && runIdRef.current && <AdBreak runId={runIdRef.current} outlet={outlet} onDone={adDone} />}

      {phase === 'finishing' && (
        <Overlay>
          <PenguinLoader label={tx('কয়েন গোনা হচ্ছে…', 'Counting your coins…')} />
        </Overlay>
      )}

      {phase === 'error' && (
        <Overlay>
          <Panel>
            <p role="alert" className="font-bold text-danger">{error ? l(error) : ''}</p>
            {runIdRef.current && engineRef.current ? (
              <Button onClick={() => void retryFinish()} className="w-full">{tx('আবার চেষ্টা করুন', 'Try again')}</Button>
            ) : (
              <Button onClick={onAgain} className="w-full">{tx('আবার চেষ্টা করুন', 'Try again')}</Button>
            )}
            <Button variant="secondary" onClick={onClose} className="w-full">{tx('বন্ধ করুন', 'Close')}</Button>
          </Panel>
        </Overlay>
      )}

      {phase === 'result' && result && <Result result={result} crash={crash} state={state} onAgain={onAgain} onClose={onClose} />}

      <span className="sr-only" aria-live="polite">{phase === 'result' ? tx(`${n(distance)} মিটার`, `${n(distance)} metres`) : ''}</span>
    </div>
  );

  async function retryFinish() {
    const engine = engineRef.current;
    const runId = runIdRef.current;
    if (!engine || !runId) return;
    go('finishing');
    try {
      const s = engine.stats;
      showResult(await gameApi.finish(runId, { coins: s.coins, missed: s.missed, distance: s.distance }));
    } catch (e) {
      setError(errorText(e));
      go('error');
    }
  }
}

/**
 * Inside the outlet: the poster for its full length with a countdown. Watching to the end earns the bonus (the server
 * checks the time); skipping earns nothing but costs nothing. With no poster on show, the run just carries on.
 */
function AdBreak({ runId, outlet, onDone }: { runId: string; outlet: string; onDone: (bonus: number) => void }) {
  const { tx, l, n } = useI18n();
  const [show, setShow] = useState<AdStartDto | undefined>(undefined);
  const [left, setLeft] = useState(0);
  const [earned, setEarned] = useState<number | null>(null);
  const [failed, setFailed] = useState<Text | null>(null);
  const finished = useRef(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  // One ad view per outlet, even when React mounts the effect twice in development.
  const showRef = useRef<Promise<AdStartDto> | null>(null);

  useEffect(() => {
    let cancelled = false;
    showRef.current ??= gameApi.showAd(runId);
    showRef.current
      .then((s) => !cancelled && (setShow(s), setLeft(s?.ad.durationSec ?? 0)))
      .catch(() => !cancelled && setShow(null));
    return () => {
      cancelled = true;
    };
  }, [runId]);

  // The countdown. Time while the app is in the background does not count on the phone.
  useEffect(() => {
    if (!show) return;
    const total = show.ad.durationSec * 1000;
    let shown = 0;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      if (!document.hidden) shown += now - last;
      last = now;
      const rest = Math.max(0, Math.ceil((total - shown) / 1000));
      setLeft(rest);
      if (shown >= total && !finished.current) {
        finished.current = true;
        clearInterval(id);
        void complete(show.viewId);
      }
    }, 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  async function complete(viewId: string, attempt = 0): Promise<void> {
    try {
      const r = await gameApi.adWatched(viewId);
      if (r.coins > 0) sounds.play('bonus');
      setEarned(r.coins);
    } catch (e) {
      // The phone's clock can run a little ahead of the server's: wait a moment and ask once more.
      if (attempt === 0 && isApiError(e) && e.code === 'AD_NOT_FINISHED') {
        await new Promise((r) => setTimeout(r, 1200));
        return complete(viewId, 1);
      }
      setFailed(errorText(e));
      setEarned(0);
    }
  }

  // Nothing on show here: say so briefly and carry on, with no penalty.
  useEffect(() => {
    if (show !== null) return;
    const id = setTimeout(() => doneRef.current(0), 1800);
    return () => clearTimeout(id);
  }, [show]);

  if (show === undefined) {
    return (
      <Overlay>
        <PenguinLoader label={tx(`ChaJoy ${outlet}-এ ঢুকছেন…`, `Walking into ChaJoy ${outlet}…`)} />
      </Overlay>
    );
  }
  if (show === null) {
    return (
      <Overlay>
        <Panel>
          <h2 className="font-display text-[22px] font-bold">ChaJoy {outlet}</h2>
          <p className="text-[15px] text-muted">{tx('এখানে এখন কোনো পোস্টার নেই। চলুন এগোই!', 'No poster on show here right now. Let’s keep going!')}</p>
        </Panel>
      </Overlay>
    );
  }

  const total = show.ad.durationSec;
  const progress = earned !== null ? 1 : 1 - left / total;
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#171717]/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] text-white">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[14px] font-semibold text-white/80">
          <span className="mr-2 rounded-md bg-[#F5D900] px-1.5 py-0.5 text-[12px] font-extrabold text-[#171717]">{tx('বিজ্ঞাপন', 'Ad')}</span>
          ChaJoy {outlet}
        </p>
        {earned === null && (
          <button type="button" onClick={() => { finished.current = true; onDone(0); }} className="min-h-11 shrink-0 rounded-full px-3 text-[14px] font-semibold text-white/80 underline-offset-2 hover:underline">
            {tx('বাদ দিন (কয়েন নেই)', 'Skip (no coins)')}
          </button>
        )}
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={total - left} aria-label={tx('বিজ্ঞাপনের সময়', 'Ad time')}>
        <div className="h-full rounded-full bg-[#97C334] transition-[width] duration-100" style={{ width: `${progress * 100}%` }} />
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center py-3">
        <div className="aspect-[9/16] h-full max-h-full max-w-full">
          <PosterAd ad={{ title: show.ad.title, body: show.ad.body, bg: show.ad.bg, fg: show.ad.fg, imageUrl: show.ad.imageUrl }} className="h-full" />
        </div>
      </div>

      {earned === null ? (
        <p className="text-center text-[15px] font-semibold" aria-live="polite">
          {show.bonus > 0
            ? tx(`${n(left)} সেকেন্ড দেখুন, পাবেন +${n(show.bonus)} কয়েন`, `Watch ${left} more second${left === 1 ? '' : 's'} to earn +${show.bonus} coins`)
            : tx(`আজকের বোনাস শেষ · ${n(left)}`, `No bonus left today · ${left}`)}
        </p>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <p role="status" className="flex items-center gap-2 font-display text-[26px] font-bold text-[#F5D900]">
            {earned > 0 ? <><CoinIcon size={30} />{tx(`+${n(earned)} কয়েন!`, `+${earned} coins!`)}</> : failed ? <span className="text-[16px] text-white">{l(failed)}</span> : tx('দেখার জন্য ধন্যবাদ!', 'Thanks for watching!')}
          </p>
          <Button size="lg" onClick={() => onDone(earned)} className="w-full max-w-[360px]">{tx('আবার দৌড়ান', 'Keep running')}</Button>
        </div>
      )}
    </div>
  );
}

function Result({ result, crash, state, onAgain, onClose }: { result: RunResultDto; crash: ObstacleKind | 'quit'; state: GameStateDto; onAgain: () => void; onClose: () => void }) {
  const { tx, l, n } = useI18n();
  const progress = rewardProgress(result.balance, state.target);
  // Below 0 when the missed outlets cost more than the run earned.
  const earned = result.credited + result.adCoins - result.penalty;
  const reached = hasReached(result, state);
  const rows: { label: string; value: string; tone?: 'good' | 'bad' }[] = [
    { label: tx('রাস্তার কয়েন', 'Coins from the road'), value: `+${n(result.credited)}`, tone: 'good' },
    ...(result.adCoins > 0 ? [{ label: tx('পোস্টার দেখার বোনাস', 'Poster bonuses'), value: `+${n(result.adCoins)}`, tone: 'good' as const }] : []),
    ...(result.missed > 0 ? [{ label: tx(`মিস করা আউটলেট (${n(result.missed)})`, `Missed outlets (${result.missed})`), value: `−${n(result.penalty)}`, tone: 'bad' as const }] : []),
  ];
  return (
    <Overlay>
      <Panel wide>
        <p className="font-display text-[15px] font-bold uppercase tracking-wide text-muted">{l(CRASH[crash])}</p>
        <h2 className="flex items-center gap-2 font-display text-[34px] font-bold leading-none"><CoinIcon size={32} />{tx(`${signed(n, earned)} কয়েন`, `${signed(n, earned)} coin${earned === 1 ? '' : 's'}`)}</h2>
        <p className="text-[15px] font-semibold text-muted">{tx(`${n(result.distance)} মিটার দৌড়েছেন`, `You ran ${n(result.distance)} m`)}</p>
        {result.newBest && result.distance > 0 && <p className="w-fit rounded-full bg-[#F5D900] px-3 py-1 text-[13px] font-extrabold text-[#171717]">{tx('এ পর্যন্ত সবচেয়ে লম্বা দৌড়!', 'Your longest run yet!')}</p>}
        {result.weekRank !== null && (
          <p className="flex w-full items-center justify-between gap-3 rounded-2xl bg-brand-soft px-3 py-2.5 text-left text-[15px] font-bold text-brand-ink">
            <span className="flex items-center gap-2"><Trophy size={18} aria-hidden="true" className="shrink-0" />{tx(`এই সপ্তাহে ${n(result.weekRank)} নম্বরে`, `No. ${n(result.weekRank)} this week`)}</span>
            <span className="shrink-0">{tx(`মোট ${n(result.weekCoins)}`, `${n(result.weekCoins)} in all`)}</span>
          </p>
        )}
        <dl className="flex w-full flex-col gap-1.5 rounded-2xl bg-surface2 p-3 text-left">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3 text-[15px]">
              <dt className="text-muted">{r.label}</dt>
              <dd className={cn('font-bold', r.tone === 'bad' ? 'text-danger' : 'text-brand-ink')}>{r.value}</dd>
            </div>
          ))}
          <div className="mt-1 flex items-center justify-between gap-3 border-t border-line pt-2 text-[16px]">
            <dt className="font-bold">{tx('মোট কয়েন', 'Your coins')}</dt>
            <dd className="flex items-center gap-1.5 font-display text-[22px] font-bold"><CoinIcon size={22} />{n(result.balance)}</dd>
          </div>
        </dl>
        {result.capped && <p className="text-[13px] font-semibold text-muted">{tx(`আজকের রাস্তার কয়েনের সীমা (${n(state.dailyCap)}) পূর্ণ। কাল আবার গোনা হবে; পোস্টার বোনাস চলবে।`, `Today's limit of ${n(state.dailyCap)} road coins is reached. They count again tomorrow; poster bonuses still count.`)}</p>}
        {state.reward && (
          <div className="w-full text-left">
            <div className="mb-1 flex justify-between text-[13px] font-semibold text-muted">
              <span>{l(state.reward)}</span>
              <span>{n(Math.min(result.balance, state.target))} / {n(state.target)}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={state.target} aria-valuenow={Math.min(result.balance, state.target)} aria-label={tx('রিওয়ার্ডের দিকে অগ্রগতি', 'Progress to the reward')}>
              <div className="h-full rounded-full bg-brand" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        )}
        <Button size="lg" onClick={onAgain} className="w-full"><Play size={20} aria-hidden="true" />{tx('আবার খেলুন', 'Play again')}</Button>
        <Button variant="secondary" onClick={onClose} className="w-full">{reached ? tx('রিওয়ার্ড নিন', 'Claim your reward') : tx('শেষ', 'Done')}</Button>
      </Panel>
    </Overlay>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#171717]/70 p-5">{children}</div>;
}

function Panel({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={cn('flex w-full flex-col items-center gap-3 rounded-[24px] bg-surface p-5 text-center text-ink shadow-2xl', wide ? 'max-w-[380px]' : 'max-w-[320px]')}>{children}</div>;
}

/** Enough coins for the reward, and there is one. */
const hasReached = (result: RunResultDto, state: GameStateDto) => state.reward !== null && result.balance >= state.target;

/** A number that may be below 0, with a proper minus sign. */
const signed = (n: (v: number) => string, value: number) => (value < 0 ? `−${n(-value)}` : n(value));

/** A coin as on the road: a gold taka, a green five or a pink ten. */
export function CoinIcon({ size = 24, value = 1 }: { size?: number; value?: CoinValue }) {
  const { n } = useI18n();
  const { face, deep, ink } = COIN_LOOK[value];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="11" fill={deep} />
      <circle cx="12" cy="12" r="8.6" fill={face} />
      <text x="12" y="16.4" textAnchor="middle" fontSize="12" fontWeight="800" fill={value === 1 ? deep : ink}>{value === 1 ? '৳' : n(value)}</text>
    </svg>
  );
}
