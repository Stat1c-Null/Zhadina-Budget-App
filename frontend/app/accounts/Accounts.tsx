"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AccountTotals } from "@/components/AccountTotals";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { HelpTip } from "@/components/HelpTip";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { netBalance } from "@/lib/accounts";
import {
  ApiError,
  createAccount,
  deleteAccount,
  listAccounts,
  listAssets,
  updateAccount,
  type Account,
  type AccountPurpose,
  type AccountType,
  type Asset,
  type FieldErrors,
} from "@/lib/api";
import { money } from "@/lib/money";

// Also sets the order of the options in the form.
const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  Bank: "Bank",
  Cash: "Cash",
  Investment: "Investment",
  RothIra: "Roth IRA",
  TraditionalIra: "Traditional IRA",
  Retirement401k: "401(k)",
  CreditCard: "Credit card",
  Other: "Other",
};

// The purposes that get a checkbox, in form order. Spending has none: it's what an account is with neither ticked.
const MARKED_PURPOSES: { purpose: Exclude<AccountPurpose, "Spending">; label: string }[] = [
  { purpose: "Savings", label: "Savings" },
  { purpose: "Investment", label: "Investment" },
];

const NEW_ACCOUNT = "new";

export function Accounts() {
  return <AppShell>{() => <AccountList />}</AppShell>;
}

function AccountList() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  // Only for the totals, so net worth reads the same here as on the dashboard.
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Which form is open: an account's id, NEW_ACCOUNT, or none. One at a time keeps field ids unique.
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listAccounts(), listAssets()]).then(
      ([accounts, assets]) => {
        setAccounts(accounts);
        setAssets(assets);
      },
      (error) => setLoadError(errorMessage(error)),
    );
  }, []);

  function onSaved(saved: Account) {
    setAccounts((current) =>
      current?.some((account) => account.id === saved.id)
        ? current.map((account) => (account.id === saved.id ? saved : account))
        : [...(current ?? []), saved],
    );
    setEditing(null);
  }

  function onDeleted(id: string) {
    setAccounts((current) => current?.filter((account) => account.id !== id) ?? null);
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-4">
        <ErrorMessage>{loadError}</ErrorMessage>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

  if (!accounts) {
    return <p className="text-muted">Loading…</p>;
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Accounts</h1>
        {editing !== NEW_ACCOUNT && <Button onClick={() => setEditing(NEW_ACCOUNT)}>Add account</Button>}
      </div>

      {(accounts.length > 0 || assets.length > 0) && <AccountTotals accounts={accounts} assets={assets} />}

      {editing === NEW_ACCOUNT && (
        <section aria-label="Add account" className="mt-8 rounded-2xl border border-border bg-surface p-6">
          <AccountForm onSaved={onSaved} onCancel={() => setEditing(null)} />
        </section>
      )}

      {accounts.length === 0 && editing !== NEW_ACCOUNT && (
        <p className="mt-8 text-muted">Add your first account and set how much money is in it.</p>
      )}

      {accounts.length > 0 && (
        <ul className="mt-8 divide-y divide-border rounded-2xl border border-border bg-surface">
          {accounts.map((account) => (
            <li key={account.id} className="px-6 py-4">
              {editing === account.id ? (
                <AccountForm account={account} onSaved={onSaved} onCancel={() => setEditing(null)} />
              ) : (
                <AccountRow
                  account={account}
                  onEdit={() => setEditing(account.id)}
                  onDeleted={() => onDeleted(account.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function AccountRow({
  account,
  onEdit,
  onDeleted,
}: {
  account: Account;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const marked = MARKED_PURPOSES.find(({ purpose }) => purpose === account.purpose);
  const net = netBalance(account);

  async function onDelete() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(account.id);
      onDeleted();
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-40">
          <p className="font-medium break-words">{account.name}</p>
          <p className="text-sm text-muted">
            {ACCOUNT_TYPE_LABELS[account.type]}
            {marked && ` · ${marked.label}`}
          </p>
        </div>
        {/* Shown the way it counts in the totals, so a credit card reads as money owed. */}
        <span className={`text-xl tabular-nums ${net < 0 ? "text-danger" : ""}`}>{money.format(net)}</span>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Its transactions are deleted too.</span>
            <Button variant="danger" onClick={onDelete} disabled={busy}>
              {busy ? "Deleting…" : "Confirm delete"}
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Keep
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onEdit} aria-label={`Edit ${account.name}`}>
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(true)} aria-label={`Delete ${account.name}`}>
              Delete
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

function AccountForm({
  account,
  onSaved,
  onCancel,
}: {
  account?: Account;
  onSaved: (account: Account) => void;
  onCancel: () => void;
}) {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Held in state so ticking one box can untick the other: an account is savings or investment, never both.
  const [purpose, setPurpose] = useState<AccountPurpose>(account?.purpose ?? "Spending");
  const purposeErrors = fieldErrors.purpose;
  // Tracked so a credit card can relabel the balance and hide "Mark as": its balance is debt, never savings.
  const [type, setType] = useState<AccountType | "">(account?.type ?? "");
  const isCreditCard = type === "CreditCard";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const balance = String(form.get("balance") ?? "").trim();
    const input = {
      name: String(form.get("name") ?? ""),
      type: String(form.get("type") ?? "") as AccountType | "",
      balance: balance === "" ? null : Number(balance),
      // The boxes keep their state while hidden, so switching back from credit card restores them.
      purpose: isCreditCard ? ("Spending" as const) : purpose,
    };

    setFieldErrors({});
    setFormError(null);
    setBusy(true);
    try {
      onSaved(await (account ? updateAccount(account.id, input) : createAccount(input)));
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError(errorMessage(error));
      }
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="grid gap-x-4 sm:grid-cols-[1fr_11rem_10rem]">
        <TextField
          label="Account name"
          name="name"
          defaultValue={account?.name}
          maxLength={100}
          autoComplete="off"
          autoFocus
          required
          errors={fieldErrors.name}
        />
        <SelectField
          label="Account type"
          name="type"
          defaultValue={account?.type ?? ""}
          onChange={(event) => setType(event.target.value as AccountType | "")}
          required
          errors={fieldErrors.type}
        >
          <option value="" disabled>
            Choose a type
          </option>
          {Object.entries(ACCOUNT_TYPE_LABELS).map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          label={isCreditCard ? "Amount owed" : "Balance"}
          name="balance"
          type="number"
          step="0.01"
          inputMode="decimal"
          defaultValue={account?.balance.toFixed(2)}
          hint={isCreditCard ? "Enter a negative amount if the card is overpaid." : undefined}
          required
          errors={fieldErrors.balance}
        />
      </div>

      {/* Named by the "Mark as" text alone, so the help button inside the legend doesn't join the group's name. */}
      <fieldset
        className="mb-4"
        hidden={isCreditCard}
        aria-labelledby="purpose-legend"
        aria-describedby={purposeErrors?.length ? "purpose-error" : undefined}
      >
        <legend className="mb-1 text-sm font-medium">
          {/* relative: the help text lines up with the legend's left edge, which keeps it on screen on phones. */}
          <span className="relative inline-flex items-center gap-1">
            <span id="purpose-legend">Mark as</span>
            <HelpTip label="What do Savings and Investment mean?">
              <span className="block">
                <strong>Savings</strong> is money you set aside and keep easy to reach, like an emergency fund or a
                savings account.
              </span>
              <span className="block">
                <strong>Investment</strong> is money you put into stocks, funds or retirement accounts to grow over
                time. Its value can go down as well as up.
              </span>
              <span className="block">
                Ticking one adds this account to the Savings or Investments total. An account can be one or the other,
                not both. Leave both unticked for everyday spending money.
              </span>
            </HelpTip>
          </span>
        </legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {MARKED_PURPOSES.map(({ purpose: value, label }) => (
            <label key={value} className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                name="purpose"
                value={value}
                checked={purpose === value}
                onChange={(event) => setPurpose(event.target.checked ? value : "Spending")}
                className="size-4 cursor-pointer accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
        {purposeErrors?.length ? (
          <ul id="purpose-error" className="mt-1 text-sm text-danger">
            {purposeErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        ) : null}
      </fieldset>

      {formError && <ErrorMessage>{formError}</ErrorMessage>}

      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : account ? "Save changes" : "Add account"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
