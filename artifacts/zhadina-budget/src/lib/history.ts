import { netBalance } from "@/lib/accounts";
import type { Account, Asset, Transaction } from "@/lib/api";
import { toCents, totalsOf, type Totals } from "@/lib/totals";

// The totals at the end of a day. A day is a count of days since 1970, so days can be subtracted and compared.
export type HistoryPoint = { day: number; totals: Totals };

const DAY_MS = 86_400_000;

export const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
export const fromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

// The same day of the month, that many months earlier, or the month's last day if it's shorter.
export function monthsBefore(day: number, months: number): number {
  const date = new Date(day * DAY_MS);
  const lastOfMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months + 1, 0));
  return Date.UTC(
    lastOfMonth.getUTCFullYear(),
    lastOfMonth.getUTCMonth(),
    Math.min(date.getUTCDate(), lastOfMonth.getUTCDate()),
  ) / DAY_MS;
}

// Only today's balances are stored, so the past is worked out backwards: start from today and undo each
// transaction. That can't see changes made any other way: a balance edited by hand, an asset's value, or the day
// an account was added all count as if they had always been so.
// Oldest first: the day before the first transaction, each day with one, and today. Empty without transactions.
export function buildHistory(
  accounts: Account[],
  assets: Asset[],
  transactions: Transaction[],
  today: string,
): HistoryPoint[] {
  if (transactions.length === 0) return [];

  const net = new Map(accounts.map((account) => [account.id, toCents(netBalance(account))]));
  const snapshot = (day: number): HistoryPoint => ({ day, totals: totalsOf(accounts, assets, (a) => net.get(a.id)!) });
  // In net terms money leaving lowers every account alike, credit cards included, so no card rule is needed here.
  const move = (id: string | null, cents: number) => {
    if (id !== null && net.has(id)) net.set(id, net.get(id)! + cents);
  };

  // The API allows a date one day ahead, for people ahead of UTC. The stored balance already includes it.
  const lastDay = toDay(today);
  const byDay = new Map<number, Transaction[]>();
  for (const transaction of transactions) {
    const day = Math.min(toDay(transaction.date), lastDay);
    byDay.set(day, [...(byDay.get(day) ?? []), transaction]);
  }
  const days = [...byDay.keys()].sort((a, b) => b - a);

  const points = days[0] === lastDay ? [] : [snapshot(lastDay)];
  for (const day of days) {
    points.push(snapshot(day));
    for (const { kind, accountId, toAccountId, amount } of byDay.get(day)!) {
      const cents = toCents(amount);
      move(accountId, kind === "Income" ? -cents : cents);
      move(toAccountId, -cents);
    }
  }
  points.push(snapshot(days[days.length - 1] - 1));
  return points.reverse();
}

// The last point on or before a day: the totals hold until the next transaction.
export function pointAt<P extends { day: number }>(points: P[], day: number): P {
  let found = points[0];
  for (const point of points) {
    if (point.day > day) break;
    found = point;
  }
  return found;
}

// The part from a day on, starting with what the totals were that day. A history that starts later stays whole,
// so the chart never shows days nothing is known about.
export function since(points: HistoryPoint[], from: number): HistoryPoint[] {
  if (points.length === 0 || points[0].day >= from) return points;
  return [{ ...pointAt(points, from), day: from }, ...points.filter((point) => point.day > from)];
}
