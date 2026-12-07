// A step done in one version only:
// the chip «no verdict» beside its name, and under the selected item the card — what was done, where and
// in which version, what the other version has, and that the data after it is not compared.
import { cn } from "@/lib/utils";
import { anchorName } from "../../../../compare/anchor.js";
import type { DivergedEntry, Entry } from "../../../../compare/list.js";
import { targetOf } from "../../../../compare/steps.js";
import { ONE_VERSION, type OneVersionWhy } from "../../../../text/one-version-words.js";
import { otherSide } from "../../../../types.js";

type OneVersionEntry = DivergedEntry & { oneVersion: OneVersionWhy };

/** The entry is a step done in one version only. */
export const isOneVersion = (e: Entry): e is OneVersionEntry =>
  e.kind === "diverged" && e.oneVersion !== undefined;

/** The tile's sign of such an item: half done. */
export const ONE_VERSION_GLYPH = "◐";

/** «no verdict»: an outline in muted ink, beside the item's name. */
export function NoVerdictChip() {
  return (
    <span
      data-chip="no-verdict"
      className="ml-1.5 inline-block rounded-full px-1.5 align-px text-caption leading-4 font-medium whitespace-nowrap text-muted-foreground ring-1 ring-muted-foreground ring-inset"
    >
      {ONE_VERSION.chip}
    </span>
  );
}

/** «button “Archive project”»: the element's role (or tag) and its name, once. */
function elementOf(e: DivergedEntry): string {
  const t = targetOf(e.step);
  if (!t) return e.step.type;
  const name = anchorName(t);
  const what = t.role ?? t.tag;
  return what && !name.startsWith(what) ? `${what} ${name}` : name;
}

const LEGEND = "block text-caption text-muted-foreground uppercase";

/** The card under the selected item: three rows, the last one the window's end. */
export function OneVersionCard({ entry }: { entry: OneVersionEntry }) {
  const why = entry.oneVersion;
  const done = otherSide(entry.side);
  const type = entry.step.type;
  const row = "border-t px-2 py-1.5 first:border-t-0";
  return (
    <div
      data-one-version
      className="mt-1.75 overflow-hidden rounded-md text-meta ring-1 ring-border ring-inset"
    >
      <div className={row}>
        <span className={LEGEND}>{ONE_VERSION.done(type)}</span>
        {elementOf(entry)} · <span className="font-mono text-caption">{entry.page}</span> · in{" "}
        {ONE_VERSION.doneIn(why, done)}
      </div>
      <div className={row}>
        <span className={LEGEND}>{entry.side === "base" ? "Base" : "Branch"}</span>
        {ONE_VERSION.other(type, why, entry.reason)}
      </div>
      <div className={cn(row, "bg-sunk font-medium")}>{ONE_VERSION.notCompared(type)}</div>
    </div>
  );
}
