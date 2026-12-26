// The end of the list of a branch told as changes: every one is accepted, and the merge stands where the person's eyes are —
// under the last of them, not over the first. In any other state it draws nothing and the head has the merge (told-ways.ts).
import { Check } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { acceptedUnseen } from "../../../../text/hold-words.js";
import { TOLD_COUNT } from "../../../../text/review-words.js";
import { ToldMerge, useToldWays } from "./ToldDecision";

export function ListEnd() {
  const end = useToldWays()?.end ?? null;
  const box = useRef<HTMLDivElement>(null);
  const shown = end !== null;
  // The one button left to press is in sight, however long the list.
  useLayoutEffect(() => {
    if (shown) box.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  return (
    <div
      ref={box}
      data-testid={end ? "list-end" : undefined}
      className={cn(
        end &&
          "mx-1 mt-3.5 mb-1.5 scroll-my-1.5 rounded-lg bg-kind-added-soft p-3 ring-1 ring-kind-added/40 ring-inset",
      )}
    >
      {/* There before its words: a screen reader says only what comes into a region it already knows. */}
      <div aria-live="polite">
        {end && (
          <>
            <div className="flex items-center gap-2 text-sm font-semibold text-kind-added-ink">
              <span
                aria-hidden
                className="grid size-4.5 shrink-0 place-items-center rounded-full bg-kind-added text-kind-glyph"
              >
                <Check className="size-3" strokeWidth={3} />
              </span>
              <span data-testid="list-end-title">{TOLD_COUNT.allAccepted(end.accepted)}</span>
            </div>
            {end.unseen > 0 && (
              <div
                className="mt-1 text-meta font-medium text-kind-changed-ink"
                data-testid="list-end-unseen"
              >
                {acceptedUnseen(end.unseen)}
              </div>
            )}
          </>
        )}
      </div>
      {end && <ToldMerge main size="lg" className="mt-2.5 w-full rounded-lg font-semibold" />}
    </div>
  );
}
