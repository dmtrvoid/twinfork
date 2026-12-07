// The elements of the page on screen whose only change is their testid are no
// items (`PageDiff.testOnly`). One line under the list says how many, out of the count; opened, it shows them as the
// items they used to be — words only, nothing to accept.
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { testOnlyOf } from "../../../../compare/list.js";
import { HIDDEN } from "../../../../text/review-words.js";
import { ItemTile } from "../ItemTile";
import { useCompare } from "../model";

export function HiddenTestOnly() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const items = testOnlyOf(state.diff, state.showAll);
  if (!items.length) return null;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section data-testid="hidden-test-only" className="border-b px-1 py-1.75 text-meta">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left text-muted-foreground"
      >
        <Chevron className="size-3.25 shrink-0" aria-hidden />
        {HIDDEN.testOnly(items.length)}
      </button>
      {open && (
        <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
          {items.map((it) => (
            <li
              key={it.id}
              data-hidden-item={it.id}
              className="flex min-w-0 items-center gap-1.5 text-muted-foreground"
            >
              <ItemTile kind={it.kind} />
              <span className="min-w-0 truncate" title={`${it.label} · ${it.detail}`}>
                <span className="text-foreground">{it.label}</span> · {it.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
