"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import type { Account, Asset, Transaction } from "@/lib/api";
import { buildHistory, fromDay, monthsBefore, pointAt, since, toDay } from "@/lib/history";
import { money } from "@/lib/money";
import type { Totals } from "@/lib/totals";
import { formatDate, localToday } from "@/lib/transactions";

type Metric = "netWorth" | "savings" | "debts" | "investments";

// Debts are stored below zero. Here they're drawn as the amount owed, so a growing debt goes up.
const METRICS: Record<Metric, { label: string; read: (totals: Totals) => number; growthIsGood: boolean }> = {
  netWorth: { label: "Net worth", read: (t) => t.netWorth, growthIsGood: true },
  savings: { label: "Savings", read: (t) => t.savings, growthIsGood: true },
  debts: { label: "Debts", read: (t) => 0 - t.debts, growthIsGood: false },
  investments: { label: "Investments", read: (t) => t.investments, growthIsGood: true },
};

const RANGES = [
  { label: "1M", name: "1 month", months: 1 },
  { label: "3M", name: "3 months", months: 3 },
  { label: "6M", name: "6 months", months: 6 },
  { label: "1Y", name: "1 year", months: 12 },
  { label: "All", name: "All time", months: null },
];

const LINK = "font-medium text-text underline decoration-plasma underline-offset-4 hover:decoration-ion";

type Point = { day: number; cents: number };

export function Analytics({
  accounts,
  assets,
  transactions,
}: {
  accounts: Account[];
  assets: Asset[];
  transactions: Transaction[];
}) {
  const [metric, setMetric] = useState<Metric>("netWorth");
  const [months, setMonths] = useState<number | null>(6);
  const metricId = useId();

  const { label, read, growthIsGood } = METRICS[metric];
  const today = localToday();
  const history = buildHistory(accounts, assets, transactions, today);
  const shown = months === null ? history : since(history, monthsBefore(toDay(today), months));
  const points = shown.map(({ day, totals }) => ({ day, cents: read(totals) }));

  const purpose = metric === "savings" ? "Savings" : metric === "investments" ? "Investment" : null;
  const unmarked = purpose !== null && !accounts.some((account) => account.purpose === purpose);

  return (
    <section aria-labelledby={`${metricId}-title`} className="analytics mt-10">
      <div className="analytics-plate px-5 py-6 sm:px-8 sm:py-8">
        <h2 id={`${metricId}-title`} className="font-hud text-xl font-semibold">
          Analytics
        </h2>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="analytics-select">
            <label htmlFor={metricId} className="sr-only">
              Show
            </label>
            <select
              id={metricId}
              value={metric}
              onChange={(event) => setMetric(event.target.value as Metric)}
              className="hud-cut"
            >
              {Object.entries(METRICS).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div role="group" aria-label="Time range" className="flex gap-1">
            {RANGES.map((range) => (
              <button
                key={range.label}
                type="button"
                aria-label={range.name}
                aria-pressed={months === range.months}
                onClick={() => setMonths(range.months)}
                className="analytics-range hud-cut"
              >
                {range.label}
              </button>
            ))}
          </div>
        </div>

        {unmarked ? (
          <Empty>
            No account is marked as {label.toLowerCase()} yet. Edit an account on the{" "}
            <Link href="/accounts" className={LINK}>
              accounts page
            </Link>{" "}
            to mark it.
          </Empty>
        ) : points.length === 0 ? (
          <Empty>
            The chart is drawn from your transactions.{" "}
            <Link href="/transactions" className={LINK}>
              Add your first one
            </Link>{" "}
            to see how your money changes over time.
          </Empty>
        ) : (
          <>
            <Summary points={points} growthIsGood={growthIsGood} />
            <Plot key={metric} label={label} points={points} danger={!growthIsGood} />
            <p className="mt-5 max-w-[75ch] text-sm text-muted">
              Worked out from your transactions. Balances you typed in and the value of things you own are only known
              as they are today, so changing one moves the whole line.
            </p>
            <PointTable label={label} points={points} />
          </>
        )}
      </div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="analytics-empty mt-6 flex h-80 items-center justify-center px-6 text-center text-muted">
      <p className="max-w-[45ch]">{children}</p>
    </div>
  );
}

function Summary({ points, growthIsGood }: { points: Point[]; growthIsGood: boolean }) {
  const first = points[0];
  const last = points[points.length - 1];
  const change = last.cents - first.cents;
  // A percentage of zero or of a negative amount doesn't mean anything.
  const percent = first.cents > 0 ? ` (${Math.abs((change / first.cents) * 100).toFixed(1)}%)` : "";
  const sign = change > 0 ? "+" : "";
  const color = change === 0 ? "text-muted" : change > 0 === growthIsGood ? "text-ion" : "text-danger";

  return (
    <div className="mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <p className="font-hud text-4xl font-semibold break-words sm:text-5xl">{money.format(last.cents / 100)}</p>
      <p className="text-muted">
        <span className={`font-medium ${color}`}>
          {change === 0 ? "No change" : `${sign}${money.format(change / 100)}${percent}`}
        </span>{" "}
        since {formatDate(fromDay(first.day))}
      </p>
    </div>
  );
}

const MARGIN = { top: 16, right: 12, bottom: 32, left: 64 };

function Plot({ label, points, danger }: { label: string; points: Point[]; danger: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // The day under the pointer, or picked with the arrow keys.
  const [picked, setPicked] = useState<number | null>(null);
  const gradientId = useId();

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const firstDay = points[0].day;
  const lastDay = points[points.length - 1].day;
  const plotWidth = size.width - MARGIN.left - MARGIN.right;
  const plotBottom = size.height - MARGIN.bottom;
  const ticks = niceTicks(points.map((point) => point.cents));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];

  const x = (day: number) => MARGIN.left + ((day - firstDay) / (lastDay - firstDay)) * plotWidth;
  const y = (cents: number) => plotBottom - ((cents - low) / (high - low)) * (plotBottom - MARGIN.top);

  // Steps, not slopes: money doesn't drift between two transactions, it stays put and then jumps.
  const line = points.map(({ day, cents }, i) => (i === 0 ? `M${x(day)},${y(cents)}` : `H${x(day)}V${y(cents)}`)).join("");
  const last = points[points.length - 1];

  // Changing the range can leave the picked day outside the chart.
  const active = picked === null ? null : Math.min(Math.max(picked, firstDay), lastDay);
  const activeCents = active === null ? null : pointAt(points, active).cents;

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - bounds.left;
    event.currentTarget.style.setProperty("--x", `${px}px`);
    event.currentTarget.style.setProperty("--y", `${event.clientY - bounds.top}px`);
    setPicked(Math.round(firstDay + ((px - MARGIN.left) / plotWidth) * (lastDay - firstDay)));
  }

  return (
    <div
      ref={box}
      className="plot relative mt-6 h-80 sm:h-[28rem]"
      data-danger={danger}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerMove}
      onPointerLeave={() => setPicked(null)}
    >
      <div aria-hidden="true" className="plot-grid" />
      {/* Gives the keyboard and screen readers the same readout as the pointer. */}
      <input
        type="range"
        aria-label={`${label} by day`}
        aria-valuetext={`${formatDate(fromDay(active ?? lastDay))}: ${money.format((activeCents ?? last.cents) / 100)}`}
        min={firstDay}
        max={lastDay}
        value={active ?? lastDay}
        onChange={(event) => setPicked(Number(event.target.value))}
        onFocus={(event) => event.target.matches(":focus-visible") && setPicked(lastDay)}
        onBlur={() => setPicked(null)}
        className="plot-keys"
      />

      {size.width > 0 && (
        <svg aria-hidden="true" width={size.width} height={size.height} className="absolute inset-0">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--line)" stopOpacity="0.28" />
              <stop offset="1" stopColor="var(--line)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={size.width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--color-border)"
                strokeWidth={tick === 0 ? 2 : 1}
              />
              <text x={MARGIN.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" className="plot-tick">
                {formatTick(tick, ticks[1] - ticks[0])}
              </text>
            </g>
          ))}

          {dayTicks(firstDay, lastDay, plotWidth).map((day) => (
            <text
              key={day}
              x={x(day)}
              y={size.height - 8}
              textAnchor={day === firstDay ? "start" : day === lastDay ? "end" : "middle"}
              className="plot-tick"
            >
              {formatDayTick(day, lastDay - firstDay)}
            </text>
          ))}

          {/* The key restarts the drawing animation when the range changes. */}
          <g key={firstDay}>
            <path
              d={`${line}V${plotBottom}H${x(firstDay)}Z`}
              fill={`url(#${gradientId})`}
              className="plot-area"
            />
            <path d={line} pathLength={1} className="plot-line" />
          </g>

          {active === null || activeCents === null ? (
            <circle cx={x(lastDay)} cy={y(last.cents)} r={5} className="plot-dot" />
          ) : (
            <>
              <line x1={x(active)} x2={x(active)} y1={MARGIN.top} y2={plotBottom} stroke="var(--color-muted)" />
              <circle cx={x(active)} cy={y(activeCents)} r={5} className="plot-dot" />
            </>
          )}
        </svg>
      )}

      {size.width > 0 && active !== null && activeCents !== null && (
        <div
          aria-hidden="true"
          className="plot-tip"
          // Sits on whichever side of the crosshair has room.
          style={
            x(active) > size.width / 2 ? { right: size.width - x(active) + 14 } : { left: x(active) + 14 }
          }
        >
          <p className="font-hud text-lg font-semibold">{money.format(activeCents / 100)}</p>
          <p className="text-sm text-muted">{formatDate(fromDay(active))}</p>
        </div>
      )}
    </div>
  );
}

function PointTable({ label, points }: { label: string; points: Point[] }) {
  // Only the days it changed: a transaction on another kind of account leaves this figure alone.
  const rows = points.filter((point, i) => i === 0 || point.cents !== points[i - 1].cents).reverse();

  return (
    <details className="mt-4 text-sm">
      <summary className="w-fit cursor-pointer rounded text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-ion">
        Show as a table
      </summary>
      <div className="mt-3 max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label={`${label} by date`}>
        <table className="w-full max-w-md">
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="py-2 pr-6 font-medium">
                Date
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                {label}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ day, cents }) => (
              <tr key={day} className="border-t border-border">
                <td className="py-2 pr-6">{formatDate(fromDay(day))}</td>
                <td className="py-2 text-right tabular-nums">{money.format(cents / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// About five round amounts, in cents, that enclose every value.
function niceTicks(values: number[]): number[] {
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

// Evenly spaced days, first and last included, as many as fit. At most one a month once labels show months.
function dayTicks(first: number, last: number, width: number): number[] {
  const span = last - first;
  const fit = Math.max(1, Math.floor(width / 120));
  const count = Math.min(fit, span > 300 ? Math.floor(span / 31) : span);
  return Array.from({ length: count + 1 }, (_, i) => Math.round(first + (span * i) / count));
}

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

function formatDayTick(day: number, span: number): string {
  return (span > 300 ? monthFormat : dayFormat).format(new Date(`${fromDay(day)}T00:00:00Z`));
}
