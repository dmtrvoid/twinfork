// The small mark «= Nothing changed on this page» on the line of «Before · base» and «After · branch»: where the person looks,
// the site itself not covered. The panel says the same under «On this page · 0» (panel/EditList.tsx).
import { type CSSProperties, useMemo } from "react";
import { cn } from "@/lib/utils";
import { NOTHING_CHANGED } from "../../../text/nothing-changed-words.js";
import { useCompare } from "./model";
import { nothingChanged } from "./nothing-changed";
import { offPageGroups } from "./panel/off-page-files";
import { unseenFiles, useReviewView } from "./review/state";

/** Both versions are the same on the page in front (`nothingChanged`). */
export function useNothingChanged(): boolean {
  const { state } = useCompare();
  const view = useReviewView();
  const files = state.branchmap?.files;
  const groups = useMemo(
    () => (view?.edits ? null : offPageGroups(unseenFiles(files ?? [], view), view)),
    [files, view],
  );
  return nothingChanged(state, view, groups);
}

export function NothingChangedTag({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  if (!useNothingChanged()) return null;
  return (
    <span
      data-testid="nothing-changed"
      style={style}
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 truncate rounded-full bg-foreground px-2.5 text-meta font-medium whitespace-nowrap text-background",
        className,
      )}
    >
      <span aria-hidden>=</span>
      <span className="truncate">
        {NOTHING_CHANGED.main}
        {/* A crowded toolbar keeps the words that say it. */}
        <span className="@max-[979px]:group-data-crowded/toolbar:sr-only">
          {" "}
          {NOTHING_CHANGED.where}
        </span>
      </span>
    </span>
  );
}
