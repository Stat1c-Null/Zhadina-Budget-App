import { Fragment, type ReactNode } from "react";
import { SortableCards } from "@/components/SortableCards";
import { StatCard, StatValue } from "@/components/StatCard";
import { saveDashboardCardOrder } from "@/lib/api";
import type { Account, Asset } from "@/lib/api";
import { money } from "@/lib/money";
import { totalsOf } from "@/lib/totals";

export function AccountTotals({
  accounts,
  assets,
  children,
  dashboardOrder,
}: {
  accounts: Account[];
  assets: Asset[];
  children?: ReactNode;
  dashboardOrder?: string[];
}) {
  const totals = totalsOf(accounts, assets);
  const cards = [
    { id: "net-worth", name: "Net worth", cents: totals.netWorth },
    { id: "assets", name: "Assets", cents: totals.assets },
    { id: "debts", name: "Debts", cents: totals.debts },
    { id: "savings", name: "Savings", cents: totals.savings },
    { id: "investments", name: "Investments", cents: totals.investments },
  ].map<{ id: string; name: string; content: ReactNode }>(({ id, name, cents }) => ({
    id,
    name,
    content: (
      <StatCard label={name} lead={id === "net-worth"} negative={cents < 0}>
        <StatValue negative={cents < 0}>{money.format(cents / 100)}</StatValue>
      </StatCard>
    ),
  }));
  if (children) cards.push({ id: "earned", name: "Earned before Zhadina", content: children });

  if (dashboardOrder) {
    return (
      <section aria-label="Totals" className="mt-8">
        <SortableCards
          items={cards}
          label="Dashboard totals"
          className="grid gap-4 sm:grid-cols-3"
          initialOrder={dashboardOrder}
          saveOrder={saveDashboardCardOrder}
          renderCard={(card) => card.content}
        />
      </section>
    );
  }

  return (
    <section aria-label="Totals" className="mt-8 grid gap-4 sm:grid-cols-3">
      {cards.map(({ id, content }) => <Fragment key={id}>{content}</Fragment>)}
    </section>
  );
}
