// A review's state — 13 px, an icon and, if the caller gives one, a word: ready — a ring filled by the
// share accepted;
// starting — a spinner; failed — «!» on the danger colour; stopped — a dashed circle. The sidebar's rows, the rail's
// cells, the review panel's head and the status screen draw it.
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { PairStatus } from "../../../../types.js";

/** A review's state is the pair's status: one list of words, so the two cannot drift apart. */
export type ReviewState = PairStatus;

export type ReviewStateBadgeProps = {
  state: ReviewState;
  /** Ready: the share accepted, 0..1 — how much of the ring is drawn. Clamped. */
  accepted?: number;
  /** The words after the icon («ready», «starting · deps»); without them the icon stands alone, named by `label`. */
  word?: ReactNode;
  /** The icon's accessible name when there is no word: «ready, 2 of 5 accepted». */
  label?: string;
  className?: string;
};

const ICON = "inline-block size-3.25 shrink-0 rounded-full";

/** The icon alone, hidden from assistive tech (the badge or the note around it names it). */
export function StateIcon({
  state,
  accepted = 0,
}: Pick<ReviewStateBadgeProps, "state" | "accepted">) {
  if (state === "ready") {
    const p = Math.round(Math.min(1, Math.max(0, accepted)) * 100);
    // a ring: the conic fill cut by a mask; `data-share` — the share filled, in percent (not
    // `data-accepted`: that is the panel's count)
    const ring: CSSProperties = {
      background: `conic-gradient(var(--foreground) ${p}%, var(--border) 0)`,
      mask: "radial-gradient(circle, transparent 4px, #000 4.5px)",
    };
    return <span aria-hidden data-share={p} className={ICON} style={ring} />;
  }
  if (state === "starting")
    return (
      <span
        aria-hidden
        className={cn(
          ICON,
          "border-spin border-border border-t-muted-foreground motion-safe:animate-spin",
        )}
      />
    );
  if (state === "failed")
    return (
      <span
        aria-hidden
        className={cn(
          ICON,
          "inline-grid place-items-center bg-danger text-caption leading-none font-semibold text-background",
        )}
      >
        !
      </span>
    );
  return <span aria-hidden className={cn(ICON, "border-pill border-dashed border-state-unseen")} />;
}

const WORD: Record<ReviewState, string> = {
  ready: "text-foreground",
  starting: "text-muted-foreground",
  failed: "text-danger",
  stopped: "text-muted-foreground",
};

export function ReviewStateBadge({
  state,
  accepted,
  word,
  label,
  className,
}: ReviewStateBadgeProps) {
  const classes = cn("inline-flex items-center gap-1.5 text-meta", WORD[state], className);
  const icon = <StateIcon state={state} accepted={accepted} />;
  return word ? (
    <span data-state={state} className={classes}>
      {icon}
      {word}
    </span>
  ) : (
    <span role="img" aria-label={label} data-state={state} className={classes}>
      {icon}
    </span>
  );
}
