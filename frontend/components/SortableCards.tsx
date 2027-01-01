"use client";

import { useId, useState, type PointerEvent, type ReactNode } from "react";
import { ErrorMessage, errorMessage } from "@/components/ErrorMessage";

function dropTarget(event: PointerEvent<HTMLLIElement>) {
  const list = event.currentTarget.closest("ul");
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-card-id]");
  return target && list?.contains(target) ? target.dataset.cardId : undefined;
}

export function SortableCards<T extends { id: string; name: string }>({
  items,
  label,
  className,
  renderCard,
  saveOrder,
  initialOrder = [],
  editingId,
}: {
  items: T[];
  label: string;
  className: string;
  renderCard: (item: T) => ReactNode;
  saveOrder: (ids: string[]) => Promise<void>;
  initialOrder?: string[];
  editingId?: string | null;
}) {
  const instructionsId = useId();
  const [order, setOrder] = useState(initialOrder);
  const [drag, setDrag] = useState<{
    id: string;
    startX: number;
    startY: number;
    offset?: { x: number; y: number };
    target?: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const positions = new Map(order.map((id, index) => [id, index]));
  const ordered = items.toSorted(
    (a, b) => (positions.get(a.id) ?? order.length) - (positions.get(b.id) ?? order.length),
  );

  async function move(from: number, to: number) {
    if (saving || from === to || to < 0 || to >= ordered.length) return;

    const ids = ordered.map(({ id }) => id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    setOrder(ids);
    setError(null);
    setAnnouncement("Saving card order…");
    setSaving(true);
    try {
      await saveOrder(ids);
      setAnnouncement(`${ordered[from].name} moved to position ${to + 1}. Order saved.`);
    } catch (caught) {
      setOrder(order);
      setAnnouncement("");
      setError(`Could not save card order. ${errorMessage(caught)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <p className="sr-only" id={instructionsId}>Drag onto another card or use the arrow keys to move.</p>
      <p className="sr-only" role="status">{announcement}</p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <ul aria-label={label} className={className}>
        {ordered.map((item, index) => {
          const canMove = ordered.length > 1 && editingId !== item.id;
          const offset = drag?.id === item.id ? drag.offset : undefined;
          return (
            <li
              key={item.id}
              data-card-id={item.id}
              className={`relative flex items-center rounded-lg ${canMove && !saving ? "cursor-grab select-none active:cursor-grabbing" : ""} ${
                offset ? "pointer-events-none z-10 opacity-80" : drag?.target === item.id ? "ring-2 ring-primary" : ""
              }`}
              style={offset ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined}
              onPointerDown={(event) => {
                if (!canMove || saving || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
                const handle = event.target.closest("[data-drag-handle]");
                if (!handle && (event.pointerType === "touch" ||
                  event.target.closest("button, a, input, select, textarea, label, [contenteditable]"))) return;

                event.currentTarget.setPointerCapture(event.pointerId);
                setDrag({ id: item.id, startX: event.clientX, startY: event.clientY });
              }}
              onPointerMove={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId) || drag?.id !== item.id) return;
                const x = event.clientX - drag.startX;
                const y = event.clientY - drag.startY;
                if (!drag.offset && Math.hypot(x, y) < 5) return;
                const target = dropTarget(event);
                setDrag({ ...drag, offset: { x, y }, target });
              }}
              onPointerUp={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId) || drag?.id !== item.id) return;
                const target = dropTarget(event);
                setDrag(null);
                if (drag.offset) void move(index, ordered.findIndex(({ id }) => id === target));
              }}
              onLostPointerCapture={() => setDrag(null)}
            >
              {canMove && (
                <button
                  type="button"
                  aria-label={`Move ${item.name}`}
                  aria-describedby={instructionsId}
                  aria-disabled={saving}
                  title="Drag to reorder or use the arrow keys"
                  data-drag-handle
                  className="min-h-11 w-9 shrink-0 touch-none cursor-grab select-none rounded text-lg text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-primary active:cursor-grabbing aria-disabled:cursor-wait"
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setDrag(null);
                      return;
                    }
                    const previous = event.key === "ArrowUp" || event.key === "ArrowLeft";
                    if (!previous && event.key !== "ArrowDown" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    if (!drag) void move(index, index + (previous ? -1 : 1));
                  }}
                >
                  <span aria-hidden="true">⠿</span>
                </button>
              )}
              <div className="min-w-0 flex-1">{renderCard(item)}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
