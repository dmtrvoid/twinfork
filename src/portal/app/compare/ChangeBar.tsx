// The selected change's line at the canvas's foot when its lens does not open by itself: the page shows the element as large as
// the lens would, or the lens has nothing of it to show (it only moved). What changed and the decision stand where the lens
// has them; the lens itself is one press away. A branch told as reasons has no such line: its open change is decided in the
// panel, and an «Accept» here would take another thing.
import { X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { capOf } from "../../../compare/keytable.js";
import { type ElementEntry, hasLens, isElement } from "../../../compare/list.js";
import { LENS_WORDS } from "../../../text/lens-words.js";
import { closePageChange, usePageChange } from "./auto-lens";
import { drop, escTop, raise } from "./esc-order";
import { GAP } from "./geometry";
import { ItemTile } from "./ItemTile";
import { openLens } from "./lens-view";
import { useCompare } from "./model";
import { Composer } from "./review/Composer";
import { ItemActions } from "./review/ItemActions";

/** The line's height, px: what stands at the canvas's foot gives way to it. */
export const CHANGE_BAR = 44;

export function ChangeBar() {
  const { state, actions } = useCompare();
  const uid = usePageChange();
  // Esc puts the line away, as it closes the lens that stands here: the page's foot is under it.
  useEffect(() => {
    if (!uid) return;
    raise("lens");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (escTop() !== "lens") return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      e.preventDefault();
      closePageChange();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      drop("lens");
      window.removeEventListener("keydown", onKey);
    };
  }, [uid]);
  const found = uid ? state.entries.find((e) => e.uid === uid) : undefined;
  if (!found || !isElement(found)) return null;
  const entry: ElementEntry = found;
  return (
    <section
      data-testid="change-bar"
      aria-label={entry.item.label}
      className="absolute z-20 flex flex-col justify-center rounded-dialog bg-pane shadow-lift"
      style={{ left: GAP / 2, right: GAP / 2, bottom: GAP / 2, minHeight: CHANGE_BAR }}
    >
      <Composer inLens />
      <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5">
        <ItemTile kind={entry.kind} />
        <span className="min-w-0 truncate text-title font-semibold" title={entry.item.label}>
          {entry.item.label}
        </span>
        <span className="shrink-0 text-meta text-muted-foreground">{entry.kind}</span>
        <ItemActions id={entry.uid} className="ml-2 shrink-0 [&>div]:mt-0" />
        <span className="flex-1" />
        {hasLens(entry) && (
          <Button
            variant="soft"
            size="22"
            className="shrink-0"
            aria-keyshortcuts={capOf("lens")}
            onClick={() => openLens(actions, entry.uid)}
          >
            {LENS_WORDS.open}
            <Kbd variant="quiet" aria-hidden>
              {capOf("lens")}
            </Kbd>
          </Button>
        )}
        <span className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon-22"
            aria-label={LENS_WORDS.closeLine}
            onClick={closePageChange}
          >
            <X />
          </Button>
          <Kbd variant="quiet">{LENS_WORDS.esc}</Kbd>
        </span>
      </div>
    </section>
  );
}
