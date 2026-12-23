"use client";

import type { PointerEvent, ReactNode } from "react";
import { lightUnderPointer } from "@/lib/pointer";

const MAX_TILT_DEGREES = 5;
// Wider cards lean less, so their far edge doesn't swing further than a normal card's.
const FULL_TILT_WIDTH = 400;

// Lights the card under the pointer and leans it that way.
function onPointerMove(event: PointerEvent<HTMLDivElement>) {
  const { x, y, width } = lightUnderPointer(event);
  const tilt = 2 * MAX_TILT_DEGREES * Math.min(1, FULL_TILT_WIDTH / width);
  event.currentTarget.style.setProperty("--tilt-x", `${(0.5 - y) * tilt}deg`);
  event.currentTarget.style.setProperty("--tilt-y", `${(x - 0.5) * tilt}deg`);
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
        <div className="plate px-6 py-5">
          <p className={`text-sm ${lead ? "text-text" : "text-muted"}`}>{label}</p>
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
