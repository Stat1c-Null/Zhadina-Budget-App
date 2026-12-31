"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { TextField } from "@/components/TextField";
import { ApiError, createCategory, deleteCategory, listCategories, renameCategory, type Category } from "@/lib/api";

// A new `version` loads the list again.
export function Categories({ version }: { version: number }) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listCategories().then(
      (items) => { if (active) setCategories(items); },
      (err) => { if (active) setError(errorMessage(err)); },
    );
    return () => { active = false; };
  }, [version]);

  function saved(category: Category) {
    setCategories((items) => [...(items ?? []).filter((c) => c.id !== category.id), category]);
  }

  return (
    <section className="mt-8" aria-labelledby="categories">
      <h2 id="categories" className="text-xl font-semibold">Transaction categories</h2>
      <p className="mt-1 text-sm text-muted">
        Choose the options you see when recording transactions. Renaming a category also updates past transactions.
      </p>
      {error ? <ErrorMessage>{error}</ErrorMessage> : !categories ? (
        <p className="mt-4 text-muted">Loading…</p>
      ) : (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          {(["Expense", "Income"] as const).map((kind) => {
            const items = categories.filter((c) => c.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
            return (
              <section key={kind} aria-label={kind} className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-6">
                <h3 className="mb-4 text-lg font-semibold">{kind === "Expense" ? "Expenses" : "Income"}</h3>
                <NameForm kind={kind} onSaved={saved} />
                {items.length === 0 && <p className="text-sm text-muted">No categories yet.</p>}
                <ul>
                  {items.map((category) => (
                    <CategoryRow
                      key={category.id}
                      category={category}
                      onSaved={saved}
                      onDeleted={() => setCategories((all) => all?.filter((c) => c.id !== category.id) ?? null)}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

function NameForm({ kind, category, onSaved, onCancel }: {
  kind: Category["kind"];
  category?: Category;
  onSaved: (saved: Category) => void;
  onCancel?: () => void;
}) {
  const field = category ? `rename-${category.id}` : `new-${kind}`;
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get(field) ?? "");
    setBusy(true);
    setErrors(undefined);
    try {
      const result = category ? await renameCategory(category.id, name) : await createCategory(kind, name);
      form.reset();
      onSaved(result);
    } catch (error) {
      setErrors((error instanceof ApiError && error.fieldErrors.name) || [errorMessage(error)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => { if (event.key === "Escape" && !busy) onCancel?.(); }}
      className="flex flex-wrap items-start gap-x-2"
    >
      <div className="min-w-0 flex-1 basis-36">
        <TextField
          label={category ? "Category name" : `New ${kind.toLowerCase()} category`}
          name={field}
          defaultValue={category?.name}
          maxLength={30}
          autoFocus={!!category}
          disabled={busy}
          errors={errors}
        />
      </div>
      <div className="mt-6 mb-4 flex gap-2">
        <Button type="submit" disabled={busy} icon={category ? undefined : "plus"}>
          {category ? "Save" : "Add"}
        </Button>
        {onCancel && <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function CategoryRow({ category, onSaved, onDeleted }: {
  category: Category;
  onSaved: (saved: Category) => void;
  onDeleted: () => void;
}) {
  const [mode, setMode] = useState<"view" | "rename" | "delete">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { name, transactionCount: count } = category;
  const usage = count === 1 ? "1 transaction" : `${count} transactions`;

  async function remove() {
    setBusy(true);
    try {
      await deleteCategory(category.id);
      onDeleted();
    } catch (err) {
      setBusy(false);
      setError(errorMessage(err));
    }
  }

  return (
    <li className="border-t border-border py-3 last:pb-0">
      {mode === "rename" ? (
        <NameForm
          kind={category.kind}
          category={category}
          onSaved={(saved) => { setMode("view"); onSaved(saved); }}
          onCancel={() => setMode("view")}
        />
      ) : mode === "delete" ? (
        <>
          <p className="mb-3 text-sm break-words">
            Delete <strong>{name}</strong>? {count > 0 && `${usage} will have no category. Balances will stay the same.`}
          </p>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" disabled={busy} onClick={remove}>Confirm delete</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setMode("view")}>Keep</Button>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-medium break-words">{name}</p>
            <p className="text-sm text-muted">{usage}</p>
          </div>
          <Button variant="secondary" icon="pencil" aria-label={`Rename ${name}`} title="Rename" onClick={() => setMode("rename")} />
          <Button variant="secondary" icon="trash" aria-label={`Delete ${name}`} title="Delete"
            onClick={() => { setError(null); setMode("delete"); }} />
        </div>
      )}
    </li>
  );
}
