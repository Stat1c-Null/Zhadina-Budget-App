"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { resetAccount, resetSettings } from "@/lib/api";

export function Reset({ onAccountReset, onSettingsReset }: {
  onAccountReset: () => void;
  onSettingsReset: () => void;
}) {
  return (
    <section className="mt-8" aria-labelledby="reset">
      <h2 id="reset" className="text-xl font-semibold">Reset</h2>
      <ul className="mt-5 rounded-2xl border border-border bg-surface px-4 sm:px-6">
        <ResetRow
          title="Reset settings"
          description="Put the settings on this page and your transaction categories back to the defaults."
          warning="Your earnings before Zhadina will be cleared, cash will no longer count as savings, and categories you added or renamed will be removed. Transactions in those categories will have no category. Accounts, transactions and balances will stay."
          done="Settings and categories are back to the defaults."
          reset={resetSettings}
          onReset={onSettingsReset}
        />
        <ResetRow
          title="Reset account"
          description="Start again from zero. Your login, settings and categories stay."
          warning="All your accounts, transactions and assets will be permanently deleted. You can't undo this."
          done="Your accounts, transactions and assets were deleted."
          reset={resetAccount}
          onReset={onAccountReset}
        />
      </ul>
    </section>
  );
}

function ResetRow({ title, description, warning, done, reset, onReset }: {
  title: string;
  description: string;
  warning: string;
  done: string;
  reset: () => Promise<void>;
  onReset: () => void;
}) {
  const [mode, setMode] = useState<"view" | "confirm" | "done">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await reset();
      setMode("done");
      onReset();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <li className="border-t border-border py-5 first:border-t-0">
      <h3 className="font-medium">{title}</h3>
      <p className="mb-3 text-sm text-muted">{mode === "confirm" ? warning : description}</p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap items-center gap-2">
        {mode === "confirm" ? (
          <>
            <Button variant="danger" disabled={busy} onClick={confirm}>
              {busy ? "Resetting…" : `Confirm ${title.toLowerCase()}`}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => { setError(null); setMode("view"); }}>
              Cancel
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setMode("confirm")}>{title}</Button>
        )}
        <p role="status" className="text-sm text-muted">{mode === "done" ? done : ""}</p>
      </div>
    </li>
  );
}
