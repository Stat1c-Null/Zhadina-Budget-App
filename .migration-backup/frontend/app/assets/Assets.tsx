"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { FormButtons } from "@/components/FormButtons";
import type { IconName } from "@/components/Icon";
import { Panel } from "@/components/Panel";
import { RecordList, RecordRow } from "@/components/RecordRow";
import { SelectField } from "@/components/SelectField";
import { StatCard, StatValue } from "@/components/StatCard";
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
import { toCents } from "@/lib/totals";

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

const ASSET_TYPE_ICONS: Record<AssetType, IconName> = {
  Vehicle: "car",
  RealEstate: "house",
  Electronics: "laptop",
  Furniture: "sofa",
  Jewelry: "gem",
  Collectibles: "star",
  Other: "box",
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

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Assets</h1>
        {editing !== NEW_ASSET && (
          <Button icon="plus" onClick={() => setEditing(NEW_ASSET)}>
            Add asset
          </Button>
        )}
      </div>

      {assets.length > 0 && (
        <section aria-label="Total value" className="mt-8">
          <AssetTotal assets={assets} />
        </section>
      )}

      {editing === NEW_ASSET && (
        <section aria-label="Add asset" className="mt-8">
          <Panel>
            <AssetForm onSaved={onSaved} onCancel={() => setEditing(null)} />
          </Panel>
        </section>
      )}

      {assets.length === 0 && editing !== NEW_ASSET && (
        <p className="mt-8 text-muted">
          Add your first asset, like a car, a house or a computer. Its value counts toward your net worth.
        </p>
      )}

      {assets.length > 0 && (
        <RecordList label="Your assets">
          {assets.map((asset) => (
            <li key={asset.id}>
              {editing === asset.id ? (
                <Panel>
                  <AssetForm asset={asset} onSaved={onSaved} onCancel={() => setEditing(null)} />
                </Panel>
              ) : (
                <AssetRow asset={asset} onEdit={() => setEditing(asset.id)} onDeleted={() => onDeleted(asset.id)} />
              )}
            </li>
          ))}
        </RecordList>
      )}
    </>
  );
}

// What everything is worth, and how much of it each type makes up, largest first.
function AssetTotal({ assets }: { assets: Asset[] }) {
  // Summed in whole cents: adding decimal dollars directly drifts (0.1 + 0.2 !== 0.3).
  const byType = new Map<AssetType, number>();
  for (const { type, value } of assets) byType.set(type, (byType.get(type) ?? 0) + toCents(value));
  const parts = [...byType].sort(([, a], [, b]) => b - a);
  const total = parts.reduce((sum, [, cents]) => sum + cents, 0);

  return (
    <StatCard label="Total value" lead>
      <div className="grid items-start gap-x-12 gap-y-6 sm:grid-cols-2">
        <div>
          <StatValue>{money.format(total / 100)}</StatValue>
          <p className="mt-1 text-sm">
            {assets.length} {assets.length === 1 ? "asset" : "assets"}
          </p>
        </div>
        {/* With one type the breakdown would only repeat the total. */}
        {parts.length > 1 && (
          <ul aria-label="Value by type" className="grid gap-3">
            {parts.map(([type, cents]) => (
              <li key={type}>
                <div className="mb-1 flex flex-wrap justify-between gap-x-4 text-sm">
                  <span>{ASSET_TYPE_LABELS[type]}</span>
                  <span className="tabular-nums">{money.format(cents / 100)}</span>
                </div>
                <div className="share">
                  <div style={{ width: `${total > 0 ? (cents / total) * 100 : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </StatCard>
  );
}

function AssetRow({ asset, onEdit, onDeleted }: { asset: Asset; onEdit: () => void; onDeleted: () => void }) {
  return (
    <RecordRow
      icon={ASSET_TYPE_ICONS[asset.type]}
      title={asset.name}
      details={ASSET_TYPE_LABELS[asset.type]}
      amount={money.format(asset.value)}
      onEdit={onEdit}
      onDelete={async () => {
        await deleteAsset(asset.id);
        onDeleted();
      }}
    />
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

      <FormButtons formError={formError} busy={busy} onCancel={onCancel}>
        {asset ? "Save changes" : "Add asset"}
      </FormButtons>
    </form>
  );
}
