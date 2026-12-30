import { netBalance } from "@/lib/accounts";
import type { Account, Asset } from "@/lib/api";

export type Totals = { netWorth: number; assets: number; debts: number; savings: number; investments: number };

// Whole cents: adding decimal dollars directly drifts (0.1 + 0.2 !== 0.3).
export const toCents = (dollars: number) => Math.round(dollars * 100);

// Apply the preference to cards and history without changing saved account purposes.
export function accountsForTotals(accounts: Account[], includeCashInSavings: boolean): Account[] {
  if (!includeCashInSavings) return accounts;
  return accounts.map((account) =>
    account.type === "Cash" && account.purpose === "Spending" ? { ...account, purpose: "Savings" } : account,
  );
}

// The one place that decides what counts toward each total, so the cards and the chart can't disagree. In cents.
// Accounts count as assets or debts by the sign of their net balance: a credit card always counts as debt,
// and any other account does when it's overdrawn (see netBalance). Things the user owns add their full value to assets.
// Savings and investments add up every account the user marked that way. Credit cards can't be marked.
// `netCents` gives an account's net balance; the chart passes past ones.
export function totalsOf(
  accounts: Account[],
  assets: Asset[],
  netCents: (account: Account) => number = (account) => toCents(netBalance(account)),
): Totals {
  const totals: Totals = { netWorth: 0, assets: 0, debts: 0, savings: 0, investments: 0 };
  for (const account of accounts) {
    const cents = netCents(account);
    if (cents >= 0) totals.assets += cents;
    else totals.debts += cents;
    if (account.purpose === "Savings") totals.savings += cents;
    else if (account.purpose === "Investment") totals.investments += cents;
  }
  for (const asset of assets) totals.assets += toCents(asset.value);
  totals.netWorth = totals.assets + totals.debts;
  return totals;
}
