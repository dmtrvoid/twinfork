// The rail a folded panel leaves: the
// sidebar's — 34 px on the shell; the review panel's — 38 px, a pane. Cells are 26 px: a review's state, an item's
// tile; the current one ringed in the version's colour, an accepted one with a small ✓ at the corner.
import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { FOCUS_OUTLINE, WORK_PANE_EDGE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import { SIDE_RING } from "./version";

export type RailProps = {
  /** Which panel folded into it: the sidebar (34 px, on the shell) or the review panel (38 px, a pane). */
  of: "sidebar" | "review";
  children: ReactNode;
} & ComponentProps<"div">;

export function Rail({ of, className, children, ...rest }: RailProps) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col items-center gap-1.5 py-1.5",
        of === "sidebar" ? "w-8.5" : ["w-9.5", WORK_PANE_EDGE],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export type RailCellProps = {
  /** The cell's accessible name — it shows only an icon: «Show totals across projects in USD». */
  label: string;
  /** The selected review or item: ringed in the version's colour. */
  current?: boolean;
  /** The version whose colour rings the current cell; branch by default. */
  version?: "base" | "branch";
  /** Accepted: a small ✓ at the corner. */
  ticked?: boolean;
  /** Accepted in an earlier round, not checked in this one: the same ✓, dashed — as the item's mark says it (`ItemMark`). */
  recheck?: boolean;
  /** A member in a group's tray on the review panel's rail: 20 px, not 26. */
  mini?: boolean;
  /** A hint on hover, for a cell whose look is a sign (the tray's «↶»). */
  title?: string;
  /** The cell leads somewhere (opens the review, selects the item): it is a button then. */
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  "data-testid"?: string;
  /** The site's A or C points at this cell (the column folded). */
  "data-pointed"?: boolean;
  /** What a press on the cell decides (compare/fresh-press.ts): the tray's «↶». */
  "data-decides"?: string;
};

export function RailCell({
  label,
  current,
  version = "branch",
  ticked,
  recheck,
  mini,
  title,
  onClick,
  children,
  className,
  ...rest
}: RailCellProps) {
  const classes = cn(
    "relative grid shrink-0 place-items-center",
    mini ? "size-5 rounded-sm" : "size-6.5 rounded-md",
    current && SIDE_RING[version],
    onClick && cn("hover:bg-muted", FOCUS_OUTLINE),
    className,
  );
  const inner = (
    <>
      {children}
      {ticked && (
        <span
          aria-hidden
          className="absolute -right-0.75 -bottom-0.75 grid size-2.75 place-items-center rounded-full bg-foreground text-background"
        >
          <Check className="size-2" strokeWidth={4} />
        </span>
      )}
      {recheck && !ticked && (
        <span
          aria-hidden
          className="absolute -right-0.75 -bottom-0.75 grid size-2.75 place-items-center rounded-full border border-dashed border-state-unseen bg-pane text-muted-foreground"
        >
          <Check className="size-2" strokeWidth={4} />
        </span>
      )}
    </>
  );
  const data = {
    "data-current": current ? "" : undefined,
    "data-ticked": ticked ? "" : undefined,
    "data-recheck": recheck && !ticked ? "" : undefined,
    "data-testid": rest["data-testid"],
    "data-pointed": rest["data-pointed"] ? "" : undefined,
    "data-decides": rest["data-decides"],
  };
  if (onClick)
    return (
      <button
        type="button"
        aria-label={label}
        title={title}
        aria-current={current || undefined}
        className={classes}
        onClick={onClick}
        {...data}
      >
        {inner}
      </button>
    );
  return (
    <span role="img" aria-label={label} className={classes} {...data}>
      {inner}
    </span>
  );
}
