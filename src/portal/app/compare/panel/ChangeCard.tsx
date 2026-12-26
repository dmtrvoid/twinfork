// With the panel folded: the open change of a branch told as reasons is named and decided where it is seen — a card at the frame
// round its place in the branch's version, as a tooltip of that frame (card-place.ts). One, always shown: nothing hides it but
// what has the same buttons — the panel unfolded, the lens — and the highlights turned off, with the frames. It is dark whatever
// the theme: on a light site that is what the eye finds.
import { useLayoutEffect, useRef, useState } from "react";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { cardAt, EDGE } from "../card-place";
import { type ViewLayout, visibleBox } from "../geometry";
import { useCanDecide, useCompare } from "../model";
import { useStandRect } from "../stand-rect";
import { DecideButtons, Refused } from "./LensDecide";
import { type SiteDecision, useSiteDecision } from "./reason-mode";

/** How far the frame drawn round the place goes past it, px of the screen (src/agent/overlay.ts). */
const FRAME_PAD = 3;
/** The card's widest: a longer name is cut. */
const CARD_W = 300;

export function ChangeCard({ layout }: { layout: ViewLayout }) {
  const { panelOpen, highlight, mode, top, lensSubject } = useCompare().state;
  const of = useSiteDecision();
  const can = useCanDecide();
  const split = mode === "split";
  if (!of?.card || panelOpen || lensSubject || !highlight || !can || !(split || top === "branch"))
    return null;
  return <Card of={of} at={of.card} layout={layout} cell={split ? 1 : 0} />;
}

function Card({
  of,
  at,
  layout,
  cell,
}: {
  of: SiteDecision;
  at: "place" | "corner";
  layout: ViewLayout;
  /** The branch's cell of the view. */
  cell: 0 | 1;
}) {
  const rect = useStandRect();
  const own = useRef<HTMLElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // Its size is its words': known once it is drawn, and seen from then on.
  useLayoutEffect(() => {
    const el = own.current;
    if (el && (el.offsetWidth !== size?.width || el.offsetHeight !== size.height))
      setSize({ width: el.offsetWidth, height: el.offsetHeight });
  });
  // The page has the place, and has not said where.
  if (at === "place" && !rect) return null;
  const seen = visibleBox(layout, cell);
  const frame = layout.frames[cell];
  const { k } = layout;
  // A place the page draws nothing of now is no place to stand at.
  const drawn = at === "place" && rect && rect.w > 0 && rect.h > 0 ? rect : null;
  const place = cardAt(
    drawn && {
      left: frame.left + drawn.x * k - FRAME_PAD,
      top: frame.top + drawn.y * k - FRAME_PAD,
      width: drawn.w * k + FRAME_PAD * 2,
      height: drawn.h * k + FRAME_PAD * 2,
    },
    seen,
    size ?? { width: 0, height: 0 },
  );
  const [left, y] = [Math.round(place.left), Math.round(place.top)];
  const name = CHANGE_WORDS.head(of.n, of.part?.name ?? of.name);
  return (
    <section
      ref={own}
      data-change-card={place.side}
      // `bg-background`, not `bg-pane`: the pane's colour is worked out where the page's theme is set, not where `dark` is.
      aria-label={name}
      className="dark absolute z-15 flex w-max flex-col gap-1.75 rounded-lg bg-background px-2.25 pt-1.75 pb-2 text-foreground shadow-lift"
      style={{
        left,
        top: y,
        maxWidth: Math.min(CARD_W, seen.width - EDGE * 2),
        visibility: size ? undefined : "hidden",
      }}
    >
      <div className="truncate text-title font-semibold" title={name}>
        {name}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-1.25">
          <DecideButtons of={of} at={`${left} ${y}`} />
        </div>
        <Refused error={of.error} />
      </div>
    </section>
  );
}
