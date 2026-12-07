// The steps done in one version only that stand under this element — it is what the
// other version lacks for them. One line under the card; opened, their words. No rows of their own: accepting the element
// accepts them (controller.ts `say`, src/compare/step-cause.ts).
import { useState } from "react";
import { FoldChevron } from "@/components/work";
import { ONE_VERSION } from "../../../../text/one-version-words.js";
import { usePanelRows } from "./rows";

/** `uids` — the element's item, or a group's members: the steps under any of them. */
export function StepsUnder({ uids }: { uids: readonly string[] }) {
  const { attached } = usePanelRows();
  const [open, setOpen] = useState(false);
  const steps = uids.flatMap((uid) => attached.get(uid) ?? []);
  if (!steps.length) return null;
  const first = steps[0];
  const type = first?.kind === "diverged" ? first.step.type : "click";
  const words = ONE_VERSION.under(steps.length, type);
  return (
    <div data-steps-under={uids.join(" ")} className="mt-1.25 text-meta text-muted-foreground">
      {/* The way the list's areas fold (ItemList): a section's chevron, the words beside it. */}
      <div className="flex items-center gap-1">
        <FoldChevron
          edge="section"
          folded={!open}
          label={`${open ? "Hide" : "Show"}: ${words}`}
          onToggle={() => setOpen((o) => !o)}
        />
        <span className="min-w-0">{words}</span>
      </div>
      {open && (
        <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 pl-4.25">
          {steps.map((s) => (
            <li key={s.uid} data-step-under={s.uid} className="truncate" title={s.label}>
              {s.label}
            </li>
          ))}
          {/* The data window ends at such a step, as the step's own card used to say. */}
          <li data-steps-under-note>{ONE_VERSION.notCompared(type)}</li>
        </ul>
      )}
    </div>
  );
}
