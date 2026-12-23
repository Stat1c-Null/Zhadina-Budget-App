"use client";

import { Link } from "wouter";
import { useId, useState, type PointerEvent } from "react";
import type { Transaction } from "@/lib/api";
import { buildCashFlow, monthStart, sumCashFlow, type CashFlow as Flow } from "@/lib/cashflow";
import { fromDay, monthsBefore, toDay } from "@/lib/history";
import { money, signedMoney } from "@/lib/money";
import { formatDate, formatDates, localToday } from "@/lib/transactions";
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

// The longer ranges start on the first of a month and 3M is 13 whole weeks, so no bar starts out short
// and makes it look as if the money grew after it. `first` is the day of the oldest income or expense.
const RANGES: { label: string; name: string; start: (today: number, first: number) => number }[] = [
  { label: "1M", name: "1 month", start: (today) => monthsBefore(today, 1) + 1 },
  { label: "3M", name: "3 months", start: (today) => today - 90 },
  { label: "6M", name: "6 months", start: (today) => monthStart(today, -5) },
  { label: "1Y", name: "1 year", start: (today) => monthStart(today, -11) },
  { label: "All", name: "All time", start: (_, first) => first },
];

type Range = (typeof RANGES)[number];
type Dates = { from: string; to: string };

export function CashFlow({ transactions }: { transactions: Transaction[] }) {
  // A range button, or the two dates as they were typed.
  const [picked, setPicked] = useState<Range | Dates>(RANGES[2]);

  const today = localToday();
  const lastDay = toDay(today);
  const days = transactions.filter(({ kind }) => kind !== "Transfer").map(({ date }) => toDay(date));
  const firstDay = Math.min(...days, lastDay);
  const earliest = fromDay(Math.min(firstDay, toDay("2000-01-01")));

  const range = "start" in picked ? picked : null;
  const dates = "start" in picked ? { from: fromDay(picked.start(lastDay, firstDay)), to: today } : picked;
  const problem = problemWith(dates, earliest, today);

  return (
    <ChartSection title="Cash flow">
      {days.length === 0 ? (
        <ChartEmpty>
          Income and expenses show up here once you record them.{" "}
          <Link href="/transactions" className={LINK}>
            Add your first one
          </Link>{" "}
          to see whether you earn more than you spend.
        </ChartEmpty>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-x-4 gap-y-3">
              <DateInput
                label="From"
                value={dates.from}
                min={earliest}
                max={today}
                onChange={(from) => setPicked({ ...dates, from })}
              />
              <DateInput
                label="To"
                value={dates.to}
                min={earliest}
                max={today}
                onChange={(to) => setPicked({ ...dates, to })}
              />
            </div>
            <RangeButtons ranges={RANGES} picked={range} onPick={(picked: Range) => setPicked(picked)} />
          </div>

          {problem ? (
            <ChartEmpty>{problem}</ChartEmpty>
          ) : (
            <Flows flows={buildCashFlow(transactions, toDay(dates.from), toDay(dates.to), lastDay)} {...dates} />
          )}
        </>
      )}
    </ChartSection>
  );
}

// Typing a date passes through ones that aren't meant yet, so this explains instead of correcting them.
function problemWith({ from, to }: Dates, earliest: string, today: string): string | null {
  if (!from || !to) return "Pick both dates to see your income and expenses.";
  if (from < earliest) return `Pick a start date from ${formatDate(earliest)} on.`;
  if (to > today) return "The end date is in the future. Pick today or earlier.";
  if (from > to) return "The start date is after the end date.";
  return null;
}

function DateInput({
  label,
  onChange,
  ...input
}: {
  label: string;
  value: string;
  min: string;
  max: string;
  onChange: (date: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      {label}
      <input type="date" {...input} onChange={(event) => onChange(event.target.value)} className="chart-date hud-cut" />
    </label>
  );
}

function Flows({ flows, from, to }: { flows: Flow[] } & Dates) {
  const { income, expenses } = sumCashFlow(flows);

  if (income === 0 && expenses === 0) {
    return <ChartEmpty>No income or expenses recorded for {formatDates(from, to)}.</ChartEmpty>;
  }

  const net = income - expenses;
  // By day the difference is just that day's one or two payments, so a line would only trace spikes around the bars.
  const withLine = flows.some((flow) => flow.to > flow.from);
  const verdict =
    net > 0 ? "You earned more than you spent" : net < 0 ? "You spent more than you earned" : "You spent all you earned";

  return (
    <>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div>
          <Mark mark={withLine ? "net" : null} label="Difference" />
          <p className={`font-hud text-4xl font-semibold break-words sm:text-5xl ${net < 0 ? "text-danger" : ""}`}>
            {signedMoney(net)}
          </p>
          <p className="mt-1 text-muted">
            {verdict}, {formatDates(from, to)}
          </p>
        </div>
        {/* With the difference on the left, these double as the chart's legend. */}
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Figure mark="income" label="Income" value={money.format(income / 100)} />
          <Figure mark="expenses" label="Expenses" value={money.format(expenses / 100)} />
        </dl>
      </div>

      {/* The key drops the picked bar and replays the animation when the dates change. */}
      <Bars key={`${from} ${to}`} flows={flows} withLine={withLine} />

      <ChartNote>
        Counts the income and expenses you recorded. Transfers between your accounts and balances you typed in aren’t
        part of it.
      </ChartNote>
      <ChartTable
        label="Income and expenses by date"
        columns={["Dates", "Income", "Expenses", "Difference"]}
        rows={flows
          .map((flow) => ({
            key: flow.from,
            cells: [
              datesOf(flow),
              money.format(flow.income / 100),
              money.format(flow.expenses / 100),
              signedMoney(flow.income - flow.expenses),
            ],
          }))
          .reverse()}
      />
    </>
  );
}

const datesOf = (flow: Flow) => formatDates(fromDay(flow.from), fromDay(flow.to));

function Mark({ mark, label }: { mark: string | null; label: string }) {
  return (
    <span className="flex items-center gap-2 text-sm text-muted">
      {mark && <span aria-hidden="true" className="flow-mark" data-mark={mark} />}
      {label}
    </span>
  );
}

function Figure({ mark, label, value }: { mark: string; label: string; value: string }) {
  return (
    <div>
      <dt>
        <Mark mark={mark} label={label} />
      </dt>
      <dd className="font-hud text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Bars({ flows, withLine }: { flows: Flow[]; withLine: boolean }) {
  const [box, size] = useBoxSize();
  const [picked, setPicked] = useState<number | null>(null);
  const clipId = useId();

  const plotWidth = size.width - MARGIN.left - MARGIN.right;
  const plotBottom = size.height - MARGIN.bottom;
  const ticks = niceTicks([0, ...flows.map((flow) => flow.income), ...flows.map((flow) => -flow.expenses)]);
  const low = ticks[0];
  const high = ticks[ticks.length - 1];

  const slot = plotWidth / flows.length;
  const barWidth = Math.max(Math.min(slot * 0.6, 36), 1);
  const x = (i: number) => MARGIN.left + (i + 0.5) * slot;
  const y = (cents: number) => plotBottom - ((cents - low) / (high - low)) * (plotBottom - MARGIN.top);

  // Dates need about 80px each, so only every few bars get one.
  const labelEvery = Math.ceil(80 / slot);
  // Past 92 days buildCashFlow goes by month or longer.
  const months = flows[flows.length - 1].to - flows[0].from >= 92;

  const line = flows.map((flow, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(flow.income - flow.expenses)}`).join("");
  const active = picked === null ? null : flows[picked];

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - bounds.left;
    event.currentTarget.style.setProperty("--x", `${px}px`);
    event.currentTarget.style.setProperty("--y", `${event.clientY - bounds.top}px`);
    setPicked(Math.min(Math.max(Math.floor((px - MARGIN.left) / slot), 0), flows.length - 1));
  }

  const spoken = active ?? flows[flows.length - 1];

  return (
    <div
      ref={box}
      className="plot relative mt-6 h-80 sm:h-[26rem]"
      onPointerMove={onPointerMove}
      onPointerDown={onPointerMove}
      onPointerLeave={() => setPicked(null)}
    >
      <div aria-hidden="true" className="plot-grid" />
      {/* Gives the keyboard and screen readers the same readout as the pointer. */}
      <input
        type="range"
        aria-label="Income and expenses by date"
        aria-valuetext={`${datesOf(spoken)}: income ${money.format(spoken.income / 100)}, expenses ${money.format(spoken.expenses / 100)}, difference ${signedMoney(spoken.income - spoken.expenses)}`}
        min={0}
        max={flows.length - 1}
        value={picked ?? flows.length - 1}
        onChange={(event) => setPicked(Number(event.target.value))}
        onFocus={(event) => event.target.matches(":focus-visible") && setPicked(flows.length - 1)}
        onBlur={() => setPicked(null)}
        className="plot-keys"
      />

      {size.width > 0 && (
        <svg aria-hidden="true" width={size.width} height={size.height} className="absolute inset-0">
          {picked !== null && (
            <rect
              x={MARGIN.left + picked * slot}
              y={MARGIN.top}
              width={slot}
              height={plotBottom - MARGIN.top}
              className="flow-column"
            />
          )}

          <AmountAxis ticks={ticks} y={y} width={size.width} />

          {flows.map(
            (flow, i) =>
              // Counted back from the newest bar, so that one always has its date.
              (flows.length - 1 - i) % labelEvery === 0 && (
                <text key={flow.from} x={x(i)} y={size.height - 8} textAnchor="middle" className="plot-tick">
                  {formatDayTick(flow.from, months)}
                </text>
              ),
          )}

          {/* The bars grow out of the zero line. */}
          <g className="flow-bars" style={{ transformOrigin: `0 ${y(0)}px` }}>
            {flows.map((flow, i) => (
              <g key={flow.from} opacity={picked === null || picked === i ? 1 : 0.45}>
                {flow.income > 0 && (
                  <path d={bar(x(i), y(0) - 1, y(flow.income), barWidth)} className="flow-bar" data-mark="income" />
                )}
                {flow.expenses > 0 && (
                  <path d={bar(x(i), y(0) + 1, y(-flow.expenses), barWidth)} className="flow-bar" data-mark="expenses" />
                )}
              </g>
            ))}
          </g>

          {withLine && (
            <>
              <clipPath id={clipId}>
                <rect x={0} y={0} width={size.width} height={size.height} className="flow-reveal" />
              </clipPath>
              <g clipPath={`url(#${clipId})`}>
                <path d={line} className="flow-line-gap" />
                <path d={line} className="flow-line" />
              </g>
            </>
          )}
          {withLine && active && (
            <circle cx={x(picked!)} cy={y(active.income - active.expenses)} r={5} className="flow-dot" />
          )}
        </svg>
      )}

      {size.width > 0 && active && (
        <ChartTip x={x(picked!)} width={size.width} clear={barWidth / 2}>
          <p className="text-sm text-muted">{datesOf(active)}</p>
          <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 text-sm tabular-nums">
            <dt>Income</dt>
            <dd className="text-right">{money.format(active.income / 100)}</dd>
            <dt>Expenses</dt>
            <dd className="text-right">{money.format(active.expenses / 100)}</dd>
            <dt className="font-semibold">Difference</dt>
            <dd className="text-right font-semibold">{signedMoney(active.income - active.expenses)}</dd>
          </dl>
        </ChartTip>
      )}
    </div>
  );
}

// A bar from the zero line to `end`, with its far right corner cut off like the app's cards.
function bar(center: number, zero: number, end: number, width: number): string {
  // A tiny amount still shows as a sliver.
  const height = Math.max(Math.abs(end - zero), 1);
  const away = end < zero ? -1 : 1;
  const cut = Math.min(width / 3, height, 8);
  const left = center - width / 2;
  return `M${left},${zero}v${away * height}h${width - cut}l${cut},${-away * cut}V${zero}Z`;
}
