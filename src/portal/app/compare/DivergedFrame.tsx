// The versions diverged, on the frame of the version that did not follow (decisions 2026-12-08): the frame is dimmed, a
// card in its middle says why in one line and offers the one way out — «Point to it in base» — and a small link «or reload both pages»
// under it. After the first button the dim is gone: the frame is ringed, a tag over it says what to click, Esc or «Cancel»
// ends it. The person's click in that frame is then theirs alone (session.alignDiverged) — only the look is here.
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { DIVERGED } from "../../../text/diverged-words.js";
import { SIDE_NAMES } from "../pairs/format";
import { escTop } from "./esc-order";
import { LABEL } from "./geometry";
import { useCompare } from "./model";

interface Cell {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
}

/** What the person clicks, from the step's words: «click “Me”» — «“Me”»; none named — undefined. */
export const thingOf = (step: string): string | undefined => step.match(/“[^”]+”/)?.[0];

/** The quiet way out under the card's one button: a muted underlined link, the same action as ever (both pages reload). */
function ReloadLink() {
  const { actions } = useCompare();
  return (
    <button
      type="button"
      data-testid="diverged-reload"
      className="cursor-pointer bg-transparent p-0 text-meta text-muted-foreground underline underline-offset-2 hover:text-foreground"
      onClick={() => actions.reloadFrames()}
    >
      {DIVERGED.reload}
    </button>
  );
}

export function DivergedFrame({ cell }: { cell?: Cell }) {
  const { state, actions } = useCompare();
  const diverged = state.diverged;
  const live = !!diverged && !diverged.check;
  const aligning = live && diverged.aligning;
  // Esc ends the pointing, unless something opened later (the comment box, the lens) is on top.
  useEffect(() => {
    if (!aligning) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || escTop() !== null) return;
      actions.alignDiverged(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aligning, actions]);
  // «Different start» keeps its line over the site (its button is «compare from the same start»); the pointing is shared.
  if (!live || (!aligning && diverged.cause === "start")) return null;
  const idle = SIDE_NAMES[diverged.idle];
  const place = cell
    ? { left: cell.left, top: cell.top, width: cell.width, height: cell.height }
    : { left: 0, top: 0, width: "100%", height: "100%" };
  if (aligning) {
    // The tag stands outside the frame's content: in the line of the labels over the frame (split), else at its foot.
    const tag = cell
      ? { left: (cell.left ?? 0) + 108, top: (cell.top ?? 0) - LABEL - 2, height: LABEL - 2 }
      : { left: "50%", bottom: 8, transform: "translateX(-50%)" };
    return (
      <>
        <div
          data-testid="diverged-pointing-ring"
          className="pointer-events-none absolute z-20 rounded-sm ring-3 ring-primary ring-inset"
          style={place}
        />
        <span
          data-testid="diverged-pointing"
          data-side={diverged.idle}
          className="absolute z-20 inline-flex items-center gap-2 rounded-full bg-primary pr-1 pl-3 font-semibold text-meta whitespace-nowrap text-primary-foreground shadow-md"
          style={tag}
        >
          {DIVERGED.clickSameHere(thingOf(diverged.step), diverged.typing)}
          <button
            type="button"
            className="rounded-full px-2 font-normal text-primary-foreground/80 hover:bg-primary-foreground/15 hover:text-primary-foreground"
            onClick={() => actions.alignDiverged(false)}
          >
            {DIVERGED.cancel}
          </button>
        </span>
      </>
    );
  }
  // One version on top and it is not the one that lagged: its page is what the person works in — no dim over it, the
  // card is a compact bar at the foot that takes the pointer only where it stands.
  if (!cell && state.top !== diverged.idle) {
    return (
      <div
        data-testid="diverged-lag"
        data-side={diverged.idle}
        className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center"
      >
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border bg-background px-3 py-2 shadow-lg">
          <span className="text-ui">
            <span className="font-semibold text-foreground">{DIVERGED.lagTitle(idle)}</span>
            <span className="ml-2 text-muted-foreground">
              {DIVERGED.lagReason(idle, diverged.missing, diverged.unrepeated, diverged.typing)}
            </span>
          </span>
          <Button variant="pri" size="24" onClick={() => actions.alignDiverged(true)}>
            {DIVERGED.align(idle)}
          </Button>
          <ReloadLink />
        </div>
      </div>
    );
  }
  return (
    <div
      data-testid="diverged-lag"
      data-side={diverged.idle}
      className="absolute z-20 flex items-center justify-center bg-background/70"
      style={place}
    >
      <div className="w-72 max-w-[90%] rounded-xl border bg-background p-5 text-center shadow-lg">
        <div className="font-semibold text-base text-foreground">{DIVERGED.lagTitle(idle)}</div>
        <p className="mt-1 mb-4 text-muted-foreground text-ui">
          {DIVERGED.lagReason(idle, diverged.missing, diverged.unrepeated, diverged.typing)}
        </p>
        <Button
          variant="pri"
          className="h-10 w-full font-semibold text-sm"
          onClick={() => actions.alignDiverged(true)}
        >
          {DIVERGED.align(idle)}
        </Button>
        <p data-testid="diverged-hint" className="mt-2 text-muted-foreground text-meta">
          {DIVERGED.lagHint(idle, thingOf(diverged.step), diverged.typing)}
        </p>
        <div className="mt-1">
          <ReloadLink />
        </div>
      </div>
    </div>
  );
}
