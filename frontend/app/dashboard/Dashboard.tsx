"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { accountsForTotals } from "@/lib/totals";
import { AccountTotals } from "@/components/AccountTotals";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { StatCard, StatValue } from "@/components/StatCard";
import {
  getDashboardCardOrder,
  getSettings,
  listAccounts,
  listAssets,
  listTransactions,
  type Account,
  type Asset,
  type Settings,
  type Transaction,
} from "@/lib/api";
import { money } from "@/lib/money";
import { Analytics } from "./Analytics";
import { CashFlow } from "./CashFlow";
import { LINK } from "./chart";

export function Dashboard() {
  return (
    <AppShell wide>
      {(user) => (
        <>
          <h1 className="text-3xl font-semibold break-words">Welcome, {user.email}</h1>
          <p className="mt-2 text-muted">This is your dashboard.</p>

          <Overview />
        </>
      )}
    </AppShell>
  );
}

function Overview() {
  const [data, setData] = useState<{
    accounts: Account[];
    assets: Asset[];
    transactions: Transaction[];
    settings: Settings;
    dashboardOrder: string[];
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listAccounts(), listAssets(), listTransactions(), getSettings(), getDashboardCardOrder()]).then(
      ([accounts, assets, transactions, settings, dashboardOrder]) =>
        setData({ accounts, assets, transactions, settings, dashboardOrder }),
      (error) => setLoadError(errorMessage(error)),
    );
  }, []);

  if (loadError) {
    return (
      <div className="mt-8 flex flex-col items-start gap-4">
        <ErrorMessage>{loadError}</ErrorMessage>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

  if (!data) {
    return <p className="mt-8 text-muted">Loading…</p>;
  }

  const { assets, transactions, settings } = data;
  const accounts = accountsForTotals(data.accounts, settings.includeCashInSavings);

  const earned = (
    <StatCard label="Earned before Zhadina">
      {settings.priorEarnings === null ? (
        <p className="mt-2 text-muted">
          Not set.{" "}
          <Link href="/settings" className={LINK}>
            Add it in Settings
          </Link>
        </p>
      ) : (
        <StatValue>{money.format(settings.priorEarnings)}</StatValue>
      )}
    </StatCard>
  );

  if (accounts.length === 0 && assets.length === 0) {
    return (
      <>
        <p className="mt-8 text-muted">
          Nothing here yet. Add{" "}
          <Link href="/accounts" className={LINK}>
            an account
          </Link>{" "}
          or{" "}
          <Link href="/assets" className={LINK}>
            something you own
          </Link>{" "}
          to see your net worth, assets, debts, savings and investments.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">{earned}</div>
      </>
    );
  }

  return (
    <>
      <AccountTotals accounts={accounts} assets={assets} dashboardOrder={data.dashboardOrder}>
        {earned}
      </AccountTotals>
      <Analytics accounts={accounts} assets={assets} transactions={transactions} />
      <CashFlow transactions={transactions} />
    </>
  );
}
