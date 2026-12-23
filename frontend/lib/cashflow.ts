import type { Transaction } from "@/lib/api";
import { toDay } from "@/lib/history";
import { toCents } from "@/lib/totals";

// What came in and went out from one day to another, both included. In cents, and expenses are positive.
export type CashFlow = { from: number; to: number; income: number; expenses: number };

const DAY_MS = 86_400_000;

// The first of the month, that many months after the month a day is in. Negative goes back.
export function monthStart(day: number, months = 0): number {
  const date = new Date(day * DAY_MS);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1) / DAY_MS;
}

// Days for up to a month, weeks for up to three, then calendar months, and years past five of them.
function nextStart(day: number, span: number): number {
  if (span <= 31) return day + 1;
  if (span <= 92) return day + 7;
  if (span <= 5 * 366) return monthStart(day, 1);
  return Date.UTC(new Date(day * DAY_MS).getUTCFullYear() + 1, 0, 1) / DAY_MS;
}

// Income and expenses for each stretch of a period, oldest first, including the ones where nothing happened.
// Transfers are left out: moving money between accounts, or paying off a card, neither earns nor spends any.
export function buildCashFlow(transactions: Transaction[], from: number, to: number, today: number): CashFlow[] {
  const flows: CashFlow[] = [];
  for (let start = from; start <= to; ) {
    const next = nextStart(start, to - from + 1);
    flows.push({ from: start, to: Math.min(next - 1, to), income: 0, expenses: 0 });
    start = next;
  }

  for (const { kind, date, amount } of transactions) {
    if (kind === "Transfer") continue;
    // The API allows a date one day ahead, for people ahead of UTC. It counts as today, as it does in the history.
    const day = Math.min(toDay(date), today);
    const flow = flows.find((flow) => flow.from <= day && day <= flow.to);
    if (flow) flow[kind === "Income" ? "income" : "expenses"] += toCents(amount);
  }
  return flows;
}

export function sumCashFlow(flows: CashFlow[]): { income: number; expenses: number } {
  return {
    income: flows.reduce((sum, flow) => sum + flow.income, 0),
    expenses: flows.reduce((sum, flow) => sum + flow.expenses, 0),
  };
}
