// The place of a change shown by the window going out round it (compare/showing.ts says when, and for how long): both sites and
// Twinfork's panels behind darkened glass, the place in each version left clear. The clear part closes in on it from the whole
// page, so the eye is led there; from a step to the next place it moves on under one glass, thinner while the page changes.
// At the end the glass goes and the place stays the clear one: the lens takes over from there. At a step of the slow show the
// press is marked on the place — the only bright thing in the window — and a quiet line at the foot of the sites says who presses, and how to skip.
// The glass is over the window and takes no press: whatever is pressed gets it, and the window is back at once. The frames are
// not touched — a filter on the glass is the compositor's work, whatever the size of the page under it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { HELD_KEYS } from "../../../compare/keytable.js";
import { showsSlowly } from "../../../compare/replay.js";
import { SHOW_WORDS, showLine } from "../../../compare/show-words.js";
import type { ShowingView } from "../../../compare/showing.js";
import { SHOW_CLOSE_MS } from "../../../text/rules.js";
import { SIDES, type Side } from "../../../types.js";
import { modalLayerOpen } from "../shell/layers";
import { stripTop, useStageSize, visibleBox } from "./geometry";
import { type CompareState, useCompare } from "./model";
import { useKeptPage } from "./page-keep";
import {
  type Box,
  between,
  HOLE_ROUND,
  holeOf,
  lineAt,
  MARK_R,
  markAt,
  markBox,
  pathOf,
} from "./show-place";
import { stripUp, useViewLayout } from "./view-zoom";

/** How far the glass blurs, px: the sites — their words are not read; the panels — less, they only stop calling. */
const SITE_BLUR = 5;
const PANELS_BLUR = 2;
/** What is left of the light behind the glass. */
const LIGHT = 0.4;
/** How much of the glass is left between two places: the page is seen to change, and the show is seen to go on. */
const BETWEEN = 0.25;
/** The glass thins, and the words and the mark of a step taken go, in this long. */
const THIN_MS = 200;
/** The mark comes to the point it presses in this long, and presses. */
const TAP_IN_MS = 150;
/**
 * White, with dark rims: on a dark site the rims are not seen, on a light one they are what is.
 */
const MARK_LOOK =
  "size-11 rounded-full bg-white/70 shadow-[0_0_0_1.5px_rgb(0_0_0/0.6),0_0_0_7px_rgb(255_255_255/0.3),0_0_0_8.5px_rgb(0_0_0/0.45)]";

const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
/** A number on its way: sent elsewhere, it goes on from where it is. */
function moving(quick: boolean) {
  let [from, to, since, ms] = [0, 0, 0, 1];
  const at = (t: number) => (quick ? to : from + (to - from) * smooth((t - since) / ms));
  return {
    at,
    send(v: number, t: number, over: number) {
      if (v !== to) [from, to, since, ms] = [at(t), v, t, over];
    },
  };
}
/** The middle of a box: where a clear part with no place before it opens, under glass already dim. */
const midOf = (b: Box): Box => ({
  left: b.left + b.width / 2,
  top: b.top + b.height / 2,
  width: 0,
  height: 0,
});
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const glass = (blur: number, p: number) =>
  `blur(${(blur * p).toFixed(2)}px) brightness(${(1 - (1 - LIGHT) * p).toFixed(3)})`;

/** A press or a key while a show is on: Esc skips the slow one, anything else does its own job with the window back at once. */
function useLetGo() {
  const { state, actions } = useCompare();
  const now = useRef(state);
  now.current = state;
  // Once, as the screen opens: before the listeners that take a key for themselves (panel/open-change.tsx).
  useEffect(() => {
    const slow = () => showsSlowly(now.current.scenarios);
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || HELD_KEYS.has(e.key) || (!slow() && !now.current.showing)) return;
      if (e.key !== "Escape" || !slow() || modalLayerOpen()) return actions.liftShow();
      e.preventDefault();
      e.stopImmediatePropagation();
      actions.skipShow();
    };
    const onPress = (e: PointerEvent) => {
      if (!slow() && !now.current.showing) return;
      if (!(e.target as Element | null)?.closest?.("[data-show-skip]")) actions.liftShow();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
    };
  }, [actions]);
}

export function ShowGlass() {
  useLetGo();
  const { showing } = useCompare().state;
  if (!showing || showing.phase === "look") return null;
  return createPortal(<Glass showing={showing} />, document.body);
}

/** Each version on screen: where it is seen, and the clear part in it; null — the place is not in this version. */
interface Seen {
  side: Side;
  cell: Box;
  hole: Box | null;
}

/** Read as they stand now: the frames may be on their way (the view glides to the place). */
function seenNow(
  { mode, top }: Pick<CompareState, "mode" | "top">,
  layout: ReturnType<typeof useViewLayout>,
  rects: ShowingView["rects"],
): Seen[] {
  const stage = document.querySelector("[data-stage]")?.getBoundingClientRect();
  if (!stage) return [];
  return (mode === "split" ? SIDES : [top]).flatMap((side): Seen[] => {
    const frame = document.querySelector<HTMLElement>(`iframe[data-side="${side}"]`);
    if (!frame?.offsetWidth) return [];
    const box = visibleBox(layout, mode === "split" && side === "branch" ? 1 : 0);
    const cell = { ...box, left: box.left + stage.left, top: box.top + stage.top };
    const at = frame.getBoundingClientRect();
    const rect = rects[side];
    return [{ side, cell, hole: rect && holeOf(rect, at, at.width / frame.offsetWidth, cell) }];
  });
}

function Glass({ showing }: { showing: ShowingView }) {
  const { state } = useCompare();
  const layout = useViewLayout();
  const site = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const taps = useRef<Partial<Record<Side, HTMLDivElement | null>>>({});
  const now = useRef({ showing, layout, state });
  now.current = { showing, layout, state };
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const quick = calm();
    const strength = moving(quick);
    /** The line and the marks. */
    const words = moving(quick);
    /** The clear part's way to the place shown now (`place`), from where it stood (`from`; none — from the whole page). */
    let place = "";
    let moved = 0;
    let from: Partial<Record<Side, Box>> | null = null;
    let drawn: Partial<Record<Side, Box>> = {};
    let tapped: number | null = null;
    let raf = 0;
    let said = "";
    const draw = () => {
      const { showing: s, layout: l, state: st } = now.current;
      const t = performance.now();
      const key = `${s.kind}${s.at}`;
      if (key !== place) {
        from = place ? drawn : null;
        place = key;
        moved = t;
        tapped = null;
      }
      if (s.phase === "tap") tapped ??= t;
      const lit = s.phase === "on" || s.phase === "tap";
      strength.send(
        lit ? 1 : s.phase === "between" ? BETWEEN : 0,
        t,
        s.phase === "between" ? THIN_MS : SHOW_CLOSE_MS,
      );
      words.send(lit ? 1 : 0, t, lit ? SHOW_CLOSE_MS : THIN_MS);
      const p = strength.at(t);
      const w = words.at(t);
      const there = quick ? 1 : smooth((t - moved) / SHOW_CLOSE_MS);
      const seen = seenNow(st, l, s.rects);
      const all = pathOf({ left: 0, top: 0, width: innerWidth, height: innerHeight });
      const cells = seen.map((x) => pathOf(x.cell)).join("");
      drawn = {};
      let clear = "";
      for (const { side, cell, hole } of seen) {
        if (!hole) continue;
        const start = from ? (from[side] ?? midOf(hole)) : cell;
        const at = between(start, hole, there);
        drawn[side] = at;
        clear += pathOf(at, HOLE_ROUND * (from ? 1 : there));
      }
      const lay = (el: HTMLElement | null, path: string, blur: number) => {
        if (!el) return;
        el.style.clipPath = `path(evenodd, "${path}")`;
        el.style.backdropFilter = glass(blur, p);
      };
      lay(site.current, `${cells}${clear}`, SITE_BLUR);
      lay(panels.current, `${all}${cells}`, PANELS_BLUR);
      const taken: Box[] = [];
      for (const { side, cell, hole } of seen) {
        const tap = taps.current[side];
        if (hole) taken.push(hole);
        if (tap) tap.style.opacity = hole ? String(w) : "0";
        if (!tap || !hole) continue;
        const q = tapped === null ? 0 : quick ? 1 : ease((t - tapped) / TAP_IN_MS);
        const of = s.step && "at" in s.step ? s.step.at : undefined;
        const point = {
          x: hole.left + hole.width * (of?.x ?? 0.5),
          y: hole.top + hole.height * (of?.y ?? 0.5),
        };
        const waits = markAt(hole, point, cell);
        taken.push(markBox(waits));
        tap.style.left = `${waits.x + (point.x - waits.x) * q - MARK_R}px`;
        tap.style.top = `${waits.y + (point.y - waits.y) * q - MARK_R}px`;
        tap.style.transform = `scale(${1.6 - 0.6 * w - 0.25 * q})`;
      }
      const el = line.current;
      if (el) {
        el.style.opacity = String(w);
        const size = { width: el.offsetWidth, height: el.offsetHeight };
        const at = lineAt(
          seen.map((x) => x.cell),
          taken,
          size,
        );
        const corner = `${at.left} ${at.top}`;
        if (corner !== said) {
          said = corner;
          setAt(at);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);

  const { step } = showing;
  // A key pressed alone has no place of its own: the line says it.
  const marked = step && "target" in step && step.target;
  return (
    <div data-show={showing.kind} className="pointer-events-none fixed inset-0 z-[90]">
      <div ref={panels} data-show-glass="panels" className="absolute inset-0" />
      <div ref={site} data-show-glass="site" className="absolute inset-0" />
      {marked &&
        SIDES.filter((side) => showing.rects[side]).map((side) => (
          <div
            key={side}
            ref={(el) => {
              taps.current[side] = el;
            }}
            data-show-tap={side}
            className={cn("absolute opacity-0", MARK_LOOK)}
          />
        ))}
      {step && <Line ref={line} showing={showing} step={step} at={at} />}
    </div>
  );
}

function Line({
  ref,
  showing,
  step,
  at,
}: {
  ref: React.Ref<HTMLDivElement>;
  showing: ShowingView;
  step: NonNullable<ShowingView["step"]>;
  at: { left: number; top: number } | null;
}) {
  const { actions } = useCompare();
  return (
    // Quiet on purpose: a bright plate took the first look from the place. Its own dark ground is seen on a light site alone.
    <div
      ref={ref}
      role="status"
      data-show-line
      className="absolute flex max-w-[calc(100vw-16px)] items-center gap-3 rounded-lg bg-zinc-950/70 px-3 py-1 text-[16px] whitespace-nowrap text-zinc-400 opacity-0"
      style={{ left: at?.left ?? 0, top: at?.top ?? 0 }}
    >
      <span className="min-w-0 truncate">
        {showLine(step, showing.name, showing.at, showing.of)}
        {showing.branchOnly && <span data-show-branch-only> · {SHOW_WORDS.branchOnly}</span>}
      </span>
      <button
        type="button"
        data-show-skip
        aria-keyshortcuts="Escape"
        className="pointer-events-auto flex cursor-pointer items-center gap-1.5 hover:text-zinc-100"
        onClick={() => actions.skipShow()}
      >
        {SHOW_WORDS.skip}
        <Kbd variant="quiet" aria-hidden className="text-[13px] text-zinc-400">
          Esc
        </Kbd>
      </button>
    </div>
  );
}

/** A change's steps are playing by themselves (`Opening` says so). */
export const opensNow = ({ scenarios, showing }: Pick<CompareState, "scenarios" | "showing">) =>
  scenarios.active &&
  !!scenarios.current?.show &&
  !!scenarios.current.steps.length &&
  scenarios.mode === "all" &&
  !showing;

/** The change opened by itself and its steps are playing: a line at the foot of the sites until it is there. */
export function Opening() {
  const { state } = useCompare();
  const size = useStageSize();
  const kept = useKeptPage();
  const { preparing, scenarios } = state;
  const back = !!preparing?.back;
  if (!back && !opensNow(state) && (!kept || kept.phase === "lift")) return null;
  return (
    <div
      role="status"
      data-show-opening
      // Over the strip of code, where that stands: at the foot of what is left of the sites.
      style={stripUp(state) ? { bottom: size.h - stripTop(size) + 12 } : undefined}
      className="pointer-events-none absolute bottom-15 left-1/2 z-20 -translate-x-1/2 rounded-[10px] border border-zinc-600 bg-zinc-800 px-3.5 py-1.5 text-[14px] font-semibold text-zinc-50 shadow-lift"
    >
      {back
        ? SHOW_WORDS.puttingBack(preparing.names.some((n) => !!scenarios.verdicts[n]))
        : SHOW_WORDS.opening}
    </div>
  );
}
