// The two live versions: two iframes in one place. Switching changes only which one
// is on top — both stay loaded, so the switch is instant and never flashes white. Side by side
// puts them in two cells, across the canvas or stacked (split-axis.ts). The lens
// moves the same iframes (never re-parented: that would reload them) over its slots, scaled and
// clipped to the element (the band under the element on a wide window, drawn here over the
// canvas; the sheet on a narrow one). An iframe keeps the size its view gives it, so its page does not
// lay itself out anew and the element's rect the agent reported stays true.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { DATA_FRAME, firstVisit, LOOK_FRAME, markLook } from "../../../compare/protocol.js";
import { baseWord } from "../../../text/new-branch-words.js";
import { branchWord } from "../../../text/older-words.js";
import { SIDES, type Side } from "../../../types.js";
import { usePageChange } from "./auto-lens";
import { CHANGE_BAR, ChangeBar } from "./ChangeBar";
import { CodeStrip } from "./CodeStrip";
import {
  dataFrameLoaded,
  registerDataFrame,
  registerFrame,
  registerLookFrame,
  setFrameZoom,
  setTouchScreen,
} from "./controller";
import { DeviceBezel, DeviceDetails } from "./DeviceFrame";
import { DivergedFrame } from "./DivergedFrame";
import { useDataFrame } from "./data-probe";
import { isTouchScreen, screenCorners, useDeviceScreen } from "./device";
import {
  type CellBox,
  cellClip,
  type DeviceBox,
  drawnRects,
  LABEL,
  lensLayout,
  lensPlace,
  setStageSize,
  visibleBox,
} from "./geometry";
import { useIsWide } from "./hooks";
import { KeptPage } from "./KeptPage";
import { LensBand, LensFramesBand, useLensShape } from "./Lens";
import { lensTarget } from "./lens-slots";
import { useSnapHold } from "./lens-snap";
import { MobileHint, useAutoPhone } from "./MobileHint";
import { useCompare } from "./model";
import { NothingChangedTag } from "./NothingChanged";
import { ChangeCard } from "./panel/ChangeCard";
import { FixTurnTag } from "./panel/FixTurn";
import { ServiceLogs } from "./ServiceLogs";
import { hasSiteUse, SiteHint, SiteSwitch, SiteUseBar } from "./SiteUse";
import { useSplitAxis } from "./split-axis";
import { TextAnswers } from "./TextAnswers";
import {
  followSelection,
  GLIDE_MS,
  stripUp,
  useFullLayout,
  useViewLayout,
  useViewZoom,
} from "./view-zoom";
import { WindowEnd, ZoomGestures, ZoomMap } from "./ZoomParts";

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
/** What «Before · base» and «After · branch» take of their line. */
const SIDE_LABEL = 100;

type Placed = Record<Side, CSSProperties | null>;
const NOWHERE: Placed = { base: null, branch: null };

/** The cell (and frame) of the nth version shown: 0 or 1, the type the layout's pairs are indexed by. */
const cellOf = (n: number): 0 | 1 => (n === 0 ? 0 : 1);

export function Stage() {
  const { state, actions } = useCompare();
  useAutoPhone();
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
  if (key && created.current.key !== key) {
    const first = state.firstVisit?.load === state.frameLoads ? state.firstVisit : null;
    created.current = { key, start: first ? firstVisit(first.at) : state.path };
  }
  const start = created.current.start;
  const lensOn = shape !== null;
  // The band waits for the pictures of the pages: they stay in the view until those can take their place.
  const snapHold = useSnapHold();
  const hold = shape === "band" && snapHold;
  const onPage = usePageChange() !== null;
  const split = state.mode === "split";
  // Side by side across the canvas, or stacked: the person's choice (split-axis.ts).
  const axis = useSplitAxis();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setStageSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A device chosen in the toolbar (device.ts): the versions are its screen, in its bezel, in their cells.
  const device = useDeviceScreen();
  // The site's window (a device, a desktop size, the canvas — the same in Overlay and split) at the view's zoom.
  const geo = useViewLayout();
  const full = useFullLayout();
  // The size each iframe has: the window the site sees, whatever the view and the zoom; the lens keeps it.
  const viewport = { w: geo.width, h: geo.height };
  // The branch's probe frame, when one is out (src/portal/app/compare/data-probe.ts).
  const dataFrame = useDataFrame();
  // The selection moved to an element: the view zoomed past its cell glides to it, an element too large gets a scale it fits
  // at (view-zoom.ts, `followSelection`). The lens has its own place for it.
  const followed = split ? state.leader : state.top;
  // A place being shown is followed as the selection is: it must be in the cell to be seen.
  const selRect =
    state.showing?.rects[followed] ?? state.uncovered?.[followed] ?? state.selRects[followed];
  const { glide, refollow } = useViewZoom();
  // Not the scale: the person zooming in on the element is not undone — only a scale the follow set itself is followed again.
  const selKey = selRect ? `${followed}:${JSON.stringify(selRect)}:${refollow ?? 0}` : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the rect, the side and the scale
  useEffect(() => {
    if (!selRect || lensOn || geo.cells[0].w <= 1) return;
    // By the whole cell: over the strip of code the place is brought out by the layout itself, at the scale it has.
    followSelection(full, split ? cellOf(SIDES.indexOf(followed)) : 0, selRect);
  }, [selKey, lensOn]);
  const gliding = (glide ?? 0) > 0;
  // The rAF loop reads the latest rects and sizes without restarting on every update.
  const now = useRef({ rects: state.lensRects, viewport, hold });
  now.current = { rects: drawnRects(state.lensRects).rects, viewport, hold };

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
      const { rects, viewport, hold } = now.current;
      const next: Placed = { base: null, branch: null };
      for (const side of SIDES) {
        const t = lensTarget(side);
        const r = rects[side];
        if (!t || !r) continue;
        const p = lensPlace(t, r);
        if (!hold) setFrameZoom(side, p.k);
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
  // `pan`: zoomed past its cell, the view can be moved — space held in the page is the portal's grab then.
  const pannable = geo.room.x > 0 || geo.room.y > 0;
  useEffect(() => {
    if (!lensOn) for (const side of SIDES) setFrameZoom(side, geo.k, pannable);
  }, [lensOn, geo.k, pannable]);
  const touch = isTouchScreen(device);
  useEffect(() => setTouchScreen(touch), [touch]);

  /** Where an iframe stands: its view's place, or (the lens open) its slot — hidden while it has none. */
  const styleOf = (side: Side, n: number): CSSProperties => {
    // Hidden while the lens waits for the rects, a frame keeps the size it is placed at: the agents measure the page laid
    // out as the crop shows it (the whole canvas instead, the page reflowed after — the crop held a stale rect, 2026-11-12).
    if (lensOn && !hold)
      return placed[side] ?? { visibility: "hidden", width: viewport.w, height: viewport.h };
    // The view's place: its cell (Overlay — the one cell, the version on top reachable), at the view's scale, cut to the cell.
    const own = cellOf(split ? n : 0);
    const at = geo.frames[own];
    // Not measured yet: the canvas as CSS has it, not a window of 1 px the page would lay itself out in first.
    if (geo.cells[0].w <= 1) return { zIndex: state.top === side ? 2 : 1 };
    return {
      left: at.left,
      top: at.top,
      width: geo.width,
      height: geo.height,
      transform: `scale(${geo.k})`,
      transformOrigin: "0 0",
      transition: gliding ? `left ${GLIDE_MS}ms ease, top ${GLIDE_MS}ms ease` : undefined,
      clipPath: cellClip(geo, own),
      boxShadow: split && !device?.frame ? "0 0 0 1px var(--border)" : undefined,
      borderRadius: device ? screenCorners(device) : undefined,
      zIndex: split ? 1 : state.top === side ? 2 : 1,
      pointerEvents: !hold && (split || state.top === side) ? "auto" : "none",
    };
  };
  /** Split: each version its cell; Overlay: the one. */
  const shown = split ? SIDES : SIDES.slice(0, 1);
  const shownAt = shape === "band" ? lensLayout(geo) : geo;
  const visible = (n: number) => visibleBox(shownAt, cellOf(split ? n : 0));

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
      {app &&
        device?.frame &&
        !lensOn &&
        shown.map((side, n) => (
          <InCell key={side} cell={geo.cells[cellOf(n)]}>
            {(at) => (
              <>
                <DeviceBezel
                  outer={at(geo.outer[cellOf(n)])}
                  screen={device}
                  side={side}
                  k={geo.k}
                />
                <DeviceDetails
                  outer={at(geo.outer[cellOf(n)])}
                  screen={device}
                  k={geo.k}
                  // Overlay: one screen, the bar of the version on top.
                  tint={state.tint[split ? side : state.top]}
                />
              </>
            )}
          </InCell>
        ))}
      {app && !lensOn && !device?.frame && (
        // A bare window shorter than its cell: where the site's window ends, and its size (2026-12-14, B3-4).
        <WindowEnd layout={geo} count={shown.length} />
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
              className={`pointer-events-none absolute z-10 inline-block truncate rounded-full px-2 text-meta font-medium ${
                state.leader === side ? LABEL_LEAD[side] : LABEL_PLAIN[side]
              }`}
              style={{
                left: visible(n).left,
                top: Math.max(geo.cells[cellOf(n)].top, visible(n).top) - LABEL - 2,
                height: LABEL - 2,
                lineHeight: `${LABEL - 2}px`,
                maxWidth: visible(n).width,
              }}
            >
              {side === "base"
                ? `Before · ${baseWord(state.pair?.start)}`
                : `After · ${branchWord(state.pair?.older)}`}
            </div>
          ),
        )}
      {app && split && !(shape === "band" && axis === "stacked") && (
        // On the labels' line, at the right edge of the branch's frame: the page is the same in both; the fix round — the
        // agent's turn is over. No wider than the label beside them leaves.
        <div
          className="pointer-events-none absolute z-10 flex -translate-x-full justify-end gap-1.5"
          style={{
            left: visible(1).left + visible(1).width,
            top: Math.max(geo.cells[1].top, visible(1).top) - LABEL - 2,
            height: LABEL - 2,
            maxWidth: Math.max(0, visible(1).width - SIDE_LABEL),
          }}
        >
          <NothingChangedTag />
          <FixTurnTag />
          {!lensOn && !state.removed && hasSiteUse(state) && (
            <SiteSwitch short={visible(1).width < 420} />
          )}
        </div>
      )}
      {/* The version that did not follow: dimmed, with the card — or ringed while the person points (DivergedFrame). */}
      {app && !lensOn && state.diverged && (
        <DivergedFrame cell={split ? visible(SIDES.indexOf(state.diverged.idle)) : undefined} />
      )}
      {/* Over the top of the sites: with the strip of code over their foot it would cover the place that is kept in sight. */}
      {app && !lensOn && !state.removed && !stripUp(state) && <MobileHint />}
      {app && !lensOn && (
        <ZoomMap layout={geo} count={shown.length} lift={onPage ? CHANGE_BAR : 0} />
      )}
      {app && !lensOn && !state.removed && <SiteUseBar lift={onPage} top={stripUp(state)} />}
      {app && !lensOn && !state.removed && <SiteHint layout={geo} />}
      {app && !lensOn && !state.removed && <ChangeBar />}
      {app && !state.removed && <ChangeCard layout={geo} />}
      {app && <ZoomGestures layout={geo} lensOn={lensOn} />}
      {app && !lensOn && !state.removed && <TextAnswers layout={geo} />}
      {app && !lensOn && !state.removed && <ServiceLogs layout={geo} />}
      {app && !state.removed && <KeptPage layout={geo} />}
      {shape === "band" && <LensBand />}
      {app && !state.removed && <CodeStrip />}
      {/* A group's frames — no live version in the lens, the iframes stay where the view puts them. */}
      {wide && <LensFramesBand />}
    </div>
  );
}

/** A box over one cell that cuts what it holds at the cell's edges: a device zoomed in past its cell keeps its bezel in it. */
function InCell({
  cell,
  children,
}: {
  cell: CellBox;
  children: (at: (b: DeviceBox) => DeviceBox) => React.ReactNode;
}) {
  const at = (b: DeviceBox): DeviceBox => ({
    ...b,
    left: b.left - cell.left,
    top: b.top - cell.top,
  });
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute overflow-hidden"
      style={{ left: cell.left, top: cell.top, width: cell.w, height: cell.h }}
    >
      {children(at)}
    </div>
  );
}
