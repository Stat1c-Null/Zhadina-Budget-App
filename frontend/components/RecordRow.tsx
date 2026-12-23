"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";
import { Icon, type IconName } from "@/components/Icon";
import { lightUnderPointer } from "@/lib/pointer";

// gain: money in. loss: money out or owed. quiet: money that only moved.
export type Tone = "plain" | "gain" | "loss" | "quiet";

const AMOUNT_COLORS: Record<Tone, string> = {
  plain: "",
  gain: "text-ion",
  loss: "text-danger",
  quiet: "text-muted",
};

export function RecordList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="mt-8 grid gap-2">
      {children}
    </ul>
  );
}

// One account, asset or transaction, with its Edit and Delete buttons. Delete asks first.
// `onDelete` does the whole job, taking the row off the page included; if it fails, the row shows why.
// Its styles are under "Records" in globals.css.
export function RecordRow({
  icon,
  title,
  details,
  amount,
  tone = "plain",
  deleteNote,
  onEdit,
  onDelete,
}: {
  icon: IconName;
  title: string;
  details: ReactNode;
  amount: string;
  tone?: Tone;
  deleteNote?: string;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onConfirm() {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="record" data-tone={confirming ? "loss" : tone} onPointerMove={lightUnderPointer}>
      <div className="plate py-4 pr-5 pl-6">
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 sm:gap-x-6">
          <div className="flex min-w-0 flex-1 basis-32 items-center gap-4">
            <span className="record-icon">
              <Icon name={icon} />
            </span>
            <div className="min-w-0">
              <p className="font-medium break-words">{title}</p>
              <p className="text-sm break-words text-muted">{details}</p>
            </div>
          </div>
          <span className={`font-hud text-xl font-semibold tabular-nums ${AMOUNT_COLORS[tone]}`}>{amount}</span>
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2">
              {deleteNote && <span className="text-sm text-muted">{deleteNote}</span>}
              <Button variant="danger" onClick={onConfirm} disabled={busy}>
                {busy ? "Deleting…" : "Confirm delete"}
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
                Keep
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="secondary" icon="pencil" onClick={onEdit} aria-label={`Edit ${title}`}>
                Edit
              </Button>
              <Button
                variant="secondary"
                icon="trash"
                onClick={() => setConfirming(true)}
                aria-label={`Delete ${title}`}
              >
                Delete
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
