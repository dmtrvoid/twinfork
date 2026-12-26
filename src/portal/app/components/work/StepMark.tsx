// The mark of a step of something that goes on by itself: done, going on now (it turns), waiting, needs a look, skipped. The
// window that gets the review ready, the steps of a comment in its card, the line «the agent is working» and the row of a change
// in work draw it. A drawing alone: the words beside it say the state to a screen reader.
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StepMarkProps {
  state: "done" | "now" | "wait" | "warn" | "none";
  /** `sm` — beside a line of the panel's text. */
  size?: "md" | "sm";
}

export function StepMark({ state, size = "md" }: StepMarkProps) {
  const small = size === "sm";
  const mark = cn("grid shrink-0 place-items-center rounded-full", small ? "size-3.5" : "size-5");
  const icon = small ? "size-2.5" : "size-3.25";
  switch (state) {
    case "done":
      return (
        <span aria-hidden className={cn(mark, "bg-kind-added text-kind-glyph")}>
          <Check className={icon} strokeWidth={3} />
        </span>
      );
    case "warn":
      return (
        <span
          aria-hidden
          className={cn(
            mark,
            "bg-kind-changed font-semibold text-kind-glyph",
            small ? "text-caption" : "text-ui",
          )}
        >
          !
        </span>
      );
    case "now":
      return (
        <span
          aria-hidden
          data-working
          className={cn(
            mark,
            "border-side-branch border-t-transparent motion-safe:animate-spin",
            small ? "border-spin" : "border-2",
          )}
        />
      );
    case "none":
      return (
        <span aria-hidden className={cn(mark, "text-muted-foreground")}>
          <Minus className={icon} />
        </span>
      );
    default:
      return <span aria-hidden className={cn(mark, "border-pill border-state-unseen")} />;
  }
}
