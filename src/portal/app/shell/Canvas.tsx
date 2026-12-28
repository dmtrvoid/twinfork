// The workspace's canvas a pane
// outlined 1.5 px in the colour of the version on top; with no version (nothing open, a status) — a plain pane.
// The compare screen draws its chrome and the site in it, the start its empty words (EmptyCanvas.tsx).
import type { ComponentProps } from "react";
import { WORK_PANE } from "@/components/ui/work";
import { SIDE_RING } from "@/components/work/version";
import { cn } from "@/lib/utils";
import type { Side } from "../../../types.js";

export function Canvas({
  version,
  inUse = false,
  className,
  children,
  ...rest
}: {
  version?: Side | null;
  /** The person uses the site itself: the frame says so in white, not in a version's colour. */
  inUse?: boolean;
} & ComponentProps<"section">) {
  return (
    <section
      data-testid="canvas"
      data-in-use={inUse || undefined}
      data-version={version ?? undefined}
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
        WORK_PANE,
        version && (inUse ? "ring-version ring-foreground" : SIDE_RING[version]),
        !version && "shadow-edge",
        className,
      )}
      {...rest}
    >
      {children}
    </section>
  );
}
