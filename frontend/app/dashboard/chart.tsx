"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/money";

// The parts the dashboard's charts share.

export const LINK = "font-medium text-text underline decoration-plasma underline-offset-4 hover:decoration-ion";

// Room around the plot for the amounts on the left and the dates below.
export const MARGIN = { top: 16, right: 12, bottom: 32, left: 64 };

export function ChartSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="chart mt-10">
      <div className="chart-plate px-5 py-6 sm:px-8 sm:py-8">
        <h2 id={titleId} className="font-hud text-xl font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

export function RangeButtons<R extends { label: string; name: string }>({
  ranges,
  picked,
  onPick,
}: {
  ranges: R[];
  picked: R | null;
  onPick: (range: R) => void;
}) {
  return (
    <div role="group" aria-label="Time range" className="flex gap-1">
      {ranges.map((range) => (
        <button
          key={range.label}
          type="button"
          aria-label={range.name}
          aria-pressed={range === picked}
          onClick={() => onPick(range)}
          className="chart-range hud-cut"
        >
          {range.label}
        </button>
      ))}
    </div>
  );
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="chart-empty mt-6 flex h-80 items-center justify-center px-6 text-center text-muted">
      <p className="max-w-[45ch]">{children}</p>
    </div>
  );
}

// The size of an element in pixels, kept up to date. 0 until it has been measured.
export function useBoxSize() {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  return [box, size] as const;
}

// The horizontal lines and their amounts.
export function AmountAxis({ ticks, y, width }: { ticks: number[]; y: (cents: number) => number; width: number }) {
  return ticks.map((tick) => (
    <g key={tick}>
      <line
        x1={MARGIN.left}
        x2={width - MARGIN.right}
        y1={y(tick)}
        y2={y(tick)}
        stroke="var(--color-border)"
        strokeWidth={tick === 0 ? 2 : 1}
      />
      <text x={MARGIN.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" className="plot-tick">
        {formatTick(tick, ticks[1] - ticks[0])}
      </text>
    </g>
  ));
}

// Sits on whichever side of `x` has room, and never past the edge of a narrow chart.
// `clear` is how far the mark at `x` reaches to each side, so the text doesn't cover it.
export function ChartTip({
  x,
  width,
  clear = 0,
  children,
}: {
  x: number;
  width: number;
  clear?: number;
  children: ReactNode;
}) {
  const beside = (gap: number) => `clamp(0px, ${gap + clear + 14}px, calc(100% - 12rem))`;

  return (
    <div aria-hidden="true" className="plot-tip" style={x > width / 2 ? { right: beside(width - x) } : { left: beside(x) }}>
      {children}
    </div>
  );
}

// The numbers behind a chart. The first column names the row, the others are amounts.
export function ChartTable({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: string[];
  rows: { key: number; cells: string[] }[];
}) {
  return (
    <details className="mt-4 text-sm">
      <summary className="w-fit cursor-pointer rounded text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-ion">
        Show as a table
      </summary>
      <div className="mt-3 max-h-72 overflow-auto" tabIndex={0} role="region" aria-label={label}>
        <table className={columns.length > 2 ? "w-full max-w-2xl" : "w-full max-w-md"}>
          <thead>
            <tr className="text-muted">
              {columns.map((column, i) => (
                <th key={column} scope="col" className={`py-2 font-medium ${i === 0 ? "text-left" : "pl-6 text-right"}`}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, cells }) => (
              <tr key={key} className="border-t border-border">
                {cells.map((cell, i) => (
                  <td key={columns[i]} className={`py-2 ${i === 0 ? "" : "pl-6 text-right tabular-nums"}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// About five round amounts, in cents, that enclose every value.
export function niceTicks(values: number[]): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  // A flat line still needs some height around it, so it lands mid-chart. At least $1.
  const spread = max - min || Math.max(Math.abs(max) * 0.2, 100);
  const rough = spread / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(power * [1, 2, 5, 10].find((m) => m * power >= rough)!, 1);
  const pad = max === min ? spread / 2 : 0;
  const first = Math.floor((min - pad) / step);
  const last = Math.ceil((max + pad) / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

const wholeTick = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const compactTick = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

// Compact ($12.5K) only when the steps are big enough that neighbours can't round to the same text.
function formatTick(cents: number, step: number): string {
  if (step < 100) return money.format(cents / 100);
  return (step >= 100_000 ? compactTick : wholeTick).format(cents / 100);
}

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

// A date below the chart: the day while few enough are shown, otherwise the month.
export function formatDayTick(day: number, months: boolean): string {
  return (months ? monthFormat : dayFormat).format(day * 86_400_000);
}

// How a chart's numbers are worked out, for whoever wants to know. Closed until asked for.
export function ChartNote({ children }: { children: ReactNode }) {
  return (
    <details className="group mt-5 text-sm text-muted">
      <summary className="w-fit cursor-pointer list-none rounded underline decoration-plasma underline-offset-4 hover:text-text hover:decoration-ion focus-visible:outline-2 focus-visible:outline-ion [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">Show more</span>
        <span className="hidden group-open:inline">Show less</span>
      </summary>
      <p className="mt-2 max-w-[75ch]">{children}</p>
    </details>
  );
}
