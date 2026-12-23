import type { PointerEvent } from "react";

// Tells the CSS where the pointer is, so the edge and the grid of a plate light up under it (see "Plates" in
// globals.css). Returns the position as fractions of the element's box.
// Written straight to the element: a React render per pointer move would be wasted work.
export function lightUnderPointer(event: PointerEvent<HTMLElement>) {
  const element = event.currentTarget;
  const box = element.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  element.style.setProperty("--x", `${x * 100}%`);
  element.style.setProperty("--y", `${y * 100}%`);
  return { x, y, width: box.width };
}
