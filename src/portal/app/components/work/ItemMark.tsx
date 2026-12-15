// The item's mark — a 14 px circle whose shape says the review's state:
// dashed — not seen; filled ✓ — accepted; outlined ✎ — a comment; outlined ? — a question; dashed ✓ — accepted in an
// earlier round, not checked in this one. Colour is never the carrier: the grey of «not seen», the ink of «done».
import { Check, Pencil } from "lucide-react";
import type { ComponentProps } from "react";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";

export type ItemMarkState = "unseen" | "accepted" | "remark" | "question" | "recheck";

export type ItemMarkProps = {
  state: ItemMarkState;
  /** The accessible name — the item and its state in words: «Total across projects: accepted». */
  label: string;
  /** The mark opens something (the thread): it is a button then. */
  onClick?: () => void;
  /** The press accepts: under the pointer the circle shows the ✓ it would get. */
  hint?: boolean;
  className?: string;
  "data-testid"?: string;
} & Omit<ComponentProps<"button">, "onClick" | "aria-label">;

const SHAPE: Record<ItemMarkState, string> = {
  unseen: "border-mark border-dashed border-state-unseen",
  accepted: "bg-state-done text-background",
  remark: "border-mark border-state-done text-foreground",
  question: "border-mark border-state-done text-foreground",
  recheck: "border-mark border-dashed border-state-unseen text-muted-foreground",
};

function Glyph({ state }: { state: ItemMarkState }) {
  if (state === "accepted" || state === "recheck")
    return <Check aria-hidden className="size-2" strokeWidth={3.5} />;
  if (state === "remark") return <Pencil aria-hidden className="size-1.75" strokeWidth={3} />;
  if (state === "question")
    return (
      <span aria-hidden className="text-caption leading-none font-semibold">
        ?
      </span>
    );
  return null;
}

export function ItemMark({ state, label, onClick, hint, className, ...rest }: ItemMarkProps) {
  const classes = cn(
    "inline-grid size-3.5 shrink-0 place-items-center rounded-full",
    SHAPE[state],
    onClick && cn("cursor-pointer", FOCUS_OUTLINE),
    hint && "group/mark hover:border-state-done hover:bg-state-done hover:text-background",
    className,
  );
  if (onClick)
    return (
      <button
        {...rest}
        type="button"
        aria-label={label}
        data-state={state}
        className={classes}
        onClick={onClick}
      >
        {hint ? (
          <Check
            aria-hidden
            className="size-2 opacity-0 group-hover/mark:opacity-100"
            strokeWidth={3.5}
          />
        ) : (
          <Glyph state={state} />
        )}
      </button>
    );
  return (
    <span
      role="img"
      aria-label={label}
      data-state={state}
      data-testid={rest["data-testid"]}
      className={classes}
    >
      <Glyph state={state} />
    </span>
  );
}
