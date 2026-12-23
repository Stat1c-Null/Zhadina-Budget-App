import type { ReactNode } from "react";
import { StatCard, StatValue } from "@/components/StatCard";
import type { Account, Asset } from "@/lib/api";
import { money } from "@/lib/money";
import { totalsOf } from "@/lib/totals";

// Five cards in three columns: savings and investments start the second row.
// A card passed as children takes the sixth place, under Debts.
export function AccountTotals({
  accounts,
  assets,
  children,
}: {
  accounts: Account[];
  assets: Asset[];
  children?: ReactNode;
}) {
  const totals = totalsOf(accounts, assets);
  const cards = [
    { label: "Net worth", cents: totals.netWorth },
    { label: "Assets", cents: totals.assets },
    { label: "Debts", cents: totals.debts },
    { label: "Savings", cents: totals.savings },
    { label: "Investments", cents: totals.investments },
  ];

  return (
    <section aria-label="Totals" className="mt-8 grid gap-4 sm:grid-cols-3">
      {cards.map(({ label, cents }, i) => (
        <StatCard key={label} label={label} lead={i === 0} negative={cents < 0}>
          <StatValue negative={cents < 0}>{money.format(cents / 100)}</StatValue>
        </StatCard>
      ))}
      {children}
    </section>
  );
}
