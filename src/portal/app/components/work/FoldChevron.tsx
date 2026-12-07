// The fold button — a chevron and the
// key beside it in quiet mono, «« B», «⌃ T», «» L».
// Presentational only: whether the panel is folded and the words come from the caller (the folds store, the
// keytable); this button neither keeps state nor listens to keys.
import { ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, ChevronUp } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";

/** Where the folding thing lives — it turns the chevron. */
export type FoldEdge = "left" | "right" | "top" | "bottom" | "section";

export type FoldChevronProps = {
  /** Folded now: the sidebar is a rail, the toolbar a floating pill, the section shut. `aria-expanded` is its opposite. */
  folded: boolean;
  /** Fold or unfold: a click, Enter, Space. */
  onToggle: () => void;
  /**
   * Where the panel lives; the chevron points the way the click moves it:
   * left (the sidebar) — open «, folded »; right (the review panel) — open », folded «;
   * top (the canvas toolbar) — open ⌃, folded ⌄; bottom (the composer, a panel at the bottom) — open ⌄, folded ⌃;
   * section (a list's or the sidebar's section) — open ⌄, folded ›.
   */
  edge: FoldEdge;
  /** The full words — the button's accessible name and its tooltip: «Collapse sidebar (B)». */
  label: string;
  /** The key in quiet mono beside the chevron: «B», «T», «L», «esc»; a section has none. */
  keyHint?: string;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
};

/** The chevron for an edge, open and folded (compact.js `FI`: left2, right2, up, down, right). */
const ICON = {
  left: [ChevronsLeft, ChevronsRight],
  right: [ChevronsRight, ChevronsLeft],
  top: [ChevronUp, ChevronDown],
  bottom: [ChevronDown, ChevronUp],
  section: [ChevronDown, ChevronRight],
} as const;

export function FoldChevron({
  folded,
  onToggle,
  edge,
  label,
  keyHint,
  disabled,
  className,
  ...rest
}: FoldChevronProps) {
  const Icon = ICON[edge][folded ? 1 : 0];
  return (
    <button
      type="button"
      aria-expanded={!folded}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onToggle}
      data-folded={folded ? "" : undefined}
      data-testid={rest["data-testid"]}
      className={cn(
        "group/fold inline-flex shrink-0 items-center gap-px rounded-sm text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-45",
        FOCUS_OUTLINE,
        className,
      )}
    >
      <span className="grid size-5 place-items-center rounded-sm group-hover/fold:bg-muted">
        <Icon
          aria-hidden
          className={edge === "section" ? "size-2.75" : "size-3.25"}
          strokeWidth={1.8}
        />
      </span>
      {keyHint && <Kbd variant="quiet">{keyHint}</Kbd>}
    </button>
  );
}
