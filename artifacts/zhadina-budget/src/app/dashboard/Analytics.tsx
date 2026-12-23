"use client";

import { Link } from "wouter";
import { useId, useState, type PointerEvent } from "react";
import type { Account, Asset, Transaction } from "@/lib/api";
import { buildHistory, fromDay, monthsBefore, pointAt, since, toDay } from "@/lib/history";
import { money, signedMoney } from "@/lib/money";
import type { Totals } from "@/lib/totals";
import { formatDate, localToday } from "@/lib/transactions";
import {
  AmountAxis,
  ChartEmpty,
  ChartNote,
  ChartSection,
  ChartTable,
  ChartTip,
  LINK,
  MARGIN,
  RangeButtons,
  formatDayTick,
  niceTicks,
  useBoxSize,
} from "./chart";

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
  const [range, setRange] = useState(RANGES[2]);
  const metricId = useId();

  const { label, read, growthIsGood } = METRICS[metric];
  const today = localToday();
  const history = buildHistory(accounts, assets, transactions, today);
  const shown = range.months === null ? history : since(history, monthsBefore(toDay(today), range.months));
  const points = shown.map(({ day, totals }) => ({ day, cents: read(totals) }));

  const purpose = metric === "savings" ? "Savings" : metric === "investments" ? "Investment" : null;
  const unmarked = purpose !== null && !accounts.some((account) => account.purpose === purpose);

  return (
    <ChartSection title="Analytics">
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="chart-select">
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

        <RangeButtons
          ranges={RANGES}
          picked={range}
          onPick={(picked: (typeof RANGES)[number]) => setRange(picked)}
        />
      </div>

      {unmarked ? (
        <ChartEmpty>
          No account is marked as {label.toLowerCase()} yet. Edit an account on the{" "}
          <Link href="/accounts" className={LINK}>
            accounts page
          </Link>{" "}
          to mark it.
        </ChartEmpty>
      ) : points.length === 0 ? (
        <ChartEmpty>
          The chart is drawn from your transactions.{" "}
          <Link href="/transactions" className={LINK}>
            Add your first one
          </Link>{" "}
          to see how your money changes over time.
        </ChartEmpty>
      ) : (
        <>
          <Summary points={points} growthIsGood={growthIsGood} />
          <Plot key={metric} label={label} points={points} danger={!growthIsGood} />
          <ChartNote>
            Worked out from your transactions. Balances you typed in and the value of things you own are only known
            as they are today, so changing one moves the whole line.
          </ChartNote>
          <PointTable label={label} points={points} />
        </>
      )}
    </ChartSection>
  );
}

function Summary({ points, growthIsGood }: { points: Point[]; growthIsGood: boolean }) {
  const first = points[0];
  const last = points[points.length - 1];
  const change = last.cents - first.cents;
  // A percentage of zero or of a negative amount doesn't mean anything.
  const percent = first.cents > 0 ? ` (${Math.abs((change / first.cents) * 100).toFixed(1)}%)` : "";
  const color = change === 0 ? "text-muted" : change > 0 === growthIsGood ? "text-ion" : "text-danger";

  return (
    <div className="mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <p className="font-hud text-4xl font-semibold break-words sm:text-5xl">{money.format(last.cents / 100)}</p>
      <p className="text-muted">
        <span className={`font-medium ${color}`}>
          {change === 0 ? "No change" : `${signedMoney(change)}${percent}`}
        </span>{" "}
        since {formatDate(fromDay(first.day))}
      </p>
    </div>
  );
}

function Plot({ label, points, danger }: { label: string; points: Point[]; danger: boolean }) {
  const [box, size] = useBoxSize();
  // The day under the pointer, or picked with the arrow keys.
  const [picked, setPicked] = useState<number | null>(null);
  const gradientId = useId();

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

          <AmountAxis ticks={ticks} y={y} width={size.width} />

          {dayTicks(firstDay, lastDay, plotWidth).map((day) => (
            <text
              key={day}
              x={x(day)}
              y={size.height - 8}
              textAnchor={day === firstDay ? "start" : day === lastDay ? "end" : "middle"}
              className="plot-tick"
            >
              {formatDayTick(day, lastDay - firstDay > 300)}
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
        <ChartTip x={x(active)} width={size.width}>
          <p className="font-hud text-lg font-semibold">{money.format(activeCents / 100)}</p>
          <p className="text-sm text-muted">{formatDate(fromDay(active))}</p>
        </ChartTip>
      )}
    </div>
  );
}

function PointTable({ label, points }: { label: string; points: Point[] }) {
  // Only the days it changed: a transaction on another kind of account leaves this figure alone.
  const rows = points.filter((point, i) => i === 0 || point.cents !== points[i - 1].cents).reverse();

  return (
    <ChartTable
      label={`${label} by date`}
      columns={["Date", label]}
      rows={rows.map(({ day, cents }) => ({ key: day, cells: [formatDate(fromDay(day)), money.format(cents / 100)] }))}
    />
  );
}

// Evenly spaced days, first and last included, as many as fit. At most one a month once labels show months.
function dayTicks(first: number, last: number, width: number): number[] {
  const span = last - first;
  const fit = Math.max(1, Math.floor(width / 120));
  const count = Math.min(fit, span > 300 ? Math.floor(span / 31) : span);
  return Array.from({ length: count + 1 }, (_, i) => Math.round(first + (span * i) / count));
}
