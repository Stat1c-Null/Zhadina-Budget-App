"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { FormButtons } from "@/components/FormButtons";
import type { IconName } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { RecordList, RecordRow, type Tone } from "@/components/RecordRow";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { netBalance } from "@/lib/accounts";
import {
  ApiError,
  createTransaction,
  deleteTransaction,
  getTransactionPage,
  listAccounts,
  listCategories,
  updateTransaction,
  type Account,
  type FieldErrors,
  type Transaction,
  type Category,
  type TransactionChange,
  type TransactionInput,
  type TransactionPage,
} from "@/lib/api";
import { money } from "@/lib/money";
import {
  KIND_LABELS,
  formatDate,
  localToday,
  withNewBalances,
  type EntryKind,
} from "@/lib/transactions";

const ENTRY_KINDS: EntryKind[] = ["Expense", "Income"];

// How each kind reads in the history: money out, money in, or money that only moved.
const KIND_LOOKS = {
  Expense: { icon: "arrowOut", tone: "loss", sign: "-" },
  Income: { icon: "arrowIn", tone: "gain", sign: "+" },
  Transfer: { icon: "swap", tone: "quiet", sign: "" },
} satisfies Record<Transaction["kind"], { icon: IconName; tone: Tone; sign: string }>;

// Which modal is open. `transaction` is set when editing. Only one is mounted at a time, which keeps field ids unique.
type OpenModal = { form: "entry" | "transfer"; transaction?: Transaction } | null;

export function Transactions() {
  return <AppShell>{() => <TransactionList />}</AppShell>;
}

function TransactionList() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [history, setHistory] = useState<TransactionPage | null>(null);
  const [loading, setLoading] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const latestRequest = useRef(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modal, setModal] = useState<OpenModal>(null);

  useEffect(() => {
    let active = true;
    Promise.all([listAccounts(), getTransactionPage(1), listCategories()]).then(
      ([loadedAccounts, firstPage, loadedCategories]) => {
        if (!active) return;
        setAccounts(loadedAccounts);
        setHistory(firstPage);
        setCategories(loadedCategories);
      },
      (error) => {
        if (active) setLoadError(errorMessage(error));
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function loadPage(number: number, moveToTop = false) {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const result = await getTransactionPage(number);
      if (request !== latestRequest.current) return;
      setHistory(result);
      if (moveToTop) {
        heading.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    } catch (error) {
      if (request === latestRequest.current) setLoadError(errorMessage(error));
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-4">
        <ErrorMessage>{loadError}</ErrorMessage>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

  if (!accounts || !history) {
    return <p className="text-muted">Loading…</p>;
  }

  const { transactions, page, totalPages } = history;

  // A write can move rows across page boundaries. Let the server refill the page.
  function refresh(changed: Account[], targetPage: number) {
    setAccounts((current) => current && withNewBalances(current, changed));
    void loadPage(targetPage, targetPage !== page);
  }

  function onSaved({ accounts: changed }: TransactionChange) {
    refresh(changed, modal?.transaction ? page : 1);
  }

  const accountName = (id: string | null) => accounts.find((account) => account.id === id)?.name ?? "Deleted account";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold">
          Transactions
        </h1>
        <div className="flex flex-wrap gap-2">
          <Button icon="plus" onClick={() => setModal({ form: "entry" })} disabled={accounts.length === 0}>
            Add transaction
          </Button>
          <Button
            variant="secondary"
            icon="swap"
            onClick={() => setModal({ form: "transfer" })}
            disabled={accounts.length < 2 || !accounts.some(canTransferFrom)}
          >
            Transfer
          </Button>
        </div>
      </div>

      {accounts.length === 0 && (
        <p className="mt-8 text-muted">
          Add an account first on the{" "}
          <Link href="/accounts" className="text-text underline underline-offset-2 hover:text-primary">
            Accounts page
          </Link>
          , then record its transactions here.
        </p>
      )}
      {accounts.length === 1 && <p className="mt-2 text-sm text-muted">Transfers need at least two accounts.</p>}
      {accounts.length > 1 && !accounts.some(canTransferFrom) && (
        <p className="mt-2 text-sm text-muted">Transfers need an account that isn&apos;t a credit card.</p>
      )}

      {accounts.length > 0 && transactions.length === 0 && (
        <p className="mt-8 text-muted">No transactions yet. Add an expense or income, or record a transfer.</p>
      )}

      {transactions.length > 0 && (
        <RecordList label="Transaction history">
          {transactions.map((transaction) => (
            <li key={transaction.id}>
              <TransactionRow
                transaction={transaction}
                accountName={accountName}
                categoryLabel={categories.find((c) => c.id === transaction.categoryId)?.name}
                onEdit={() =>
                  setModal({ form: transaction.kind === "Transfer" ? "transfer" : "entry", transaction })
                }
                onDeleted={(changed) => refresh(changed, page)}
              />
            </li>
          ))}
        </RecordList>
      )}

      {totalPages > 1 && (
        <nav aria-label="Transaction pages" aria-busy={loading} className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button variant="secondary" disabled={loading || page === 1} onClick={() => loadPage(page - 1, true)}>
            Previous
          </Button>
          <span role="status" className="text-sm text-muted tabular-nums">
            Page {page} of {totalPages}
          </span>
          <Button variant="secondary" disabled={loading || page === totalPages} onClick={() => loadPage(page + 1, true)}>
            Next
          </Button>
        </nav>
      )}

      {modal?.form === "entry" && (
        <Modal title={modal.transaction ? "Edit transaction" : "Add transaction"} onClose={() => setModal(null)}>
          {(close) => (
            <EntryForm
              categories={categories}
              accounts={accounts}
              transaction={modal.transaction}
              onSaved={(change) => {
                onSaved(change);
                close();
              }}
              onCancel={close}
            />
          )}
        </Modal>
      )}
      {modal?.form === "transfer" && (
        <Modal title={modal.transaction ? "Edit transfer" : "Transfer between accounts"} onClose={() => setModal(null)}>
          {(close) => (
            <TransferForm
              accounts={accounts}
              transaction={modal.transaction}
              onSaved={(change) => {
                onSaved(change);
                close();
              }}
              onCancel={close}
            />
          )}
        </Modal>
      )}
    </>
  );
}

function TransactionRow({
  transaction,
  accountName,
  categoryLabel,
  onEdit,
  onDeleted,
}: {
  transaction: Transaction;
  categoryLabel?: string;
  accountName: (id: string | null) => string;
  onEdit: () => void;
  onDeleted: (changed: Account[]) => void;
}) {
  const { kind, amount, description } = transaction;
  const where =
    kind === "Transfer"
      ? `${accountName(transaction.accountId)} → ${accountName(transaction.toAccountId)}`
      : accountName(transaction.accountId);
  // The category is already the title when there's no description.
  const details = [formatDate(transaction.date), where, description && categoryLabel].filter(Boolean).join(" · ");
  const { icon, tone, sign } = KIND_LOOKS[kind];

  return (
    <RecordRow
      icon={icon}
      title={description ?? categoryLabel ?? KIND_LABELS[kind]}
      details={
        <>
          {kind !== "Expense" && <span className="sr-only">{KIND_LABELS[kind]} · </span>}
          {details}
        </>
      }
      amount={`${sign}${money.format(amount)}`}
      tone={tone}
      onEdit={onEdit}
      onDelete={async () => onDeleted((await deleteTransaction(transaction.id)).accounts)}
    />
  );
}

// Shared by both forms: sends the input, then shows field errors under their fields or one message for the form.
function useSave(transaction: Transaction | undefined, onSaved: (change: TransactionChange) => void) {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(input: TransactionInput) {
    setFieldErrors({});
    setFormError(null);
    setBusy(true);
    try {
      onSaved(await (transaction ? updateTransaction(transaction.id, input) : createTransaction(input)));
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError(errorMessage(error));
      }
      setBusy(false);
    }
  }

  return { fieldErrors, formError, busy, save };
}

// Amount, date and description, read the same way by both forms.
function readCommonFields(event: FormEvent<HTMLFormElement>) {
  const form = new FormData(event.currentTarget);
  const amount = String(form.get("amount") ?? "").trim();
  return {
    amount: amount === "" ? null : Number(amount),
    date: String(form.get("date") ?? ""),
    description: String(form.get("description") ?? ""),
  };
}

// Each option shows the balance the way it counts in the totals, so a credit card reads as money owed.
function accountOptions(accounts: Account[]) {
  return accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name} ({money.format(netBalance(account))})
    </option>
  ));
}

function EntryForm({
  accounts,
  categories,
  transaction,
  onSaved,
  onCancel,
}: {
  categories: Category[];
  accounts: Account[];
  transaction?: Transaction;
  onSaved: (change: TransactionChange) => void;
  onCancel: () => void;
}) {
  const { fieldErrors, formError, busy, save } = useSave(transaction, onSaved);
  const [kind, setKind] = useState<EntryKind>(transaction?.kind === "Income" ? "Income" : "Expense");
  const [accountId, setAccountId] = useState(transaction?.accountId ?? (accounts.length === 1 ? accounts[0].id : ""));
  const [categoryId, setCategoryId] = useState(transaction?.categoryId ?? "");
  const isCreditCard = accounts.find((account) => account.id === accountId)?.type === "CreditCard";
  const kindErrors = fieldErrors.kind;

  // A shared name like "Gifts" has a different id in each list.
  function onKindChange(next: EntryKind) {
    const name = categories.find((c) => c.id === categoryId)?.name.toLowerCase();
    setCategoryId(categories.find((c) => c.kind === next && c.name.toLowerCase() === name)?.id ?? "");
    setKind(next);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save({ kind, accountId, toAccountId: null, categoryId: categoryId || null, ...readCommonFields(event) });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <fieldset className="mb-4" aria-describedby={kindErrors?.length ? "kind-error" : undefined}>
        <legend className="mb-1 text-sm font-medium">Type</legend>
        <div className="inline-flex rounded-lg border border-border bg-bg p-1">
          {ENTRY_KINDS.map((value) => (
            <label
              key={value}
              className="cursor-pointer rounded-md px-4 py-1.5 text-sm font-medium transition-colors has-[:checked]:bg-primary has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/60 not-has-[:checked]:hover:bg-border/50"
            >
              <input
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => onKindChange(value)}
                className="sr-only"
              />
              {KIND_LABELS[value]}
            </label>
          ))}
        </div>
        <FieldErrorList id="kind-error" errors={kindErrors} />
      </fieldset>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <TextField
          label="Amount"
          name="amount"
          type="number"
          step="0.01"
          min="0.01"
          inputMode="decimal"
          defaultValue={transaction?.amount.toFixed(2)}
          required
          errors={fieldErrors.amount}
        />
        <TextField
          label="Date"
          name="date"
          type="date"
          defaultValue={transaction?.date ?? localToday()}
          required
          errors={fieldErrors.date}
        />
      </div>

      <SelectField
        label="Account"
        name="accountId"
        value={accountId}
        onChange={(event) => setAccountId(event.target.value)}
        required
        errors={fieldErrors.accountId}
      >
        <option value="" disabled>
          Choose an account
        </option>
        {accountOptions(accounts)}
      </SelectField>
      {isCreditCard && (
        <p className="-mt-2 mb-4 text-sm text-muted">
          {kind === "Expense"
            ? "An expense adds to what you owe on this card."
            : "Income on a card, such as a refund, lowers what you owe."}
        </p>
      )}

      <SelectField
        label="Category"
        name="categoryId"
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
        errors={fieldErrors.categoryId}
      >
        <option value="">No category</option>
        {categories.filter((c) => c.kind === kind).map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>

      <TextField
        label="Description (optional)"
        name="description"
        defaultValue={transaction?.description ?? ""}
        maxLength={200}
        autoComplete="off"
        errors={fieldErrors.description}
      />

      <FormButtons formError={formError} busy={busy} onCancel={onCancel}>
        {transaction ? "Save changes" : "Add transaction"}
      </FormButtons>
    </form>
  );
}

// The backend refuses these too.
const canTransferFrom = (account: Account) => account.type !== "CreditCard";

function TransferForm({
  accounts,
  transaction,
  onSaved,
  onCancel,
}: {
  accounts: Account[];
  transaction?: Transaction;
  onSaved: (change: TransactionChange) => void;
  onCancel: () => void;
}) {
  const { fieldErrors, formError, busy, save } = useSave(transaction, onSaved);
  const sources = accounts.filter(canTransferFrom);
  // An older transfer can still come from a card. Editing it means choosing another account.
  const fromCard = transaction !== undefined && !sources.some((account) => account.id === transaction.accountId);
  const [fromId, setFromId] = useState(transaction && !fromCard ? transaction.accountId : "");
  const [toId, setToId] = useState(transaction?.toAccountId ?? "");
  const toCard = accounts.find((account) => account.id === toId)?.type === "CreditCard";

  // "To" leaves out the "from" account, so picking that one as "from" clears "to".
  function onFromChange(next: string) {
    setFromId(next);
    if (next === toId) setToId("");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save({ kind: "Transfer", accountId: fromId, toAccountId: toId || null, categoryId: null, ...readCommonFields(event) });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <SelectField
          label="From"
          name="accountId"
          value={fromId}
          onChange={(event) => onFromChange(event.target.value)}
          required
          errors={fieldErrors.accountId}
        >
          <option value="" disabled>
            Choose an account
          </option>
          {accountOptions(sources)}
        </SelectField>
        <SelectField
          label="To"
          name="toAccountId"
          value={toId}
          onChange={(event) => setToId(event.target.value)}
          required
          errors={fieldErrors.toAccountId}
        >
          <option value="" disabled>
            Choose an account
          </option>
          {accountOptions(accounts.filter((account) => account.id !== fromId))}
        </SelectField>
      </div>
      {fromCard && (
        <p className="-mt-2 mb-4 text-sm text-muted">
          This transfer came from a credit card, which isn&apos;t allowed any more. To save changes, choose another account.
        </p>
      )}
      {toCard && <p className="-mt-2 mb-4 text-sm text-muted">Paying a credit card lowers what you owe.</p>}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <TextField
          label="Amount"
          name="amount"
          type="number"
          step="0.01"
          min="0.01"
          inputMode="decimal"
          defaultValue={transaction?.amount.toFixed(2)}
          required
          errors={fieldErrors.amount}
        />
        <TextField
          label="Date"
          name="date"
          type="date"
          defaultValue={transaction?.date ?? localToday()}
          required
          errors={fieldErrors.date}
        />
      </div>

      <TextField
        label="Description (optional)"
        name="description"
        defaultValue={transaction?.description ?? ""}
        maxLength={200}
        autoComplete="off"
        errors={fieldErrors.description}
      />

      <FormButtons formError={formError} busy={busy} onCancel={onCancel}>
        {transaction ? "Save changes" : "Record transfer"}
      </FormButtons>
    </form>
  );
}

function FieldErrorList({ id, errors }: { id: string; errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <ul id={id} className="mt-1 text-sm text-danger">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}
