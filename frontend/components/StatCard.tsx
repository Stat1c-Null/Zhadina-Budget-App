"use client";

import type { PointerEvent, ReactNode } from "react";

const MAX_TILT_DEGREES = 5;

// Tells the CSS where the pointer is, so the edge and the grid light up under it and the card leans toward it.
// Written straight to the element: a React render per pointer move would be wasted work.
function onPointerMove(event: PointerEvent<HTMLDivElement>) {
  const card = event.currentTarget;
  const box = card.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  card.style.setProperty("--x", `${x * 100}%`);
  card.style.setProperty("--y", `${y * 100}%`);
  card.style.setProperty("--tilt-x", `${(0.5 - y) * 2 * MAX_TILT_DEGREES}deg`);
  card.style.setProperty("--tilt-y", `${(x - 0.5) * 2 * MAX_TILT_DEGREES}deg`);
}

// One figure. `lead` is for the one that sums up the others. Its styles are under "Stat cards" in globals.css.
export function StatCard({
  label,
  lead = false,
  negative = false,
  children,
}: {
  label: string;
  lead?: boolean;
  negative?: boolean;
  children: ReactNode;
}) {
  return (
    // The outer box stays flat and takes the pointer. If it tilted, its edge would move out from under the pointer
    // and the card would flicker.
    <div className="stat" data-lead={lead} data-negative={negative} onPointerMove={onPointerMove}>
      <div className="stat-body">
        <div className="stat-plate px-6 py-5">
          <p className="text-sm text-muted">{label}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export function StatValue({ negative = false, children }: { negative?: boolean; children: ReactNode }) {
  return (
    <p className={`mt-2 font-hud text-3xl font-semibold break-words ${negative ? "text-danger" : ""}`}>{children}</p>
  );
}
