// The view's zoom on the stage (beta.3 P7, 2026-12-08 variant A; 2026-12-14): where a bare window ends under it, the mini-map of
// a frame zoomed past its cell, and the gestures — ⌘ + / ⌘ − / ⌘ 0, a pinch or ⌘ + wheel around the pointer, space + drag —
// in the portal's own document and asked from inside the site (src/agent/view-keys.ts, `onFrameView`).
import { useEffect, useRef, useState } from "react";
import { isTypingTarget } from "../../../compare/typing.js";
import { ZOOM_KEYS, type ZoomAsk } from "../../../compare/zoom-keys.js";
import { WINDOW_END } from "../../../text/zoom-words.js";
import { SIDES } from "../../../types.js";
import { frameZoomOf, onFrameView } from "./controller";
import { GAP, LABEL, type ViewLayout, visibleBox, wheelFactor } from "./geometry";
import { lensPinch, lensZoomStep } from "./lens-view";
import { useCompare } from "./model";
import { viewZoom } from "./view-zoom";

/** Under a bare window shorter than its cell: where the window the site sees ends, and its size (B3-4). */
export function WindowEnd({ layout: l, count }: { layout: ViewLayout; count: number }) {
  if (l.room.y > 0) return null;
  return (
    <>
      {[0, 1].slice(0, count).map((n) => {
        const c = l.cells[n as 0 | 1];
        const v = visibleBox(l, n as 0 | 1);
        const end = l.frames[n as 0 | 1].top + l.height * l.k;
        if (c.top + c.h - end < LABEL) return null;
        return (
          <div
            key={n}
            data-testid="window-end"
            className="pointer-events-none absolute truncate text-center text-meta text-muted-foreground"
            style={{ left: v.left, top: end + GAP, width: v.width }}
          >
            {WINDOW_END(l.width, l.height)}
          </div>
        );
      })}
    </>
  );
}

const MAP_W = 112;
const MAP_H = 84;

/** A frame zoomed past its cell: the whole window small, and the part of it the cells show; drag or click it to move there. */
export function ZoomMap({
  layout: l,
  count,
  lift = 0,
}: {
  layout: ViewLayout;
  count: number;
  /** What stands at the canvas's foot under it, px. */
  lift?: number;
}) {
  const now = useRef(l);
  now.current = l;
  if (l.room.x <= 0 && l.room.y <= 0) return null;
  const c = l.cells[(count - 1) as 0 | 1];
  const fw = l.outer[0].width;
  const fh = l.outer[0].height;
  const s = Math.min(MAP_W / fw, MAP_H / fh);
  const w = fw * s;
  const h = fh * s;
  const view = {
    left: l.pan.x * s,
    top: l.pan.y * s,
    width: Math.min(fw, c.w) * s,
    height: Math.min(fh, c.h) * s,
  };
  /** The view centred on the map's point (its own px). */
  const goTo = (x: number, y: number) => {
    const at = now.current;
    const cell = at.cells[0];
    viewZoom.move(at, x / s - cell.w / 2 - at.pan.x, y / s - cell.h / 2 - at.pan.y);
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    goTo(e.clientX - box.left, e.clientY - box.top);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    goTo(e.clientX - box.left, e.clientY - box.top);
  };
  return (
    <div
      data-testid="zoom-map"
      role="img"
      aria-label="Where the view is in the page"
      title="Where the view is — drag to move"
      onPointerDown={onDown}
      onPointerMove={onMove}
      className="absolute z-20 cursor-pointer rounded-md bg-pane/90 shadow-lift ring-1 ring-border"
      style={{ left: c.left + c.w - w - 10, top: c.top + c.h - h - 10 - lift, width: w, height: h }}
    >
      <div
        data-zoom-map-view
        className="pointer-events-none absolute rounded-[3px] border-2 border-side-branch bg-side-branch/15"
        style={view}
      />
    </div>
  );
}

const isZoomKey = (e: KeyboardEvent): ZoomAsk | null =>
  (e.metaKey || e.ctrlKey) && !e.altKey ? (ZOOM_KEYS[e.code] ?? null) : null;

/** Space on these is theirs: it presses, follows, ticks. */
const ACTIVE = /^(A|BUTTON|SUMMARY|LABEL|INPUT|TEXTAREA|SELECT)$/;

/**
 * The gestures of the view's zoom. The lens open, ⌘ + / ⌘ − step the lens's own zoom (its crops are what is on screen); a
 * pinch over its band is the band's (Lens.tsx).
 */
export function ZoomGestures({ layout, lensOn }: { layout: ViewLayout; lensOn: boolean }) {
  const { state } = useCompare();
  const now = useRef({ layout, lensOn, split: state.mode === "split" });
  now.current = { layout, lensOn, split: state.mode === "split" };
  const [holding, setHolding] = useState(false);
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);
  const pannable = layout.room.x > 0 || layout.room.y > 0;

  useEffect(() => {
    const zoomBy = (ask: "in" | "out" | "fit") => {
      const { layout: l, lensOn } = now.current;
      if (lensOn) return ask === "fit" ? lensZoomStep(0) : lensZoomStep(ask === "in" ? 1 : -1);
      if (ask === "fit") viewZoom.fit();
      else viewZoom.step(l, ask === "in" ? 1 : -1);
    };
    // ⌘ + / ⌘ − / ⌘ 0 in the portal's own document: the browser would zoom the whole tab.
    const onKey = (e: KeyboardEvent) => {
      const ask = isZoomKey(e);
      if (ask) {
        e.preventDefault();
        zoomBy(ask);
        return;
      }
      if (e.code !== "Space" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const l = now.current.layout;
      if (now.current.lensOn || (l.room.x <= 0 && l.room.y <= 0)) return;
      if (isTypingTarget(e.composedPath(), { roles: true })) return;
      const at = document.activeElement;
      if (at && at !== document.body && (ACTIVE.test(at.tagName) || at.tagName === "IFRAME"))
        return;
      e.preventDefault();
      if (!e.repeat) setHolding(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setHolding(false);
    };
    // A pinch or ⌘ + wheel over the stage, outside the frames (the gaps, the labels, the empty cell under a window).
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const stage = (e.target as Element | null)?.closest?.("[data-stage]");
      if (!stage) return;
      e.preventDefault();
      // The lens open: a pinch over it is its crops' zoom (both crops, from the scale they are drawn at).
      if (now.current.lensOn) return lensPinch(frameZoomOf("branch"), wheelFactor(e.deltaY));
      const box = stage.getBoundingClientRect();
      const l = now.current.layout;
      viewZoom.to(l, l.k * wheelFactor(e.deltaY), {
        x: e.clientX - box.left,
        y: e.clientY - box.top,
      });
    };
    const onBlur = () => setHolding(false);
    addEventListener("keydown", onKey);
    addEventListener("keyup", onUp);
    addEventListener("blur", onBlur);
    addEventListener("wheel", onWheel, { passive: false });
    onFrameView((side, ask) => {
      const { layout: l, split } = now.current;
      if (ask.zoom) zoomBy(ask.zoom);
      else if (ask.pan) setHolding(ask.pan === "hold");
      else if (ask.wheel && !now.current.lensOn) {
        // the page's own px to the stage's: its frame's corner and the view's scale
        const f = l.frames[split ? (SIDES.indexOf(side) as 0 | 1) : 0];
        viewZoom.to(l, l.k * wheelFactor(ask.wheel.dy), {
          x: f.left + ask.wheel.x * l.k,
          y: f.top + ask.wheel.y * l.k,
        });
      }
    });
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onUp);
      removeEventListener("blur", onBlur);
      removeEventListener("wheel", onWheel);
      onFrameView(null);
    };
  }, []);

  if (!(holding && pannable && !lensOn) && !dragging) return null;
  // Space held: a sheet over the frames takes the drag (the pages under it get none of it).
  return (
    <div
      data-testid="pan-sheet"
      className={`absolute inset-0 z-[55] ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging({ x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        viewZoom.move(now.current.layout, dragging.x - e.clientX, dragging.y - e.clientY);
        setDragging({ x: e.clientX, y: e.clientY });
      }}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
    />
  );
}
