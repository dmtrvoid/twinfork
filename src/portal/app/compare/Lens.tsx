// The lens: both versions of a reworked element, live — their own iframes moved over the lens's
// slots by the stage (stage.tsx, lens-slots.ts) — and its changes inside as rows.
// - Wide window: a band right under the element (`LensBand`, drawn by the stage over the canvas), cut like the canvas
//   side by side — the base crop under the base half, the branch's under the branch half, in Overlay too; «Side by
//   side» stacked (split-axis.ts) — the base crop over the branch's, each across the canvas, the view then «Stacked»;
//   the page around dimmed; Side by side / Swipe, 100 / 130 / 160 %; the rows base | branch; the band ends at the
//   canvas's foot.
// - Narrow window: a bottom sheet (`Lens`), Stacked first (base over the branch), Side by side, Swipe; «was → now».
// The element is decided whole — Accept A, Comment C, Question under the rows
// (`ItemActions`); a row keeps «⋯» for its change alone and a quiet ✓ (`useRowReview`); the head says «N changes inside · K
// of N accepted»; the selected row's element is ringed in both crops (`ChildRing`, from the snapshot's rects).
// Which of the two, or none, is one answer (`useLensShape`, `lens-rows.ts` `lensShape`) the stage reads too: by the
// window's width (`useIsWide`), as before the package — the agent's window wider than 768 is an open question to
// the maintainer.
import { X } from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type WheelEvent,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SIDE_RING, VersionTag } from "@/components/work";
import { cn } from "@/lib/utils";
import { type ElementEntry, explainOf } from "../../../compare/list.js";
import { isGeometryKind } from "../../../compare/protocol.js";
import { explainDetail } from "../../../compare/rework-words.js";
import { isTypingTarget } from "../../../compare/typing.js";
import { describeSubject } from "../../../review/subject.js";
import { changesInside, LENS_WORDS } from "../../../text/lens-words.js";
import { LENS_MIN_BAND } from "../../../text/rules.js";
import { SIDES, type Side } from "../../../types.js";
import { BandHandle } from "./BandHandle";
import { cornerBadge, type DimPlan } from "./dimension-place";
import { drop, escTop, raise } from "./esc-order";
import { FramesView } from "./GroupFrames";
import { FramesBand, GroupHead, PatternRows } from "./GroupLens";
import { GroupStrip } from "./GroupStrip";
import {
  type Box,
  drawnRects,
  GAP,
  LENS_ZOOMS,
  type LensTarget,
  type LensZoom,
  lensAxis,
  lensBandTop,
  lensColumns,
  lensCropHeight,
  lensKidBox,
  lensPlace,
  lensRevealScroll,
  lensRoomTop,
  lensScrollMax,
  lensScrollMaxX,
  lensSpan,
  OVER_FRAMES,
  overBand,
  useStageSize,
} from "./geometry";
import { WasNow, wasNowText } from "./headline";
import { useIsWide } from "./hooks";
import { ItemTile } from "./ItemTile";
import { LensRowList, useRowReview } from "./LensRowList";
import { chosenWords, LensStates } from "./LensStates";
import { type LensDims, lensDims } from "./lens-dims";
import {
  absentWord,
  inlineRows,
  insideMember,
  type LensRow,
  type LensShape,
  lackWord,
  lensEntry,
  lensRows,
  lensShape,
  patternRowIds,
} from "./lens-rows";
import { screenBox, setLensTargets } from "./lens-slots";
import { lensView, moveCurtain, openLens, useLensView } from "./lens-view";
import { type CompareState, useCompare } from "./model";
import { PathStrip } from "./panel/DataItem";
import { Composer } from "./review/Composer";
import { ItemActions } from "./review/ItemActions";
import { partsIn, useReviewView } from "./review/state";
import { useSplitAxis } from "./split-axis";
import { useViewLayout } from "./view-zoom";

/** A crop with nothing to show yet, and the most of the band a crop may take. */
const EMPTY_CROP = 90;

/**
 * The span both crops take their fit from (`CropScale.span`): the wider of the two versions' elements in the lens, with the
 * holder's corner an item resized or shifted measures its place from.
 */
const spanOf = (state: Pick<CompareState, "lensRects" | "lensSelf">): number =>
  lensSpan(state.lensRects, state.lensSelf);
const CROP_SHARE = 0.5;
/** The same for each of two crops one over the other. */
const STACKED_CROP = 0.3;
/** A page drawn larger than this under the crops is no place to read the crop by: the room stays plain. */
const PAGE_NEAR = 1.1;

/** The lens's shape on screen now: the band (wide window), the sheet (narrow) or none — for the stage and the lens. */
export function useLensShape(): LensShape {
  const { state } = useCompare();
  return lensShape(state, useIsWide());
}

/**
 * The lens's entry, its rows, the rows its crops number,
 * and how to close it (inside a member of a group — back to the exemplar); none — no lens is open.
 */
function useLens() {
  const { state: raw, actions } = useCompare();
  // An element the page does not draw has no crop: its rect is none (`undrawn` says why the crop is empty).
  const { rects: lensRects, undrawn } = drawnRects(raw.lensRects);
  const state = lensRects === raw.lensRects ? raw : { ...raw, lensRects };
  const entry = lensEntry(state);
  const rows = entry ? lensRows(entry, state.entries) : [];
  const group = state.lensGroup;
  const inside = !!group && insideMember(group);
  const numbered = group && !inside ? patternRowIds(group) : rows.map((r) => r.id);
  const close = () =>
    inside && group?.exemplar ? actions.pickInGroupLens(group.exemplar) : openLens(actions, null);
  // The dimension lines — the line the crops keep for them, and where the branch crop draws them.
  const dims = lensDims(state, numbered, rows, group && !inside ? group : null);
  return {
    state,
    undrawn,
    actions,
    entry,
    rows,
    numbered,
    inside,
    close,
    dims,
    room: dims.room,
    sideRoom: dims.side,
  };
}

/**
 * While the lens is open: it is on top of what Esc closes (the comment box opened after it is above it), Esc closes it,
 * ← → move the swipe's curtain, and a new element starts with no row. (The frames resized — the stage has the agents
 * measure the element again.)
 */
function useLensKeys(open: boolean, swipe: boolean, close: () => void) {
  const { state } = useCompare();
  // Read when a key comes: a re-render must not raise the lens over a comment box opened after it.
  const now = useRef({ swipe, close });
  now.current = { swipe, close };
  useEffect(() => {
    if (!open) return;
    raise("lens");
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (escTop() !== "lens") return;
        if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
        e.preventDefault();
        now.current.close();
      } else if (now.current.swipe && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        if (isTypingTarget(e.composedPath(), { roles: true })) return;
        e.preventDefault();
        moveCurtain(e.key === "ArrowLeft" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      drop("lens");
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const uid = open ? state.lens : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new element in the lens — the row starts anew
  useEffect(() => lensView.set({ row: null }), [uid]);
}

/**
 * A simple item's own change for the line under the lens's head: «~~was~~ → now» of a text change,
 * as its card says it (`describeSubject`), else the item's detail («look changed (classes)»); nothing to say — null.
 */
function ownChange(entry: ElementEntry): { node: ReactNode; said: string } | null {
  const change = describeSubject(entry).change;
  if (change) return { node: <WasNow {...change} />, said: wasNowText(change) };
  const detail = entry.item.detail;
  return detail ? { node: detail, said: detail } : null;
}

function Head({
  entry,
  wide,
  close,
  children,
}: {
  entry: ElementEntry;
  wide: boolean;
  close(): void;
  children?: ReactNode;
}) {
  const item = entry.item;
  // N — the element's changes inside, K — those accepted (no review yet — no count).
  const parts = partsIn(useReviewView(), entry);
  const lines = explainOf(entry);
  // An item with no changes inside — a change of text or look, an added or
  // removed element — says its own «was → now» on the line under the head, where a reworked one lists its changes.
  const simple = !isGeometryKind(entry.kind) && !item.children?.length;
  const own = simple ? ownChange(entry) : null;
  const said = lines.length ? explainDetail(lines) : (own?.said ?? "");
  const tail = isGeometryKind(entry.kind)
    ? item.detail
    : simple
      ? null
      : changesInside(item.children?.length ?? 0, parts?.accepted);
  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-0.5">
      <div data-testid="lens-head" className="flex min-w-0 items-center gap-2">
        <ItemTile kind={entry.kind} />
        <span className="truncate text-title font-semibold">{item.label}</span>
        <span className="shrink-0 text-meta text-muted-foreground">
          {entry.kind}
          {/* An element that is itself resized or shifted has no changes inside: its own; a simple one
          says its change on the line under. */}
          {tail && ` · ${tail}`}
        </span>
        <span className="flex-1" />
        {children}
        <span className="flex shrink-0 items-center">
          <Button variant="ghost" size="icon-22" aria-label={LENS_WORDS.close} onClick={close}>
            <X />
          </Button>
          {wide && <Kbd variant="quiet">{LENS_WORDS.esc}</Kbd>}
        </span>
      </div>
      {/* The element's states, top left under the title, and the change in words beside it. */}
      <div className="flex min-w-0 items-center gap-2">
        <LensStates />
        {said && (
          <div
            data-testid="lens-explain"
            title={said}
            className="min-w-0 truncate text-meta text-muted-foreground"
          >
            {own?.node ?? said}
          </div>
        )}
      </div>
    </div>
  );
}

function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange(v: T): void;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="pill"
      size="20"
      aria-label={label}
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      className="shrink-0"
    >
      {options.map(([v, word]) => (
        <ToggleGroupItem key={v} value={v}>
          {word}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const zoomWord = (z: LensZoom) => (z === "fit" ? LENS_WORDS.fit : `${z}×`);
const ZOOMS = LENS_ZOOMS.map((z) => [String(z), zoomWord(z)] as const);

/** A version's crop: the slot the stage puts the iframe over; no rect — the words say the element is not there. */
function Crop({
  side,
  height,
  slot,
  absent,
  kids = [],
  holes = [],
  lack = null,
  rings = [],
  words = [],
  dims,
  scroll = 0,
  max = 0,
  onWheel,
  layered = false,
  stateTag = null,
}: {
  side: Side;
  height: number;
  slot(el: HTMLDivElement | null): void;
  /** No rect of the element: what the empty crop says (`absentWord`); null — the element is there. */
  absent: string | null;
  /** Every row's change inside, numbered as its row is, where the crop draws it (`litKids`); the selected one rings harder. */
  kids?: LitKid[];
  /**
   * The crop is about its element — what of the page round it shows in the crop is dimmed, the
   * element (each box here) is not. None — nothing dimmed.
   */
  holes?: Box[];
  /** The version does not have the element: the hole is the place it has in the other one, and this says so over it. */
  lack?: string | null;
  /** The members the selected row of a group's pattern says — ringed, no number. */
  rings?: Box[];
  /**
   * The changed words of a text item, ringed in the colour of «changed» with the
   * change's number; a box of width 0 — where words came or went in the other version, a dashed caret.
   */
  words?: Box[];
  /** The dimension lines of the changes of size and place, and where their numbers move. */
  dims?: DimPlan;
  /** How far the crop is scrolled and the most it can be (an element taller than the crop): the thumb says it. */
  scroll?: number;
  max?: number;
  /** The wheel over the crop. */
  onWheel?(e: WheelEvent<HTMLDivElement>): void;
  /**
   * The sheet is a layer of its own under the moved frames (z 50 < 60): its marks go to the page's top layer, fixed
   * over the crop where it is on the screen; the band has no layer of its own — the marks stay in the crop.
   */
  layered?: boolean;
  /** A state the crop shows its element in, in words: the crop says it in its corner. */
  stateTag?: string | null;
}) {
  const own = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState<Box | null>(null);
  const marked = kids.length > 0 || holes.length > 0 || words.length > 0 || max > 0 || !!stateTag;
  const picked = kids.some((k) => k.on);
  useLayoutEffect(() => {
    if (!layered || !marked) return;
    const b = own.current?.getBoundingClientRect();
    if (b && (b.left !== at?.x || b.top !== at?.y || b.width !== at?.w || b.height !== at?.h))
      setAt({ x: b.left, y: b.top, w: b.width, h: b.height });
  });
  // The marks live in a layer cut to the crop: a change scrolled out of it is not drawn over the band's other things.
  const lit = !absent && marked && (!layered || at) && (
    // Over the moved frame (z 60), as the curtain is: the changes inside the element, in this version.
    <div
      aria-hidden
      className={cn(
        "pointer-events-none overflow-hidden rounded-lg",
        layered ? "fixed" : "absolute inset-0",
      )}
      style={
        layered && at
          ? { left: at.x, top: at.y, width: at.w, height: at.h, zIndex: OVER_FRAMES }
          : { zIndex: OVER_FRAMES }
      }
    >
      {/* The other version's place is not the element: dimmed whole, its outline only says where. */}
      {(holes.length > 0 || lack !== null) && (
        <Dim side={side} height={height} holes={lack === null ? holes : []} />
      )}
      {lack !== null &&
        holes.map((box) => (
          <span
            key={`${box.x},${box.y}`}
            data-testid={`lens-place:${side}`}
            className="absolute rounded-sm border-2 border-dashed border-white outline-1 outline-black/60"
            style={boxStyle(box)}
          />
        ))}
      {stateTag && lack === null && (
        <span
          data-testid={`lens-state:${side}`}
          className="absolute top-1 left-1 rounded-md bg-foreground/85 px-1.5 py-0.5 text-meta font-medium text-background"
        >
          {LENS_WORDS.states.crop(side, stateTag)}
        </span>
      )}
      {lack !== null && (
        <span
          data-testid={`lens-lack:${side}`}
          className="absolute top-1.5 left-1.5 rounded-md bg-pane px-2 py-0.5 text-ui font-medium text-foreground shadow-lift"
        >
          {lack}
        </span>
      )}
      {rings.map((box) => (
        <span
          key={`${box.x},${box.y}`}
          data-testid={`lens-member:${side}`}
          className={cn("absolute rounded-sm", KID_RING[side])}
          style={boxStyle(box)}
        />
      ))}
      {dims && <DimLines side={side} plan={dims} />}
      {words.map((box, k) => (
        <span
          key={`${box.x},${box.y}`}
          data-testid={`lens-words:${side}`}
          className={cn(
            "absolute",
            box.w > 0
              ? "rounded-sm ring-2 ring-kind-changed"
              : "-translate-x-px border-l-2 border-dashed border-kind-changed",
          )}
          style={boxStyle(box)}
        >
          {k === 0 && (
            <span
              className="absolute grid place-items-center rounded-full bg-kind-changed text-caption text-white"
              style={boxStyle(wordBadge(box))}
            >
              1
            </span>
          )}
        </span>
      ))}
      {kids.map(({ n, box, on }) => {
        // The ring lies on the change's border — the dimension lines' extension lines go on from its
        // sides. A change drawn with dimension lines has its number in a circle off its first number,
        // a thin line to it (GOST 2.503, 5.11); else on its corner (`cornerBadge` — where the lines' planner keeps away from
        // it). Still in its ring (the ring steps back with it).
        const mark = dims?.marks.get(n);
        const at = mark?.box ?? cornerBadge(box);
        return (
          <span
            key={n}
            data-testid={on ? `lens-lit:${side}` : `lens-kid:${side}:${n}`}
            data-selected={on || undefined}
            className={cn(
              "absolute rounded-sm",
              on ? KID_RING[side] : KID_RING_QUIET[side],
              // A change picked — the other numbers step back, as the canvas's other items do.
              !on && picked && "opacity-40",
            )}
            style={boxStyle(box)}
          >
            <span
              data-testid={mark ? `dim-n:${side}:${n}` : undefined}
              className={cn(
                "absolute grid place-items-center rounded-full text-caption",
                mark ? "bg-pane ring-1" : "text-white",
                mark && !on && SIDE_MARK[side],
                on ? "bg-foreground text-background" : !mark && SIDE_FILL[side],
              )}
              style={boxStyle({ ...at, x: at.x - box.x, y: at.y - box.y })}
            >
              {n}
            </span>
          </span>
        );
      })}
      {dims && <DimWords side={side} plan={dims} />}
      {max > 0 && (
        <span
          data-testid={`lens-scroll:${side}`}
          data-scroll={scroll}
          title={LENS_WORDS.scrolled}
          className="absolute right-0.5 w-1 rounded-full bg-foreground/40"
          style={{
            height: (height * height) / (height + max),
            top: (scroll / max) * (height - (height * height) / (height + max)),
          }}
        />
      )}
    </div>
  );
  return (
    <div
      ref={(el) => {
        own.current = el;
        slot(el);
      }}
      data-testid={`lens-crop:${side}`}
      onWheel={onWheel}
      style={{ height }}
      className={cn(
        // The lens is a viewer — the pointer over the crop promises no click.
        "relative flex w-full min-w-0 cursor-default items-center justify-center rounded-lg bg-sunk text-ui text-muted-foreground",
        SIDE_RING[side],
      )}
    >
      {absent}
      {lit && (layered ? createPortal(lit, document.body) : lit)}
    </div>
  );
}

/** The page round the element in a crop, dimmed: the crop's whole box less each hole (an even-odd path). */
function Dim({ side, height, holes }: { side: Side; height: number; holes: Box[] }) {
  const box = (b: Box) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}z`;
  return (
    <svg
      data-testid={`lens-dim:${side}`}
      className="absolute inset-0 size-full"
      role="presentation"
      aria-hidden
    >
      <path
        fillRule="evenodd"
        className="fill-scrim"
        d={`${box({ x: -1, y: -1, w: 1e5, h: height + 2 })}${holes.map(box).join("")}`}
      />
    </svg>
  );
}

/**
 * The dimension lines of
 * a crop — extension lines from the edges, the line with its narrow arrows, the leader and shelf of a number that has no
 * room between the arrows, the thin line from a change's circle to its number. Each stroke has a halo of the pane's colour:
 * the site under it may be light or dark.
 */
function DimLines({ side, plan }: { side: Side; plan: DimPlan }) {
  // A drafting arrow at (x, y) pointing along (dx, dy): long and narrow.
  const head = (x: number, y: number, dx: number, dy: number) => {
    const [l, h] = [8, 2];
    return `${x},${y} ${x - dx * l - dy * h},${y - dy * l + dx * h} ${x - dx * l + dy * h},${y - dy * l - dx * h}`;
  };
  const seg = (e: { x1: number; y1: number; x2: number; y2: number }) => (
    <line key={`${e.x1},${e.y1},${e.x2},${e.y2}`} {...e} />
  );
  return (
    <svg
      aria-hidden
      data-testid={`dim-lines:${side}`}
      className="absolute inset-0 size-full overflow-visible"
    >
      {plan.dims.map((d) => {
        const strokes = (
          <>
            {d.ext.map(seg)}
            {seg(d.line)}
            {d.shelf.map(seg)}
          </>
        );
        return (
          <g key={`${d.n}:${d.of}`} data-dim={`${d.n}:${d.of}`}>
            <g className="stroke-pane" strokeWidth={2.2} strokeLinecap="round">
              {strokes}
            </g>
            <g className="stroke-kind-moved" strokeWidth={1}>
              {strokes}
            </g>
            <g className="fill-kind-moved">
              {d.arrows.map((a) => (
                <polygon key={`${a.x},${a.y}`} points={head(a.x, a.y, a.dx, a.dy)} />
              ))}
            </g>
          </g>
        );
      })}
      <g className="stroke-muted-foreground" strokeWidth={0.8}>
        {[...plan.marks.values()].map((m) => seg(m.leader))}
      </g>
    </svg>
  );
}

/**
 * The numbers of a crop's dimension lines (GOST 2.307, 5.24): over the line near its middle, never framed; a vertical one
 * turned to be read from below. Each crop writes its own version's number. A halo of the pane's colour
 * keeps them readable on any site.
 */
function DimWords({ side, plan }: { side: Side; plan: DimPlan }) {
  return (
    <>
      {plan.dims.map((d) => (
        <span
          key={`${d.n}:${d.of}`}
          data-testid={`dim-words:${side}:${d.n}:${d.of}`}
          data-was={d.was}
          data-now={d.now}
          data-value={d.value}
          className="absolute whitespace-nowrap font-medium text-[12px] text-foreground tabular-nums leading-[14px]"
          style={{
            left: d.label.x + d.label.w / 2,
            top: d.label.y + d.label.h / 2,
            transform: `translate(-50%, -50%)${d.turned ? " rotate(-90deg)" : ""}`,
            textShadow: "0 0 3px var(--pane), 0 0 3px var(--pane), 0 0 2px var(--pane)",
          }}
        >
          {d.value}
        </span>
      ))}
    </>
  );
}

/** A box as a style of an absolutely placed element. */
const boxStyle = (b: Box) => ({ left: b.x, top: b.y, width: b.w, height: b.h });
/** The number of the changed words: on the ring's top right corner, as a change inside has it (`cornerBadge`), from the ring's own corner. */
const wordBadge = (b: Box): Box => {
  const at = cornerBadge(b);
  return { ...at, x: at.x - b.x, y: at.y - b.y };
};

const KID_RING_QUIET: Record<Side, string> = {
  base: "ring-1 ring-side-base/70",
  branch: "ring-1 ring-side-branch/70",
};
const SIDE_FILL: Record<Side, string> = { base: "bg-side-base", branch: "bg-side-branch" };
/** A change's number in its circle (GOST 2.503, 5.11): drawn in its version's colour, not filled. */
const SIDE_MARK: Record<Side, string> = {
  base: "text-side-base ring-side-base",
  branch: "text-side-branch ring-side-branch",
};

const KID_RING: Record<Side, string> = {
  base: "ring-2 ring-side-base",
  branch: "ring-2 ring-side-branch",
};

/** A change inside the element as a crop draws it: its row's number, its box, whether its row is the selected one. */
interface LitKid {
  id: string;
  n: number;
  box: Box;
  on: boolean;
}

/**
 * Where the crop of `side` draws the changes inside the element — each row's rect in the snapshot, less the element's
 * (`lensKids`), placed as the stage places the iframe (`lensKidBox`), numbered as its row is (the lens
 * shows every change by its own number, as the canvas does, not only the selected one). A row with no rect in this version
 * (an added one in base, the API row) is left out.
 */
function litKids(
  state: Pick<CompareState, "lensKids">,
  side: Side,
  ids: readonly string[],
  selected: string | null,
  t: Pick<LensTarget, "slot" | "zoom" | "scroll" | "scrollX" | "room" | "span" | "side">,
  r: Box,
): LitKid[] {
  return ids.flatMap((id, i) => {
    const kid = state.lensKids[side][id];
    return kid ? [{ id, n: i + 1, on: id === selected, box: lensKidBox(t, r, kid) }] : [];
  });
}

/**
 * What a crop draws over its version, in the slot `slot`: the changes inside numbered (`litKids`) and
 * the element's whole box, placed the same way — the crop dims what is round it. No rect yet — nothing. The highlight off:
 * no number, ring or dimension line over the site — only the dimming round the element,
 * the lens's own frame.
 */
function cropMarks(
  state: Pick<CompareState, "lensRects" | "lensKids" | "lensWords" | "lensSelf" | "highlight">,
  side: Side,
  ids: readonly string[],
  selected: string | null,
  slot: {
    w: number;
    h: number;
    zoom: LensZoom;
    scroll: number;
    scrollX: number;
    room: number;
    side: number;
    page?: { w: number; h: number };
  },
  dims?: LensDims,
): { kids: LitKid[]; holes: Box[]; words: Box[]; dims?: DimPlan } {
  const r = state.lensRects[side];
  if (!r) return { kids: [], holes: [], words: [] };
  const t = {
    slot: { x: 0, y: 0, w: slot.w, h: slot.h },
    zoom: slot.zoom,
    scroll: slot.scroll,
    scrollX: slot.scrollX,
    room: slot.room,
    span: spanOf(state),
    side: slot.side,
    page: slot.page,
  };
  const el = lensKidBox(t, r, { x: 0, y: 0, w: r.w, h: r.h });
  if (!state.highlight) return { kids: [], holes: [el], words: [] };
  // The changed words, placed as the changes inside are.
  const words = state.lensWords[side].map((w) => lensKidBox(t, r, w));
  const kids = litKids(state, side, ids, selected, t, r);
  // «the change picked in the lens lit as the item picked on the page»: a row picked — only its change is not dimmed,
  // as the canvas spotlights the selected element; a version
  // without that change keeps its element lit.
  const lit = kids.find((k) => k.on);
  const pad = (b: Box): Box => ({
    x: b.x - SPOT_PAD,
    y: b.y - SPOT_PAD,
    w: b.w + 2 * SPOT_PAD,
    h: b.h + 2 * SPOT_PAD,
  });
  return {
    kids,
    holes: [lit ? pad(lit.box) : el],
    words,
    dims: dims?.plan(side, kids, t, r, selected),
  };
}

/** How far the light round a picked change reaches past it, screen px — its ring and a little air. */
const SPOT_PAD = 4;

/** The swipe: both versions in one frame, the branch to the right of the curtain; ← → or a drag move it. */
function Swipe({
  height,
  frame,
  at,
  over,
  onWheel,
}: {
  height: number;
  frame(el: HTMLDivElement | null): void;
  onWheel?(e: WheelEvent<HTMLDivElement>): void;
  at: number;
  /** The words and the handle over the frame (the band); false — around it (the sheet). */
  over: boolean;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.buttons !== 1 || !box.current) return;
    const r = box.current.getBoundingClientRect();
    lensView.set({ at: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) });
  };
  const handle = (
    <button
      type="button"
      aria-label={LENS_WORDS.curtain}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={drag}
      className="absolute top-1/2 grid size-5.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-pane text-caption shadow-lift"
      style={{ left: `${at * 100}%`, zIndex: OVER_FRAMES }}
    >
      ⇄
    </button>
  );
  const tags = (
    <>
      <VersionTag side="base" className="text-meta text-muted-foreground" />
      <VersionTag side="branch" className="text-meta text-muted-foreground" />
    </>
  );
  return (
    <div className="flex w-full flex-col gap-1">
      {/* The sheet is a layer of its own under the moved frames: its words and handle stay off the frame. */}
      {!over && <div className="flex justify-between">{tags}</div>}
      <div
        ref={(el) => {
          box.current = el;
          frame(el);
        }}
        data-testid="lens-swipe"
        onWheel={onWheel}
        data-at={at}
        style={{ height }}
        className="relative w-full rounded-lg bg-sunk ring-1 ring-border"
      >
        {over && (
          <>
            <span
              className="absolute inset-x-2 top-1 flex justify-between"
              style={{ zIndex: OVER_FRAMES }}
            >
              {tags}
            </span>
            <span
              aria-hidden
              className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
              style={{ left: `${at * 100}%`, zIndex: OVER_FRAMES }}
            />
            {handle}
          </>
        )}
      </div>
      {!over && <div className="relative h-5.5 rounded-full bg-sunk">{handle}</div>}
    </div>
  );
}

/**
 * What the selected row opens under itself: the API row — the data item's way (Request · Server response · Screen);
 * then a refusal said at that row.
 */
function useRowDetail(entry: ElementEntry | undefined, rows: readonly LensRow[]) {
  const { mark, refusal } = useRowReview(entry, rows);
  const detail = (r: LensRow) => (
    <>
      {r.data && (
        <div className="px-2 pb-2 pl-12">
          <PathStrip root={r.data.root} />
        </div>
      )}
      {refusal?.(r)}
    </>
  );
  return { mark, detail };
}

/** The slots' DOM, by name: the stage asks where each version goes. */
function useSlots() {
  const slots = useRef<Partial<Record<Side | "swipe", HTMLDivElement | null>>>({});
  const at = (name: Side | "swipe") => (el: HTMLDivElement | null) => {
    slots.current[name] = el;
  };
  return { slots, at };
}

/** The share of the swipe's frame a version shows: base to the left of the curtain, the branch to its right. */
const curtainShare = (frame: LensTarget["slot"], side: Side, at: number) => {
  const x = frame.x + frame.w * at;
  return side === "base" ? { from: frame.x, to: x } : { from: x, to: frame.x + frame.w };
};

/**
 * The crops' scroll: the most
 * it can be scrolled (the taller version's overflow), the wheel over a crop, and the selected row's change brought into
 * view when the row changes.
 */
function useLensScroll(
  state: Pick<CompareState, "lensRects" | "lensKids" | "lensSelf">,
  view: Pick<ReturnType<typeof useLensView>, "zoom" | "row" | "scroll">,
  width: number,
  heightOf: (side: Side) => number,
  room: number,
  sideRoom: number,
) {
  const span = spanOf(state);
  const slotOf = (side: Side) => ({
    zoom: view.zoom,
    slot: { x: 0, y: 0, w: width, h: heightOf(side) },
    room,
    span,
    side: sideRoom,
  });
  const max = Math.max(
    0,
    ...SIDES.map((side) => {
      const r = state.lensRects[side];
      return r ? lensScrollMax(r, slotOf(side)) : 0;
    }),
  );
  // Across: an element wider than its crop when zoomed in — its right part is reached this way.
  const maxX = Math.max(
    0,
    ...SIDES.map((side) => {
      const r = state.lensRects[side];
      return r ? lensScrollMaxX(r, slotOf(side)) : 0;
    }),
  );
  // Not before the slots are measured: a crop with no width yet has no scroll to speak of, and must not undo the person's.
  const ready = width > 0 && SIDES.some((side) => state.lensRects[side]);
  useEffect(() => {
    if (ready && lensView.get().scroll > max) lensView.set({ scroll: max });
  }, [ready, max]);
  useEffect(() => {
    if (ready && lensView.get().scrollX > maxX) lensView.set({ scrollX: maxX });
  }, [ready, maxX]);
  const kidAt = SIDES.some((side) => view.row && state.lensKids[side][view.row]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new row, or its change's rect arriving, brings it into view — a person's own scroll is not undone by the rest
  useEffect(() => {
    if (!view.row || !ready) return;
    for (const side of SIDES) {
      const r = state.lensRects[side];
      const kid = state.lensKids[side][view.row];
      if (!r || !kid) continue;
      const next = lensRevealScroll(slotOf(side), r, kid, lensView.get().scroll);
      if (next !== lensView.get().scroll) lensView.set({ scroll: next });
      return;
    }
  }, [view.row, kidAt, ready]);
  // The wheel down scrolls down, across (a trackpad, or Shift + the wheel) — across.
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
    const v = lensView.get();
    const clamp = (n: number, top: number) => Math.min(top, Math.max(0, n));
    const next = { scroll: clamp(v.scroll + dy, max), scrollX: clamp(v.scrollX + dx, maxX) };
    if (next.scroll !== v.scroll || next.scrollX !== v.scrollX) lensView.set(next);
  };
  return { max, maxX, onWheel };
}

/** The band over the element's place on the canvas: the stage draws it while the lens's shape is the band. */
export function LensBand() {
  const { state, undrawn, actions, entry, rows, numbered, inside, close, dims, room, sideRoom } =
    useLens();
  const stateTag = chosenWords(state.lensStates, state.lensState);
  // A group's lens — its exemplar large with the strip of all members, or a member the person went into.
  const group = state.lensGroup;
  const view = useLensView();
  const size = useStageSize();
  const band = useRef<HTMLElement>(null);
  const { slots, at } = useSlots();
  const swipe = view.wide === "swipe";
  useLensKeys(!!entry, swipe, close);
  const { mark, detail } = useRowDetail(entry, rows);

  // Cut like the canvas: side by side, or stacked — then each crop across the canvas, as tall as its own element.
  // A lone element too wide for its half — one version over the other (`lensAxis`); a group's lens keeps the canvas's cut.
  const span = spanOf(state);
  const split = useSplitAxis();
  const axis = group
    ? split
    : lensAxis(size, split, state.lensRects, { room, span, side: sideRoom });
  // Where the versions are drawn on the canvas (the view's zoom, a device): the band stands under the element there.
  const layout = useViewLayout();
  const stacked = axis === "stacked";
  // The versions whose page shows over the band, under the dim (`overBand`): side by side both, stacked only the upper
  // crop's (`stackedLead`) — the other's would draw over it.
  const [over, alsoOver] = overBand(state.lensRects, axis);
  // The band's head (its top to the slot of the version over it — with base absent stacked, the branch's crop is the
  // lower one), the slots' width and the band's own height, measured on screen: they say where the band stands.
  const [measure, setMeasure] = useState<{
    head: number;
    width: number;
    high: number;
    crop: number;
  } | null>(null);
  useLayoutEffect(() => {
    const b = band.current?.getBoundingClientRect();
    const s = screenBox(slots.current[swipe ? "swipe" : (over ?? "base")]);
    if (!b || !s) return;
    const next = { head: s.y - b.top, width: s.w, high: b.height, crop: s.h };
    const same = (x: typeof next) =>
      (["head", "width", "high", "crop"] as const).every((k) => Math.abs(x[k] - next[k]) < 0.5);
    setMeasure((m) => (m && same(m) ? m : next));
  });
  const roomTop = lensRoomTop(state);
  // The person's own height (the handle on the band's top edge): the band stands at the canvas's foot then, between the
  // room's top and the least band. Else it is as tall as what it holds.
  const hand =
    view.band === null
      ? null
      : Math.min(size.h - Math.min(size.h, LENS_MIN_BAND), Math.max(roomTop, size.h - view.band));
  const [column] = lensColumns(size, axis);
  const width = column?.width ?? 0;
  const crops = { zoom: view.zoom, width, room, span, side: sideRoom };
  const cropRoom =
    hand === null
      ? size.h * (stacked ? STACKED_CROP : CROP_SHARE)
      : ((size.h - hand) * CROP_SHARE) / (stacked ? 2 : 1);
  const crop = (rects: (typeof state.lensRects)[Side][]) =>
    lensCropHeight(rects, crops, cropRoom, EMPTY_CROP);
  const fit = crop([state.lensRects.base, state.lensRects.branch]);
  const page = { w: layout.width, h: layout.height };
  // The crops fit the element, whatever its size: the band stands at the element's place, the page
  // round it shows on the canvas — a small one's crop no longer takes the rest of the canvas.
  const both = fit;
  const cropOf = (side: Side) => (stacked ? crop([state.lensRects[side]]) : both);
  const cut = { mode: state.mode, top: state.top, axis: split, layout };
  const pageOf = useMemo(() => ({ w: page.w, h: page.h }), [page.w, page.h]);
  const top =
    hand ??
    lensBandTop(
      size,
      cut,
      state.lensRects,
      measure ? { ...crops, ...measure, crop: swipe ? both : cropOf(over ?? "base") } : undefined,
    );
  const slotWidth = measure?.width ?? width;
  const scrolling = useLensScroll(state, view, slotWidth, cropOf, room, sideRoom);
  // Where each version goes: its slot (the swipe — its share of the one frame); the page above the element too, for
  // the versions over the band — from the room's top (in split view, under the labels).
  const frameH = page.h;
  const { lensRects } = state;
  useEffect(() => {
    setLensTargets((side) => {
      const v = lensView.get();
      const stage = screenBox(band.current?.parentElement);
      const own = band.current?.getBoundingClientRect();
      if (v.wide === "swipe") {
        const frame = screenBox(slots.current.swipe);
        return frame
          ? {
              slot: frame,
              zoom: v.zoom,
              scroll: v.scroll,
              scrollX: v.scrollX,
              clipX: curtainShare(frame, side, v.at),
              room,
              span,
              side: sideRoom,
              page: pageOf,
            }
          : null;
      }
      const slot = screenBox(slots.current[side]);
      if (!slot) return null;
      const target = {
        slot,
        zoom: v.zoom,
        scroll: v.scroll,
        scrollX: v.scrollX,
        room,
        span,
        side: sideRoom,
        page: pageOf,
      };
      const r = lensRects[side];
      if (!stage || !own || !r) return target;
      // The page goes on over the band and under it only where it fills that room: an iframe shows its window alone, and
      // a piece of a page hanging in the empty canvas reads as a breakage.
      const p = lensPlace(target, r);
      const foot = stage.y + stage.h;
      const from = stage.y + roomTop;
      const up = (side === over || side === alsoOver) && p.top <= from + 0.5;
      const down =
        stacked && side !== over && p.k <= PAGE_NEAR && p.top + frameH * p.k >= foot - 0.5;
      return {
        ...target,
        ...(up ? { above: { from, to: own.top } } : {}),
        ...(down ? { below: { from: own.bottom, to: foot } } : {}),
      };
    });
    return () => setLensTargets(null);
  }, [pageOf, roomTop, over, alsoOver, stacked, frameH, lensRects, slots, room, span, sideRoom]);

  if (!entry) return null;
  const segments = (
    <>
      <Segments
        label={LENS_WORDS.views}
        value={view.wide}
        // «side» is the canvas's own cut: stacked when Side by side is.
        options={[
          ["side", stacked ? LENS_WORDS.stacked : LENS_WORDS.side],
          ["swipe", LENS_WORDS.swipe],
        ]}
        onChange={(wide) => lensView.set({ wide })}
      />
      <Segments
        label={LENS_WORDS.zoom}
        value={String(view.zoom)}
        options={ZOOMS}
        onChange={(z) =>
          lensView.set({ zoom: z === "fit" ? "fit" : Number(z), scroll: 0, scrollX: 0 })
        }
      />
    </>
  );
  const slotOf = (side: Side) => ({
    w: slotWidth,
    h: cropOf(side),
    zoom: view.zoom,
    scroll: view.scroll,
    scrollX: view.scrollX,
    room,
    side: sideRoom,
    page: pageOf,
  });
  const marksOf = (side: Side) => cropMarks(state, side, numbered, view.row, slotOf(side), dims);
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 bg-scrim"
        style={{ height: top, zIndex: OVER_FRAMES }}
      />
      {hand === null && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 bg-scrim"
          style={{ top: top + (measure?.high ?? 0), zIndex: OVER_FRAMES }}
        />
      )}
      <section
        ref={band}
        data-testid="lens:band"
        aria-label={group?.title ?? entry?.item.label}
        data-group-shape={group?.shape}
        // No z-index of its own: under the moved frames (z 60), and its curtain over them (OVER_FRAMES).
        className="absolute flex flex-col gap-2 rounded-dialog bg-pane shadow-lift"
        style={{
          top,
          left: GAP / 2,
          right: GAP / 2,
          ...(hand === null ? { maxHeight: size.h - roomTop - GAP / 2 } : { bottom: GAP / 2 }),
          padding: `${GAP + 2}px ${GAP / 2}px ${hand === null ? GAP + 2 : GAP / 2}px`,
        }}
      >
        <BandHandle
          stage={band.current?.parentElement}
          height={hand === null ? (measure?.high ?? 0) : size.h - hand}
          onSet={(band) => lensView.set({ band })}
        />
        <div className="px-1">
          {group ? (
            <GroupHead view={group} wide>
              {segments}
            </GroupHead>
          ) : (
            entry && (
              <Head entry={entry} wide close={close}>
                {segments}
              </Head>
            )
          )}
        </div>
        {swipe ? (
          <div className="mx-auto shrink-0" style={{ width }}>
            <Swipe
              height={both}
              frame={at("swipe")}
              at={view.at}
              over
              onWheel={scrolling.onWheel}
            />
          </div>
        ) : (
          <div className={cn("flex shrink-0", stacked && "flex-col")} style={{ gap: GAP }}>
            {SIDES.map((side) => (
              <Crop
                key={side}
                side={side}
                height={cropOf(side)}
                slot={at(side)}
                absent={absentWord(entry, side, state.lensRects[side], undrawn[side])}
                lack={state.lensPlace[side] ? lackWord(entry, side, false, true) : null}
                stateTag={stateTag}
                {...marksOf(side)}
                scroll={view.scroll}
                max={scrolling.max}
                onWheel={scrolling.onWheel}
              />
            ))}
          </div>
        )}
        {group?.shape === "exemplar" && (
          <GroupStrip
            view={group}
            width={size.w - GAP * 2}
            onPick={(uid) => actions.pickInGroupLens(uid)}
          />
        )}
        {group && !inside ? (
          <PatternRows view={group} className="min-h-0 flex-1" />
        ) : (
          <>
            <LensRowList
              className="min-h-0 flex-1"
              rows={rows}
              layout="columns"
              selected={view.row}
              onSelect={(row) => lensView.set({ row })}
              mark={mark}
              detail={detail}
            />
            {entry && <ItemActions id={entry.uid} className="shrink-0 px-2" />}
          </>
        )}
        <Composer inLens />
      </section>
    </>
  );
}

/** A group's frames on a wide window — Esc closes it as it does the lens (no live version in it). */
export function LensFramesBand() {
  const { state, close } = useLens();
  const group = state.lensGroup?.shape === "frames" ? state.lensGroup : null;
  useLensKeys(!!group, false, close);
  return group && <FramesBand view={group} />;
}

/** The width of an element, as it changes. */
function useWidth(el: HTMLElement | null): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [el]);
  return w;
}

/** The narrow window's lens: a bottom sheet over the dimmed page. */
export function Lens() {
  const { state, undrawn, actions, entry, rows, numbered, inside, close, dims, room, sideRoom } =
    useLens();
  const stateTag = chosenWords(state.lensStates, state.lensState);
  const view = useLensView();
  // A group's lens as a sheet — its exemplar (or the member gone into) large and the strip, its frames (C).
  const group = state.lensGroup;
  const frames = !useIsWide() && group?.shape === "frames";
  const live = useLensShape() === "sheet";
  const open = live || frames;
  const { slots, at } = useSlots();
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const width = useWidth(body);
  useLensKeys(open, view.narrow === "swipe", close);
  const span = spanOf(state);
  const { mark, detail } = useRowDetail(entry, rows);

  useEffect(() => {
    if (!live) return;
    setLensTargets((side) => {
      const v = lensView.get();
      if (v.narrow === "swipe") {
        const frame = screenBox(slots.current.swipe);
        return frame
          ? {
              slot: frame,
              zoom: "fit",
              scroll: v.scroll,
              scrollX: v.scrollX,
              clipX: curtainShare(frame, side, v.at),
              room,
              span,
              side: sideRoom,
            }
          : null;
      }
      const slot = screenBox(slots.current[side]);
      return slot
        ? { slot, zoom: "fit", scroll: v.scroll, scrollX: v.scrollX, room, span, side: sideRoom }
        : null;
    });
    return () => setLensTargets(null);
  }, [live, slots, room, span, sideRoom]);

  const { narrow } = view;
  const cropWidth = narrow === "side" ? (width - GAP) / 2 : width;
  const crop = (rects: (typeof state.lensRects)[Side][]) =>
    lensCropHeight(
      rects,
      { zoom: "fit", width: cropWidth, room, span, side: sideRoom },
      220,
      EMPTY_CROP,
    );
  const cropOf = (side: Side) =>
    narrow === "stacked"
      ? crop([state.lensRects[side]])
      : crop([state.lensRects.base, state.lensRects.branch]);
  const scrolling = useLensScroll(
    state,
    { ...view, zoom: "fit" as const },
    cropWidth,
    cropOf,
    room,
    sideRoom,
  );
  if (!open || !(entry || frames)) return null;
  // The marks of a crop: the changes numbered — the element's, or the pattern's lines on a group's exemplar.
  const marksOf = (side: Side, h: number) =>
    cropMarks(
      state,
      side,
      numbered,
      view.row,
      {
        w: cropWidth,
        h,
        zoom: "fit",
        scroll: view.scroll,
        scrollX: view.scrollX,
        room,
        side: sideRoom,
      },
      dims,
    );
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-40 bg-scrim" />
      <section
        data-testid="lens:sheet"
        aria-label={group?.title ?? entry?.item.label}
        data-group-shape={group?.shape}
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] flex-col gap-2 rounded-t-dialog bg-pane p-3 pb-3.5 shadow-lift"
      >
        <div aria-hidden className="mx-auto -mt-1 h-1 w-8 shrink-0 rounded-full bg-border" />
        {group ? (
          <GroupHead view={group} wide={false} />
        ) : (
          entry && <Head entry={entry} wide={false} close={close} />
        )}
        {frames && group ? (
          <div ref={setBody} className="min-h-0 flex-1 overflow-y-auto">
            <FramesView view={group} width={Math.max(200, width)} />
          </div>
        ) : null}
        {!frames && (
          <div className="shrink-0">
            <Segments
              label={LENS_WORDS.views}
              value={narrow}
              options={[
                ["stacked", LENS_WORDS.stacked],
                ["side", LENS_WORDS.side],
                ["swipe", LENS_WORDS.swipe],
              ]}
              onChange={(n) => lensView.set({ narrow: n })}
            />
          </div>
        )}
        {!frames && (
          <div ref={setBody} className="shrink-0">
            {narrow === "swipe" ? (
              <Swipe
                height={crop([state.lensRects.base, state.lensRects.branch])}
                frame={at("swipe")}
                at={view.at}
                over={false}
                onWheel={scrolling.onWheel}
              />
            ) : narrow === "side" ? (
              <div className="flex" style={{ gap: GAP }}>
                {SIDES.map((side) => (
                  <div key={side} className="flex min-w-0 flex-1 flex-col gap-1">
                    <VersionTag side={side} className="text-meta text-muted-foreground" />
                    <Crop
                      side={side}
                      height={crop([state.lensRects.base, state.lensRects.branch])}
                      slot={at(side)}
                      absent={absentWord(entry, side, state.lensRects[side], undrawn[side])}
                      lack={state.lensPlace[side] ? lackWord(entry, side, false, true) : null}
                      stateTag={stateTag}
                      {...marksOf(side, crop([state.lensRects.base, state.lensRects.branch]))}
                      scroll={view.scroll}
                      max={scrolling.max}
                      onWheel={scrolling.onWheel}
                      layered
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {SIDES.map((side) => (
                  <div key={side} className="flex flex-col gap-1">
                    <VersionTag side={side} className="text-meta text-muted-foreground" />
                    <Crop
                      side={side}
                      height={crop([state.lensRects[side]])}
                      slot={at(side)}
                      absent={absentWord(entry, side, state.lensRects[side], undrawn[side])}
                      lack={state.lensPlace[side] ? lackWord(entry, side, false, true) : null}
                      stateTag={stateTag}
                      {...marksOf(side, crop([state.lensRects[side]]))}
                      scroll={view.scroll}
                      max={scrolling.max}
                      onWheel={scrolling.onWheel}
                      layered
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {group?.shape === "exemplar" && (
          <GroupStrip view={group} width={width} onPick={(uid) => actions.pickInGroupLens(uid)} />
        )}
        {group && !inside ? (
          <PatternRows view={group} className={cn("min-h-0 border-t pt-1", !frames && "flex-1")} />
        ) : (
          <>
            <LensRowList
              className="min-h-0 flex-1 border-t pt-1"
              rows={inlineRows(rows)}
              layout="inline"
              selected={view.row}
              onSelect={(row) => lensView.set({ row })}
              mark={mark}
              detail={detail}
            />
            {entry && <ItemActions id={entry.uid} className="shrink-0" />}
          </>
        )}
        <Composer inLens />
      </section>
    </>
  );
}
