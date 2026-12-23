import type { ReactNode } from "react";

// A cut-corner box for a form. The shape is painted behind the content instead of clipping it, so help text can
// open past the edge.
export function Panel({ children }: { children: ReactNode }) {
  return <div className="panel p-6">{children}</div>;
}
