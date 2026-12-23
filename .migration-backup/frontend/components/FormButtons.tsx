import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { ErrorMessage } from "@/components/ErrorMessage";

// The end of a form: the error that belongs to no single field, then save and cancel. `children` names the save button.
export function FormButtons({
  formError,
  busy,
  onCancel,
  children,
}: {
  formError: string | null;
  busy: boolean;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <>
      {formError && <ErrorMessage>{formError}</ErrorMessage>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : children}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </>
  );
}
