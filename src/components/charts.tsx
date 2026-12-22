'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';

/**
 * Small, dependency-free charts for the management dashboard, drawn to the dataviz rules: one series per chart (no second
 * axis), thin columns with a rounded data end and a square baseline, a hairline grid, a sparing label (the highest value),
 * a hover and keyboard readout that only repeats what the table view already shows, and text in text colours, never the
 * bar colour. The bars use --brand-dark, which keeps 3:1 against the card in both themes.
 */

export type Column = { key: string; axis: Text; title: Text; value: number };

/** "1,234" / "১,২৩৪", or a compact "12.3K" on an axis that reaches it. */
function useNumber() {
  const { n } = useI18n();
  return (v: number, compact = false) => (compact && Math.abs(v) >= 10_000 ? `${n((v / 1000).toFixed(1))}K` : n(v));
}

/** A clean top for the y axis: 1, 2, 5 × 10^n at or above the highest value. */
function niceMax(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const f = max / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/**
 * Columns over time or categories. `labelEvery` thins the axis labels for long series (a label every 7th day, say);
 * the tooltip and the table carry every value. Arrow keys move the readout when the chart has focus.
 */
export function ColumnChart({
  data,
  label,
  unit,
  height = 200,
  labelEvery = 1,
  className,
}: {
  data: Column[];
  /** What the chart shows, for screen readers and the table caption. */
  label: string;
  /** The value's unit in the tooltip and table, such as "visits". */
  unit: Text;
  height?: number;
  labelEvery?: number;
  className?: string;
}) {
  const { tx, l } = useI18n();
  const num = useNumber();
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const top = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const total = data.reduce((sum, d) => sum + d.value, 0);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const last = data.length - 1;
    setActive((a) => (e.key === 'Home' ? 0 : e.key === 'End' ? last : Math.min(last, Math.max(0, (a ?? last) + (e.key === 'ArrowRight' ? 1 : -1)))));
  };
  const shown = active ?? null;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="relative flex gap-2">
        {/* Y axis: 0, half and the top, as clean numbers. */}
        <div aria-hidden="true" className="flex shrink-0 flex-col justify-between text-right text-[11.5px] tabular-nums text-muted" style={{ height }}>
          <span>{num(top, true)}</span>
          <span>{num(top / 2, true)}</span>
          <span>{num(0)}</span>
        </div>
        <div
          role="img"
          tabIndex={0}
          aria-label={`${label}: ${tx(`মোট ${num(total)}`, `total ${num(total)}`)} ${l(unit)}. ${tx('তীর চিহ্ন দিয়ে প্রতিটি দেখুন, বা নিচের টেবিল খুলুন।', 'Use the arrow keys to read each value, or open the table below.')}`}
          aria-describedby={shown !== null ? `${id}-tip` : undefined}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? data.length - 1)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
          className="relative min-w-0 flex-1 rounded-md outline-offset-4"
          style={{ height }}
        >
          {/* Hairline grid at the same three ticks. */}
          {[0, 0.5, 1].map((f) => (
            <span key={f} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((d, i) => {
              const h = top > 0 ? (d.value / top) * 100 : 0;
              const on = shown === i;
              return (
                <div key={d.key} className="relative flex h-full min-w-0 flex-1 items-end justify-center" onPointerEnter={() => setActive(i)}>
                  {/* The hit area is the whole slot, not just the painted bar. */}
                  <span
                    aria-hidden="true"
                    className={cn('w-full max-w-6 rounded-t-[4px] transition-[filter]', d.value === 0 ? 'bg-line2' : 'bg-brand-dark', on && 'brightness-110')}
                    style={{ height: d.value === 0 ? 2 : `max(${h}%, 3px)` }}
                  />
                  {i === peak && d.value > 0 && !on && data.length > 1 && (
                    <span aria-hidden="true" className="pointer-events-none absolute whitespace-nowrap text-[11.5px] font-bold text-ink" style={{ bottom: `calc(${h}% + 4px)` }}>{num(d.value)}</span>
                  )}
                </div>
              );
            })}
          </div>
          {shown !== null && data[shown] && (
            <div
              id={`${id}-tip`}
              role="status"
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl border border-line bg-surface px-3 py-2 text-[13px] shadow-[0_6px_20px_rgba(23,23,23,0.15)]"
              style={{ left: `clamp(60px, ${((shown + 0.5) / data.length) * 100}%, calc(100% - 60px))` }}
            >
              <span className="block font-display text-base font-bold leading-tight">{num(data[shown].value)} <span className="text-[12px] font-semibold text-muted">{l(unit)}</span></span>
              <span className="block text-muted">{l(data[shown].title)}</span>
            </div>
          )}
        </div>
      </div>
      {/* X axis labels, thinned for long series. */}
      <div aria-hidden="true" className="flex gap-[2px] pl-[calc(2.5rem)]">
        {data.map((d, i) => (
          <span key={d.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[11.5px] text-muted">
            {i % labelEvery === 0 || i === data.length - 1 ? l(d.axis) : ''}
          </span>
        ))}
      </div>
      <TableView caption={label} rows={data.map((d) => [l(d.title), num(d.value)])} head={[tx('সময়', 'When'), l(unit)]} />
    </div>
  );
}

/** Every value of a chart as a table, behind a disclosure, so nothing is readable only by hovering. */
export function TableView({ caption, head, rows }: { caption: string; head: [string, string]; rows: [ReactNode, ReactNode][] }) {
  const { tx } = useI18n();
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-9 cursor-pointer select-none items-center text-[13px] font-semibold text-muted hover:text-ink">{tx('টেবিল হিসেবে দেখুন', 'Show as a table')}</summary>
      <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-line">
        <table className="w-full border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-surface2 text-left text-muted">
            <tr><th className="px-3 py-2 font-semibold">{head[0]}</th><th className="px-3 py-2 text-right font-semibold">{head[1]}</th></tr>
          </thead>
          <tbody>
            {rows.map(([a, b], i) => (
              <tr key={i} className="border-t border-line"><td className="px-3 py-1.5">{a}</td><td className="px-3 py-1.5 text-right tabular-nums">{b}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** A tiny trend line for a figure tile: the period in a quiet colour, today as a dot. Decorative: the tile states the number. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 100;
  const h = 28;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - (v / max) * (h - 6)] as const);
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-7 w-full overflow-visible', className)}>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r={3.5} fill="var(--brand-dark)" stroke="var(--surface)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export type RankRow = { id: string; name: Text; value: number; chip?: string };

/**
 * Ranked horizontal bars (outlets compared): name, a thin bar from a shared baseline and the value at its end. A row is a
 * button when `onPick` is given (to narrow the dashboard to that outlet).
 */
export function RankBars({ rows, unit, onPick, pickLabel }: { rows: RankRow[]; unit: Text; onPick?: (id: string) => void; pickLabel?: (name: string) => string }) {
  const { l } = useI18n();
  const num = useNumber();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="flex flex-col">
      {rows.map((r, i) => {
        const body = (
          <>
            <span className="w-6 shrink-0 text-right text-[12px] font-bold tabular-nums text-muted">{num(i + 1)}</span>
            {r.chip && <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: r.chip }} />}
            <span className="w-[clamp(96px,28%,180px)] shrink-0 truncate text-left text-sm font-semibold">{l(r.name)}</span>
            <span className="relative flex h-6 min-w-0 flex-1 items-center">
              <span className="h-3 rounded-r-[4px] bg-brand-dark" style={{ width: r.value === 0 ? 2 : `max(${(r.value / max) * 100}%, 3px)` }} />
              <span className="ml-2 shrink-0 text-[13px] font-bold tabular-nums">{num(r.value)}</span>
            </span>
          </>
        );
        return (
          <li key={r.id} className="border-b border-line last:border-b-0">
            {onPick ? (
              <button type="button" onClick={() => onPick(r.id)} aria-label={pickLabel?.(l(r.name)) ?? `${l(r.name)}: ${num(r.value)} ${l(unit)}`} className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-surface2">
                {body}
              </button>
            ) : (
              <div className="flex items-center gap-2.5 px-1 py-1.5">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
