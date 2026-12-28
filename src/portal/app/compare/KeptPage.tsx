// The page a change is opened from, over the live windows (page-keep.ts): dimmed where it stood, until the next one is drawn.
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { SIDES } from "../../../types.js";
import type { ViewLayout } from "./geometry";
import { pictureOf } from "./lens-snap";
import { useCompare } from "./model";
import { dropPage, KEEP_LIFT_MS, liftPage, startLoads, useKeptPage } from "./page-keep";

export function KeptPage({ layout }: { layout: ViewLayout }) {
  const { state } = useCompare();
  const kept = useKeptPage();
  const phase = kept?.phase;
  const starts = startLoads(state);
  const preparing = !!state.preparing;
  useEffect(() => {
    // Both databases go back first: what loads meanwhile is no page of the way.
    if (phase === "stand" && !preparing && !starts) liftPage();
  }, [phase, starts, preparing]);
  useEffect(() => dropPage, []);
  if (!kept) return null;
  const split = state.mode === "split";
  return (split ? SIDES : [state.top]).map((side, n) => {
    const own = n === 0 ? 0 : 1;
    const c = layout.cells[own];
    const f = layout.frames[own];
    const drawn = pictureOf(kept.pics?.[side] ?? null);
    // This version gave no picture: its live page is all there is to see.
    if (!drawn && kept.phase !== "draw") return null;
    return (
      <div
        key={side}
        aria-hidden
        data-kept-page={side}
        className="absolute z-5 overflow-hidden"
        style={{ left: c.left, top: c.top, width: c.w, height: c.h }}
      >
        <div
          className={cn(
            "absolute transition-opacity ease-out motion-reduce:transition-none",
            kept.phase === "lift" && "opacity-0",
          )}
          style={{
            left: f.left - c.left,
            top: f.top - c.top,
            width: layout.width * layout.k,
            height: layout.height * layout.k,
            transitionDuration: `${KEEP_LIFT_MS}ms`,
          }}
        >
          {drawn && (
            <img alt="" src={drawn.url} className="absolute inset-0 size-full max-w-none" />
          )}
          <div className="absolute inset-0 bg-black/60" />
        </div>
      </div>
    );
  });
}
