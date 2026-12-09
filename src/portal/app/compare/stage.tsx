// The two live versions: two iframes in one place. Switching changes only which one
// is on top — both stay loaded, so the switch is instant and never flashes white. Side by side
// puts them in two cells, across the canvas or stacked (split-axis.ts). The lens
// moves the same iframes (never re-parented: that would reload them) over its slots, scaled and
// clipped to the element (the band under the element on a wide window, drawn here over the
// canvas; the sheet on a narrow one). An iframe keeps the size its view gives it, so its page does not
// lay itself out anew and the element's rect the agent reported stays true.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { DATA_FRAME, LOOK_FRAME, markLook } from "../../../compare/protocol.js";
import { branchWord } from "../../../text/older-words.js";
import { SIDES, type Side } from "../../../types.js";
import {
  dataFrameLoaded,
  registerDataFrame,
  registerFrame,
  registerLookFrame,
  setFrameZoom,
} from "./controller";
import { DivergedFrame } from "./DivergedFrame";
import { useDataFrame } from "./data-probe";
import {
  drawnRects,
  frameSize,
  LABEL,
  lensPlace,
  setStageSize,
  splitLayout,
  useStageSize,
} from "./geometry";
import { useIsWide } from "./hooks";
import { LensBand, LensFramesBand, useLensShape } from "./Lens";
import { lensTarget } from "./lens-slots";
import { useCompare } from "./model";
import { FixTurnTag } from "./panel/FixTurn";
import { useSplitAxis } from "./split-axis";

// The «Side by side» labels carry the version colour: filled on the leading side, ringed on the other.
const LABEL_LEAD: Record<Side, string> = {
  base: "bg-side-base text-side-base-foreground",
  branch: "bg-side-branch text-side-branch-foreground",
};
const LABEL_PLAIN: Record<Side, string> = {
  base: "bg-background text-foreground ring-1 ring-side-base",
  branch: "bg-background text-foreground ring-1 ring-side-branch",
};

/** Over the band and the sheet (z 50), under the dim of the page above the band and the curtain (61). */
const LENS_FRAME_Z = 60;

type Placed = Record<Side, CSSProperties | null>;
const NOWHERE: Placed = { base: null, branch: null };

export function Stage() {
  const { state, actions } = useCompare();
  // The lens's one shape (lens-rows.ts): the iframes move over its slots only while it has one.
  const shape = useLensShape();
  const wide = useIsWide();
  const box = useRef<HTMLDivElement>(null);
  const app = state.view?.apps.find((a) => a.service === state.app) ?? null;
  // The path the iframes are created with; later navigation is synced by the agents, so the src
  // never changes afterwards (a new src would reload the page). Another app, login mode or load
  // of the view (the pair came back, its proxies anew) — new iframes, opened where the screen is now.
  const key = app ? `${app.service}:${state.view?.login?.on !== false}:${state.frameLoads}` : "";
  const created = useRef({ key: "", start: "/" });
  if (key && created.current.key !== key) created.current = { key, start: state.path };
  const start = created.current.start;
  const lensOn = shape !== null;
  const split = state.mode === "split";
  // Side by side across the canvas, or stacked: the person's choice (split-axis.ts).
  const axis = useSplitAxis();
  // The stage's size, for the split geometry.
  const size = useStageSize();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setStageSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const geo = splitLayout(size, state.scale, axis);
  // The size each iframe has in its view: the lens keeps it.
  const viewport = frameSize(size, state, axis);
  // The branch's probe frame, when one is out (src/portal/app/compare/data-probe.ts).
  const dataFrame = useDataFrame();
  // The rAF loop reads the latest rects and sizes without restarting on every update.
  const now = useRef({ rects: state.lensRects, viewport });
  now.current = { rects: drawnRects(state.lensRects).rects, viewport };

  // The frames resized while the lens is open (the view, its zoom, the sidebar, the window): the element's rects are of
  // the old size — the agents measure it again once the frames stood still for two frames; the crops keep the old
  // rects until they answer.
  const sized = `${viewport.w}x${viewport.h}`;
  const measured = useRef(sized);
  useEffect(() => {
    if (measured.current === sized) return;
    measured.current = sized;
    if (!lensOn) return;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => actions.measureLens());
    });
    return () => cancelAnimationFrame(raf);
  }, [sized, lensOn, actions]);

  // While the lens is open, each iframe follows its slot every frame (the sheet slides in, the band's list scrolls the
  // page around): a new place is drawn only when it changed.
  const [placed, setPlaced] = useState<Placed>(NOWHERE);
  useEffect(() => {
    if (!lensOn) return setPlaced(NOWHERE);
    let raf = 0;
    let last = "";
    const tick = () => {
      const { rects, viewport } = now.current;
      const next: Placed = { base: null, branch: null };
      for (const side of SIDES) {
        const t = lensTarget(side);
        const r = rects[side];
        if (!t || !r) continue;
        const p = lensPlace(t, r);
        setFrameZoom(side, p.k);
        next[side] = {
          position: "fixed",
          left: p.left,
          top: p.top,
          width: viewport.w,
          height: viewport.h,
          transform: `scale(${p.k})`,
          transformOrigin: "0 0",
          clipPath: p.clip,
          zIndex: LENS_FRAME_Z,
          // The lens is a viewer: the wheel goes through the frame to the crop (it scrolls the crop, not the page in it).
          pointerEvents: "none",
        };
      }
      const k = JSON.stringify(next);
      if (k !== last) {
        last = k;
        setPlaced(next);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [lensOn]);

  // The overlay inside each page keeps its size on screen: the page is told the scale it is drawn at (the lens: its
  // crop's, set by the loop above).
  useEffect(() => {
    if (!lensOn) for (const side of SIDES) setFrameZoom(side, split ? geo.k : 1);
  }, [lensOn, split, geo.k]);

  /** Where an iframe stands: its view's place, or (the lens open) its slot — hidden while it has none. */
  const styleOf = (side: Side, n: number): CSSProperties => {
    // Hidden while the lens waits for the rects, a frame keeps the size it is placed at: the agents measure the page laid
    // out as the crop shows it (the whole canvas instead, the page reflowed after — the crop held a stale rect, 2026-11-12).
    if (lensOn)
      return placed[side] ?? { visibility: "hidden", width: viewport.w, height: viewport.h };
    return split
      ? {
          left: geo.cells[n]?.left,
          top: geo.cells[n]?.top,
          width: geo.width,
          height: geo.height,
          transform: `scale(${geo.k})`,
          transformOrigin: "0 0",
          boxShadow: "0 0 0 1px var(--border)",
          zIndex: 1,
          pointerEvents: "auto",
        }
      : {
          zIndex: state.top === side ? 2 : 1,
          pointerEvents: state.top === side ? "auto" : "none",
        };
  };

  return (
    <div
      ref={box}
      data-stage
      data-testid={`stage:${state.mode}`}
      data-mode={state.mode}
      data-axis={split ? axis : undefined}
      className="relative flex-1 overflow-hidden bg-muted"
    >
      {app ? (
        SIDES.map((side, n) => (
          <iframe
            key={`${key}:${side}`}
            ref={(el) => registerFrame(side, el)}
            data-side={side}
            title={side}
            // A removed pair's frames leave its addresses — the next pair may get them.
            src={state.removed ? "about:blank" : `${app[side]}${start}`}
            className="absolute inset-0 h-full w-full border-0 bg-white"
            // Split view and the lens move and scale the same iframes: never re-parented, never reloaded.
            style={styleOf(side, n)}
          />
        ))
      ) : (
        <div className="flex h-full items-center justify-center text-meta text-muted-foreground">
          {state.status === "loading" ? "Connecting versions…" : "site"}
        </div>
      )}
      {app && state.look && !state.removed && (
        // Base's page opened once more, of the size a version has here, out of sight and out of reach: a
        // new frame for each open, so the history of the tab does not grow.
        <iframe
          key={state.look.n}
          ref={registerLookFrame}
          name={LOOK_FRAME}
          title="second look"
          aria-hidden
          tabIndex={-1}
          inert
          src={`${app.base}${markLook(state.look.page)}`}
          className="border-0"
          data-second-look
          style={{
            position: "fixed",
            left: -30_000,
            top: 0,
            width: viewport.w,
            height: viewport.h,
            pointerEvents: "none",
          }}
        />
      )}
      {app && dataFrame && !state.removed && (
        // The branch once more on its probe port, a data file's values moved — of a version's size, out of sight and
        // out of reach, a new frame for each load.
        <iframe
          key={`data:${dataFrame.n}`}
          ref={registerDataFrame}
          name={DATA_FRAME}
          title="data look"
          aria-hidden
          tabIndex={-1}
          inert
          src={dataFrame.src}
          onLoad={dataFrameLoaded}
          className="border-0"
          data-data-look
          style={{
            position: "fixed",
            left: -30_000,
            top: 0,
            width: viewport.w,
            height: viewport.h,
            pointerEvents: "none",
          }}
        />
      )}
      {app &&
        split &&
        // Stacked, the band stands under the upper cell's element and covers the lower cell: its label goes with it.
        SIDES.filter((_, n) => !(shape === "band" && axis === "stacked" && n > 0)).map(
          (side, n) => (
            <div
              key={side}
              data-split-label={side}
              className={`pointer-events-none absolute z-10 inline-flex items-center rounded-full px-2 text-meta font-medium ${
                state.leader === side ? LABEL_LEAD[side] : LABEL_PLAIN[side]
              }`}
              style={{
                left: geo.cells[n]?.left,
                top: (geo.cells[n]?.top ?? 0) - LABEL - 2,
                height: LABEL - 2,
              }}
            >
              {side === "base" ? "Before · base" : `After · ${branchWord(state.pair?.older)}`}
            </div>
          ),
        )}
      {app && split && !(shape === "band" && axis === "stacked") && geo.cells[1] && (
        // The fix round: the agent's turn is over — on the labels' line, at the right edge of the branch's frame.
        <FixTurnTag
          className="pointer-events-none absolute z-10 -translate-x-full"
          style={{
            left: geo.cells[1].left + geo.width * geo.k,
            top: geo.cells[1].top - LABEL - 2,
            height: LABEL - 2,
          }}
        />
      )}
      {/* The version that did not follow: dimmed, with the card — or ringed while the person points (DivergedFrame). */}
      {app && !lensOn && state.diverged && (
        <DivergedFrame
          cell={
            split
              ? (() => {
                  const c = geo.cells[SIDES.indexOf(state.diverged.idle)];
                  return (
                    c && {
                      left: c.left,
                      top: c.top,
                      width: geo.width * geo.k,
                      height: geo.height * geo.k,
                    }
                  );
                })()
              : undefined
          }
        />
      )}
      {shape === "band" && <LensBand />}
      {/* A group's frames — no live version in the lens, the iframes stay where the view puts them. */}
      {wide && <LensFramesBand />}
    </div>
  );
}
