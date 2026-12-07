"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import {
  ApiError,
  createAsset,
  deleteAsset,
  listAssets,
  updateAsset,
  type Asset,
  type AssetType,
  type FieldErrors,
} from "@/lib/api";
import { money } from "@/lib/money";

// Also sets the order of the options in the form.
const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  Vehicle: "Vehicle",
  RealEstate: "Real estate",
  Electronics: "Electronics",
  Furniture: "Furniture",
  Jewelry: "Jewelry",
  Collectibles: "Collectibles",
  Other: "Other",
};

const NEW_ASSET = "new";

export function Assets() {
  return <AppShell>{() => <AssetList />}</AppShell>;
}

function AssetList() {
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Which form is open: an asset's id, NEW_ASSET, or none.
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    listAssets().then(setAssets, (error) => setLoadError(errorMessage(error)));
  }, []);

  function onSaved(saved: Asset) {
    setAssets((current) =>
      current?.some((asset) => asset.id === saved.id)
        ? current.map((asset) => (asset.id === saved.id ? saved : asset))
        : [...(current ?? []), saved],
    );
    setEditing(null);
  }

  function onDeleted(id: string) {
    setAssets((current) => current?.filter((asset) => asset.id !== id) ?? null);
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-4">
        <ErrorMessage>{loadError}</ErrorMessage>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

  if (!assets) {
    return <p className="text-muted">Loading…</p>;
  }

  // Summed in whole cents: adding decimal dollars directly drifts (0.1 + 0.2 !== 0.3).
  const totalCents = assets.reduce((sum, asset) => sum + Math.round(asset.value * 100), 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Assets</h1>
        {editing !== NEW_ASSET && <Button onClick={() => setEditing(NEW_ASSET)}>Add asset</Button>}
      </div>

      {assets.length > 0 && (
        <section aria-label="Total value" className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-surface px-6 py-4">
            <p className="text-sm text-muted">Total value</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums break-words">{money.format(totalCents / 100)}</p>
          </div>
        </section>
      )}

      {editing === NEW_ASSET && (
        <section aria-label="Add asset" className="mt-8 rounded-2xl border border-border bg-surface p-6">
          <AssetForm onSaved={onSaved} onCancel={() => setEditing(null)} />
        </section>
      )}

      {assets.length === 0 && editing !== NEW_ASSET && (
        <p className="mt-8 text-muted">
          Add your first asset, like a car, a house or a computer. Its value counts toward your net worth.
        </p>
      )}

      {assets.length > 0 && (
        <ul className="mt-8 divide-y divide-border rounded-2xl border border-border bg-surface">
          {assets.map((asset) => (
            <li key={asset.id} className="px-6 py-4">
              {editing === asset.id ? (
                <AssetForm asset={asset} onSaved={onSaved} onCancel={() => setEditing(null)} />
              ) : (
                <AssetRow asset={asset} onEdit={() => setEditing(asset.id)} onDeleted={() => onDeleted(asset.id)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function AssetRow({ asset, onEdit, onDeleted }: { asset: Asset; onEdit: () => void; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    setBusy(true);
    setError(null);
    try {
      await deleteAsset(asset.id);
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
          <p className="font-medium break-words">{asset.name}</p>
          <p className="text-sm text-muted">{ASSET_TYPE_LABELS[asset.type]}</p>
        </div>
        <span className="text-xl tabular-nums">{money.format(asset.value)}</span>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" onClick={onDelete} disabled={busy}>
              {busy ? "Deleting…" : "Confirm delete"}
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Keep
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onEdit} aria-label={`Edit ${asset.name}`}>
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(true)} aria-label={`Delete ${asset.name}`}>
              Delete
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

function AssetForm({
  asset,
  onSaved,
  onCancel,
}: {
  asset?: Asset;
  onSaved: (asset: Asset) => void;
  onCancel: () => void;
}) {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = String(form.get("value") ?? "").trim();
    const input = {
      name: String(form.get("name") ?? ""),
      type: String(form.get("type") ?? "") as AssetType | "",
      value: value === "" ? null : Number(value),
    };

    setFieldErrors({});
    setFormError(null);
    setBusy(true);
    try {
      onSaved(await (asset ? updateAsset(asset.id, input) : createAsset(input)));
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
          label="Asset name"
          name="name"
          defaultValue={asset?.name}
          maxLength={100}
          autoComplete="off"
          autoFocus
          required
          errors={fieldErrors.name}
        />
        <SelectField
          label="Asset type"
          name="type"
          defaultValue={asset?.type ?? ""}
          required
          errors={fieldErrors.type}
        >
          <option value="" disabled>
            Choose a type
          </option>
          {Object.entries(ASSET_TYPE_LABELS).map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Current value"
          name="value"
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          defaultValue={asset?.value.toFixed(2)}
          required
          errors={fieldErrors.value}
        />
      </div>

      {formError && <ErrorMessage>{formError}</ErrorMessage>}

      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : asset ? "Save changes" : "Add asset"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
