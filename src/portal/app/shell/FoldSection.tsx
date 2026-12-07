// A section that folds by its chevron: the head — the chevron (shell/FoldToggle.tsx), the title, at the right the count, a
// note or an action — and under it the body; folded, the head alone. The browser remembers it by the section's key
// (`section.<id>`, folds.ts), so the review sidebar's sections and the review panel's lists fold the same way and are
// kept the same way. The review panel's «Off the page» says its note at the right («2 branch pages not viewed yet»),
// «Scenarios» its action («▷ Play all»).
import type { ReactNode } from "react";
import { FoldToggle } from "./FoldToggle";
import { sectionKey, useFold } from "./folds";

export function FoldSection({
  id,
  title,
  count,
  note,
  action,
  testId,
  children,
}: {
  /** The section's key: its memory (`twinfork.fold.section.<id>`) */
  id: string;
  /** The heading, and the chevron's name («Collapse Reviews»). */
  title: string;
  /** The number at the right of the head; none — the head has no number. */
  count?: number;
  /** Quiet words at the right of the head, before the count. */
  note?: ReactNode;
  /** A control at the right end of the head, outside the heading (a button is no part of a heading's name). */
  action?: ReactNode;
  /** `section:<id>` by default. */
  testId?: string;
  children: ReactNode;
}) {
  const folded = useFold(sectionKey(id));
  return (
    <section data-testid={testId ?? `section:${id}`}>
      <div className="flex items-center gap-1 pt-2.5 pr-1 pb-1 pl-1.5">
        <h2 className="flex min-w-0 flex-1 items-center gap-1 text-caption font-normal text-muted-foreground">
          <FoldToggle of={{ section: id, name: title }} />
          {/* The title stays; a long note gives way, not the title. */}
          <span className="shrink-0">{title}</span>
          {(note !== undefined || count !== undefined) && (
            <span className="ml-auto flex min-w-0 items-center gap-1.5 overflow-hidden tabular-nums">
              {note}
              {count !== undefined && <span>{count}</span>}
            </span>
          )}
        </h2>
        {action}
      </div>
      {!folded && <div className="flex flex-col gap-px">{children}</div>}
    </section>
  );
}
