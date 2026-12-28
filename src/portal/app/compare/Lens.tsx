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
  Fragment,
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
import { partOf, WHOLE } from "../../../compare/parts-here.js";
import { isGeometryKind, type Rect } from "../../../compare/protocol.js";
import { explainDetail } from "../../../compare/rework-words.js";
import { isTypingTarget } from "../../../compare/typing.js";
import { describeSubject } from "../../../review/subject.js";
import { CHANGE_WORDS } from "../../../text/change-words.js";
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
  lensBandMost,
  lensColumns,
  lensCropHeight,
  lensKidBox,
  lensLayout,
  lensPlace,
  lensRevealScroll,
  lensRoomAbove,
  lensRoomTop,
  lensScrollMax,
  lensScrollMaxX,
  lensSpan,
  lensUnderTop,
  OVER_FRAMES,
  stackedLead,
  useStageSize,
} from "./geometry";
import { WasNow, wasNowText } from "./headline";
import { useIsWide } from "./hooks";
import { ItemTile } from "./ItemTile";
import { LensRowList, useRowReview } from "./LensRowList";
import { chosenWords, LensStates } from "./LensStates";
import { type LensDims, lensDims } from "./lens-dims";
import { CROP_SHARE, LEAST_CROP, LENS_HEAD, LENS_TAIL, STACKED_CROP } from "./lens-gain";
import {
  absentWord,
  inlineRows,
  insideMember,
  type LensRow,
  type LensShape,
  lensEntry,
  lensRows,
  lensShape,
  patternRowIds,
  placeWord,
  shiftLine,
} from "./lens-rows";
import { ownIn, pictureLifts, pictureSigns, type Sign, shiftSigns, signTags } from "./lens-signs";
import { lensTarget, screenBox, setLensTargets } from "./lens-slots";
import {
  askSnaps,
  dropSnaps,
  lateSnaps,
  pictureOf,
  SNAP_HOLD_MS,
  scrollSnaps,
  useSnapHold,
  useSnaps,
} from "./lens-snap";
import { lensView, moveCurtain, openLens, useLensView } from "./lens-view";
import { type CompareState, useCompare } from "./model";
import { PathStrip } from "./panel/DataItem";
import { LensDecide } from "./panel/LensDecide";
import { useSiteDecision } from "./panel/reason-mode";
import { Composer } from "./review/Composer";
import { partsIn, useReviewView } from "./review/state";
import { useSplitAxis } from "./split-axis";
import { useViewLayout } from "./view-zoom";

/** The least the band's list keeps: three rows. */
const LENS_ROWS = 96;

/** A crop with nothing to show yet. */
const EMPTY_CROP = 90;
/** The least height of a crop of an element's part: the part, its label and the neighbours it stands among. */
const PART_CROP = 132;

/**
 * The span both crops take their fit from (`CropScale.span`): the wider of the two versions' elements in the lens, with the
 * holder's corner an item resized or shifted measures its place from.
 */
const spanOf = (state: Pick<CompareState, "lensRects" | "lensSelf">): number =>
  lensSpan(state.lensRects, state.lensSelf);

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
  // The lens on the chosen edit's part: of the changes inside only its own; one alone is said by the head.
  const part = state.lensPart && !state.lensGroup ? state.part : null;
  const all = entry ? lensRows(entry, state.entries) : [];
  const its = part && all.filter((r) => part.changes.includes(r.id));
  const rows = its ? (its.length > 1 ? its : []) : all;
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
    /** What the crops show, by kind: the element, or the part of it. */
    subject: part && entry ? { ...entry, kind: part.kind } : entry,
    /** Over the place the crop's element has in the other version; null — it is here. */
    lackIn: (side: Side) =>
      !state.lensPlace[side]
        ? null
        : part
          ? LENS_WORDS.part.lacks[side]
          : placeWord(entry, side, state.lensShift),
    /** The least a crop is high: a part of an element is seen with what stands round it. */
    least: part ? PART_CROP : 0,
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
  // A part of the open change says whose it is; the change's own place has its name already.
  const decision = useSiteDecision();
  const inChange = [null, WHOLE].includes(partOf(entry.uid)) ? null : decision?.name;
  // With the panel folded nothing else names the change that is decided here: the head is of it, not of the element.
  const { state } = useCompare();
  const change = !state.panelOpen && decision?.atPlace ? decision : null;
  // N — the element's changes inside, K — those accepted (no review yet — no count).
  const parts = partsIn(useReviewView(), entry);
  const lines = explainOf(entry);
  // An item with no changes inside — a change of text or look, an added or
  // removed element — says its own «was → now» on the line under the head, where a reworked one lists its changes.
  const simple = !isGeometryKind(entry.kind) && !item.children?.length;
  const own = simple ? ownChange(entry) : null;
  // An added or removed element that moved its neighbours says so after its own words.
  const { whole } = useLensView();
  const part = state.part?.uid === entry.uid ? state.part : null;
  const onPart = part !== null && state.lensPart;
  const moved = shiftLine(entry, state.lensShift);
  const said = onPart
    ? part.said
    : [lines.length ? explainDetail(lines) : (own?.said ?? ""), moved].filter(Boolean).join(" · ");
  const tail = isGeometryKind(entry.kind)
    ? item.detail
    : simple
      ? null
      : changesInside(item.children?.length ?? 0, parts?.accepted);
  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-0.5">
      <div data-testid="lens-head" className="flex min-w-0 items-center gap-2">
        {!change && <ItemTile kind={onPart ? part.tile : entry.kind} />}
        {inChange && !change && (
          <>
            <button
              type="button"
              data-lens-up
              onClick={close}
              className="min-w-0 truncate text-title text-violet-300 hover:text-violet-200"
            >
              {inChange}
            </button>
            <span aria-hidden className="text-muted-foreground">
              ›
            </span>
          </>
        )}
        <span className="truncate text-title font-semibold">
          {change
            ? CHANGE_WORDS.head(change.n, change.part?.name ?? change.name)
            : onPart
              ? part.label
              : item.label}
        </span>
        {!change && (
          <span className="shrink-0 text-meta text-muted-foreground">
            {onPart ? LENS_WORDS.part.of(part.kind, item.label) : entry.kind}
            {/* An element that is itself resized or shifted has no changes inside: its own; a simple one
            says its change on the line under. */}
            {!onPart && tail && ` · ${tail}`}
          </span>
        )}
        <span className="flex-1" />
        {part && (onPart || whole) && (
          <Segments
            label={LENS_WORDS.part.label}
            value={onPart ? "part" : "whole"}
            options={[
              ["part", LENS_WORDS.part.change],
              ["whole", LENS_WORDS.part.whole(item.children?.length ?? 0)],
            ]}
            onChange={(v) =>
              lensView.set({ whole: v === "whole", zoom: "fit", scroll: 0, scrollX: 0, row: null })
            }
          />
        )}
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
            {own ? (
              <>
                {own.node}
                {moved && ` · ${moved}`}
              </>
            ) : (
              said
            )}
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
  signs = [],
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
  /** The added or removed element and the neighbour it moved (`shiftSigns`). */
  signs?: Sign[];
}) {
  const own = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState<Box | null>(null);
  const marked =
    kids.length > 0 ||
    holes.length > 0 ||
    words.length > 0 ||
    signs.length > 0 ||
    max > 0 ||
    !!stateTag;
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
      {lack !== null && <Dim side={side} height={height} holes={[]} />}
      {/* The element (or the change picked in its rows) is not dimmed round: its place
          is only marked out, unseen, for what measures the crop. */}
      {lack === null &&
        holes.map((b) => (
          <span
            key={`${b.x},${b.y},${b.w},${b.h}`}
            aria-hidden
            data-testid={`lens-hole:${side}`}
            className="pointer-events-none absolute"
            style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
          />
        ))}
      {lack !== null &&
        holes.map((box) => (
          <span
            key={`${box.x},${box.y}`}
            data-testid={`lens-place:${side}`}
            className={PLACE_OUTLINE}
            style={boxStyle(box)}
          />
        ))}
      <Signs side={side} signs={signs} area={{ w: own.current?.clientWidth ?? 0, h: height }} />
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
  state: Pick<
    CompareState,
    | "lensRects"
    | "lensKids"
    | "lensWords"
    | "lensSelf"
    | "lensShift"
    | "lensOwn"
    | "lensPlace"
    | "highlight"
  >,
  kind: ElementEntry["kind"] | undefined,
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
): { kids: LitKid[]; holes: Box[]; words: Box[]; dims?: DimPlan; signs?: Sign[] } {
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
  const el = lensKidBox(t, r, ownIn(state, side, r));
  if (!state.highlight) return { kids: [], holes: [el], words: [] };
  const signs = shiftSigns(state, side, kind, (rel) => lensKidBox(t, r, rel));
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
    signs,
  };
}

/** The place an element has in the version without it: dashed, on the crop and on the picture alike. */
const PLACE_OUTLINE =
  "absolute rounded-sm border-2 border-dashed border-white outline-1 outline-black/60";

const SIGN_RING = {
  added: "ring-2 ring-kind-added",
  removed: "ring-2 ring-kind-removed",
  moved: "ring-2 ring-kind-moved",
} as const;
const SIGN_FILL = {
  added: "bg-kind-added",
  removed: "bg-kind-removed",
  moved: "bg-kind-moved",
} as const;
/** The frames and words of `signs` in `area` (`signTags`). */
function Signs({
  side,
  signs,
  area,
}: {
  side: Side;
  signs: readonly Sign[];
  area: { w: number; h: number };
}) {
  const tags = signTags(signs, area);
  return signs.map((s) => {
    const tag = tags.get(s.key);
    return (
      <Fragment key={s.key}>
        {!s.bare && (
          <span
            data-testid={`lens-sign:${side}:${s.key}`}
            className={cn("absolute rounded-sm", SIGN_RING[s.tone])}
            style={boxStyle(s.box)}
          />
        )}
        {tag && (
          <span
            data-testid={`lens-sign-tag:${side}:${s.key}`}
            className={cn(
              "absolute -translate-x-1/2 truncate rounded-md px-1.5 text-meta font-medium text-kind-glyph",
              SIGN_FILL[s.tone],
            )}
            style={{
              left: tag.x + tag.w / 2,
              top: tag.y,
              maxWidth: tag.w,
              height: tag.h,
              lineHeight: `${tag.h}px`,
            }}
          >
            {s.tag}
          </span>
        )}
      </Fragment>
    );
  });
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
  const {
    state,
    undrawn,
    actions,
    entry,
    subject,
    lackIn,
    least,
    rows,
    numbered,
    inside,
    close,
    dims,
    room,
    sideRoom,
  } = useLens();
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
  const layout = lensLayout(useViewLayout());
  const stacked = axis === "stacked";
  // The version whose crop stands right under the band's head: side by side they stand in one row, stacked — the upper crop's.
  const over = stacked ? stackedLead(state.lensRects) : "base";
  // The band's head (its top to the slot of the version over it — with base absent stacked, the branch's crop is the
  // lower one), the slots' width and the band's own height, measured on screen: they say where the band stands.
  const [measure, setMeasure] = useState<{
    head: number;
    width: number;
    high: number;
    crop: number;
    fixed: number;
    crops: number;
  } | null>(null);
  // The foot of a branch told as reasons grows on its own (its comment box): the band is measured again with it.
  useSiteDecision();
  useLayoutEffect(() => {
    const el = band.current;
    const b = el?.getBoundingClientRect();
    const s = screenBox(slots.current[swipe ? "swipe" : (over ?? "base")]);
    if (!el || !b || !s) return;
    // What the band holds that does not give way: all but the lists that fill what is left (`flex-1`), its gaps and padding.
    const kids = Array.from(el.children) as HTMLElement[];
    const css = getComputedStyle(el);
    const gap = Number.parseFloat(css.rowGap) || 0;
    const shown = kids.filter((k) => k.offsetParent !== null || k.offsetHeight > 0);
    const fixed =
      shown.reduce((h, k) => h + (k.classList.contains("flex-1") ? 0 : k.offsetHeight), 0) +
      gap * Math.max(0, shown.length - 1) +
      (Number.parseFloat(css.paddingTop) || 0) +
      (Number.parseFloat(css.paddingBottom) || 0);
    const crops = el.querySelector<HTMLElement>("[data-lens-crops]")?.offsetHeight ?? 0;
    const next = { head: s.y - b.top, width: s.w, high: b.height, crop: s.h, fixed, crops };
    const same = (x: typeof next) =>
      (["head", "width", "high", "crop", "fixed", "crops"] as const).every(
        (k) => Math.abs(x[k] - next[k]) < 0.5,
      );
    setMeasure((m) => (m && same(m) ? m : next));
  });
  const roomTop = lensRoomTop(state);
  // The person's own height (the handle on the band's top edge): the band stands at the canvas's foot then, between the
  // room's top and the least band. Else it is as tall as what it holds.
  const hand =
    view.band === null
      ? null
      : Math.min(size.h - Math.min(size.h, LENS_MIN_BAND), Math.max(roomTop, size.h - view.band));
  const count = state.mode === "split" ? 2 : 1;
  const [column] = lensColumns(size, axis);
  const width = column?.width ?? 0;
  const crops = { zoom: view.zoom, width, room, span, side: sideRoom };
  // The list keeps its room only when it has rows; what the band holds besides its crops and that list.
  const list = rows.length > 0 || group ? LENS_ROWS : 0;
  const rest = measure ? measure.fixed - measure.crops + list : LENS_HEAD + LENS_TAIL;
  // The crops give way to the page over the band (`lensBandMost`): a tall element is scrolled in its crop.
  const left = Math.max(LEAST_CROP, lensBandMost(size, roomTop) - rest);
  const cropRoom =
    hand === null
      ? stacked
        ? size.h * STACKED_CROP
        : Math.min(size.h * CROP_SHARE, left)
      : ((size.h - hand) * CROP_SHARE) / (stacked ? 2 : 1);
  const crop = (rects: (typeof state.lensRects)[Side][], room = cropRoom) =>
    Math.max(Math.min(least, room), lensCropHeight(rects, crops, room, EMPTY_CROP));
  const fit = crop([state.lensRects.base, state.lensRects.branch]);
  const page = { w: layout.width, h: layout.height };
  // The crops fit the element, whatever its size: the band stands at the element's place, the page
  // round it shows on the canvas — a small one's crop no longer takes the rest of the canvas.
  const both = fit;
  // One over the other, the two share what is left: each gets at least a half of it, and what the other does not take.
  const shared = hand === null ? left - GAP : Number.POSITIVE_INFINITY;
  const cropOf = (side: Side) => {
    if (!stacked) return both;
    const other = crop([state.lensRects[side === "base" ? "branch" : "base"]]);
    const most = Math.max(EMPTY_CROP, shared / 2, shared - other);
    return crop([state.lensRects[side]], Math.min(cropRoom, most));
  };
  const pageOf = useMemo(() => ({ w: page.w, h: page.h }), [page.w, page.h]);
  // Under the site's window, or over its lower part when there is no room there: always at the stage's foot, as tall as
  // its head, its crops and a little of what follows them need — at least `LENS_UNDER_MIN`.
  const crops2 = swipe ? both : stacked ? cropOf("base") + GAP + cropOf("branch") : both;
  // As much as what does not give way needs, and a few rows of the list; before it is measured — its head and crops.
  const need = rest + crops2;
  const top = hand ?? lensUnderTop(size, layout, count, roomTop, need);
  const hold = useSnapHold();
  const slotWidth = measure?.width ?? width;
  const scrolling = useLensScroll(state, view, slotWidth, cropOf, room, sideRoom);
  // Where each version goes: its slot (the swipe — its share of the one frame).
  useEffect(() => {
    setLensTargets((side) => {
      const v = lensView.get();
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
      return {
        slot,
        zoom: v.zoom,
        scroll: v.scroll,
        scrollX: v.scrollX,
        room,
        span,
        side: sideRoom,
        page: pageOf,
      };
    });
    return () => setLensTargets(null);
  }, [pageOf, slots, room, span, sideRoom]);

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
  const marksOf = (side: Side) =>
    cropMarks(state, subject?.kind, side, numbered, view.row, slotOf(side), dims);
  return (
    <>
      <PagePictures top={top} count={count} kind={subject?.kind} close={close} />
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
          bottom: GAP / 2,
          padding: `${GAP + 2}px ${GAP / 2}px ${GAP / 2}px`,
          // Laid out and measured, seen once the pages can give way to it.
          visibility: hold ? "hidden" : undefined,
        }}
      >
        <BandHandle
          stage={band.current?.parentElement}
          height={size.h - top}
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
          <div data-lens-crops className="mx-auto shrink-0" style={{ width }}>
            <Swipe
              height={both}
              frame={at("swipe")}
              at={view.at}
              over
              onWheel={scrolling.onWheel}
            />
          </div>
        ) : (
          <div
            data-lens-crops
            className={cn("flex shrink-0", stacked && "flex-col")}
            style={{ gap: GAP }}
          >
            {SIDES.map((side) => (
              <Crop
                key={side}
                side={side}
                height={cropOf(side)}
                slot={at(side)}
                absent={absentWord(subject, side, state.lensRects[side], undrawn[side])}
                lack={lackIn(side)}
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
            {entry && <LensDecide id={entry.uid} className="shrink-0 px-2" />}
          </>
        )}
        <Composer inLens />
      </section>
    </>
  );
}

/**
 * The lens under the site: above the band each version's page is a picture of its window (lens-snap.ts) where its
 * frame stood, at the view's scale, dimmed, the place the lens shows ringed on it. The wheel over it scrolls the page in the
 * picture — the live one stays with the lens (lens-snap.ts `scrollSnaps`); a click or a pinch brings the live page back — the
 * lens closes, the person's own close. Asked again when the element
 * moves or the scale changes. A version whose picture is late or could not be drawn has words in its place: never the live
 * frame — it stands at the lens's scale, and a piece of it over the band read as another page (2026-12-26).
 */
function PagePictures({
  top,
  count,
  kind,
  close,
}: {
  top: number;
  count: 1 | 2;
  kind: ElementEntry["kind"] | undefined;
  close: () => void;
}) {
  const { state, actions } = useCompare();
  const layout = lensLayout(useViewLayout());
  const snaps = useSnaps();
  const sides: readonly Side[] = count === 2 ? SIDES : [state.top];
  const cellOf = (n: number): 0 | 1 => (count === 2 && n > 0 ? 1 : 0);
  const rects = drawnRects(state.lensRects).rects;
  const k = layout.k;
  // Each answer of the agents' (a new `lensRects`, even with the same boxes) may come after the page moved under the element —
  // a dialog's checkbox stays put while the page behind it scrolls: the pictures are drawn again after every one.
  const answered = state.lensRects;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a state shown in the lens changes the page under it
  useEffect(() => {
    if (!answered.base && !answered.branch) return;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => askSnaps(Math.min(2, k * window.devicePixelRatio)));
    });
    return () => cancelAnimationFrame(raf);
  }, [answered, k, state.lensState]);
  // However often the element is measured meanwhile, and with no measure at all: the lens shows by then.
  useEffect(() => {
    const over = window.setTimeout(lateSnaps, SNAP_HOLD_MS);
    return () => {
      clearTimeout(over);
      dropSnaps();
    };
  }, []);
  const hold = useSnapHold();
  // The element centred in what is left of each window above the band.
  const room = {
    base: lensRoomAbove(layout, cellOf(0), top),
    branch: lensRoomAbove(layout, cellOf(count === 2 ? 1 : 0), top),
  };
  const roomKey = JSON.stringify(room);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the room
  useEffect(() => actions.setLensRoom(room), [roomKey, actions]);
  useEffect(() => () => actions.setLensRoom({ base: null, branch: null }), [actions]);
  const rooms = sides.map((side, n) => {
    const c = layout.cells[cellOf(n)];
    const f = layout.frames[cellOf(n)];
    const r = rects[side];
    return {
      c,
      f,
      from: Math.max(c.top, f.top),
      to: Math.min(top, c.top + c.h),
      foot: f.top + layout.height * k,
      element: r && { y: f.top + r.y * k, h: r.h * k },
    };
  });
  const lifts = pictureLifts(rooms);
  // Per version, stage px: how far its picture is up — its lift, what the page could not scroll further (the window's part
  // under the band comes out), the wheel no picture shows yet — and how far the element on it is.
  const looks = sides.map((side, n) => {
    const snap = pictureOf(snaps[side]);
    const lift = lifts[n] ?? 0;
    const box = rooms[n];
    if (!snap || !box) return { up: lift, element: lift, still: false };
    const { over, moved } = snap.look;
    const most = Math.max(lift, box.foot - box.to);
    const up = Math.min(most, Math.max(0, lift + (over + snap.ahead) * k));
    // Within the page's own way the wheel ahead slides the picture past those ends for a moment.
    const slid = over === 0 && snap.ahead ? lift + snap.ahead * k : up;
    return { up: slid, element: slid - moved * k, still: !!snap.look.left || snap.ahead !== 0 };
  });
  const aimed = useRef<{ x: number; y: number } | null>(null);
  const onWheel = (e: WheelEvent<HTMLButtonElement>) => {
    const drawn = sides.flatMap((side, n) => {
      const snap = pictureOf(snaps[side]);
      const box = rooms[n];
      return snap && box ? [{ snap, box, n }] : [];
    });
    // A pinch is the page's own zoom; with no picture there is nothing to scroll: the live page is back for both.
    if (e.ctrlKey || e.metaKey || !drawn.length) return close();
    if (!e.deltaY) return;
    const stage = e.currentTarget.parentElement?.getBoundingClientRect();
    const at = { x: e.clientX - (stage?.left ?? 0), y: e.clientY - (stage?.top ?? 0) };
    // What is left to go is of what the pointer scrolled last: the pointer elsewhere, it is not known.
    const same = aimed.current && Math.hypot(aimed.current.x - at.x, aimed.current.y - at.y) < 8;
    aimed.current = at;
    let dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    dy /= k;
    if (same && drawn.every((d) => d.snap.look.left)) {
      const down = drawn.map(
        ({ snap, box, n }) =>
          (snap.look.left?.down ?? 0) - snap.ahead + (box.foot - box.to - (lifts[n] ?? 0)) / k,
      );
      const up = drawn.map(
        ({ snap, n }) => (snap.look.left?.up ?? 0) + snap.ahead + (lifts[n] ?? 0) / k,
      );
      dy = Math.min(Math.max(0, ...down), Math.max(-Math.max(0, ...up), dy));
    }
    if (Math.abs(dy) < 0.5) return;
    const over = drawn.find(({ box }) => at.x < box.c.left + box.c.w) ?? drawn[0];
    if (!over) return;
    const inPage = (v: number, size: number) => Math.min(size - 1, Math.max(1, v));
    const { f } = over.box;
    scrollSnaps(
      dy,
      inPage((at.x - f.left) / k, layout.width),
      inPage((at.y - f.top + (looks[over.n]?.up ?? 0)) / k, layout.height),
    );
  };
  if (hold) return null;
  return (
    <>
      {sides.map((side, n) => {
        const held = snaps[side];
        const snap = pictureOf(held);
        const box = rooms[n];
        if (!box) return null;
        const { c, f, from, to } = box;
        if (held === "late" || held === "failed")
          return (
            <NoPicture
              key={side}
              side={side}
              why={held}
              area={{ x: c.left, y: from, w: c.w, h: Math.max(0, to - from) }}
              page={{ x: f.left, y: f.top, w: layout.width * k, h: layout.height * k }}
            />
          );
        if (!snap) return null;
        const look = looks[n] ?? { up: 0, element: 0, still: false };
        const r = rects[side];
        const ring = ringOf(side, r, layout, f, to, look.element);
        const area = { w: c.w, h: Math.max(0, to - from) };
        // Without the element: the place it has in the other version, outlined as in the crop.
        const place =
          state.highlight && r && state.lensPlace[side] && (kind === "added" || kind === "removed")
            ? ownIn(state, side, r)
            : null;
        // The same signs as the crop's, on the picture.
        const signs =
          state.highlight && r
            ? pictureSigns(
                shiftSigns(state, side, kind, (rel) => ({
                  x: f.left - c.left + (r.x + rel.x) * k,
                  y: f.top - from - look.element + (r.y + rel.y) * k,
                  w: rel.w * k,
                  h: rel.h * k,
                })),
              )
            : [];
        return (
          <div
            key={side}
            aria-hidden
            data-testid={`lens-picture:${side}`}
            className="pointer-events-none absolute overflow-hidden"
            style={{ left: c.left, top: from, width: area.w, height: area.h }}
          >
            <img
              alt=""
              src={snap.url}
              className="absolute max-w-none"
              style={{
                left: f.left - c.left,
                top: f.top - from - look.up,
                width: layout.width * k,
                height: layout.height * k,
              }}
            />
            <Spotlight
              side={side}
              to={ring ? { x: ring.x - c.left, y: ring.y - from, w: ring.w, h: ring.h } : null}
              area={area}
              still={look.still}
            />
            {r && place && (
              <span
                data-testid={`lens-picture-place:${side}`}
                className={PLACE_OUTLINE}
                style={{
                  left: f.left - c.left + (r.x + place.x) * k,
                  top: f.top - from - look.element + (r.y + place.y) * k,
                  width: place.w * k,
                  height: place.h * k,
                  zIndex: OVER_FRAMES + 1,
                }}
              />
            )}
            {signs.length > 0 && (
              <div className="absolute inset-0" style={{ zIndex: OVER_FRAMES + 1 }}>
                <Signs side={side} signs={signs} area={area} />
              </div>
            )}
          </div>
        );
      })}
      {/* Nobody draws the pages (no agents): the room above the band dimmed whole. */}
      {!sides.some((side) => snaps[side]) && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 bg-scrim"
          style={{ height: top, zIndex: OVER_FRAMES }}
        />
      )}
      <button
        type="button"
        data-testid="lens:picture"
        aria-label={LENS_WORDS.picture}
        className="group absolute inset-x-0 top-0 cursor-pointer"
        style={{ height: top, zIndex: OVER_FRAMES + 2 }}
        onPointerDown={(e) => {
          e.preventDefault();
          close();
        }}
        onWheel={onWheel}
      >
        {/* At the picture's foot: the row over it is the versions' labels. */}
        <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-pane/90 px-2.5 py-0.5 text-meta text-muted-foreground opacity-0 shadow-lift transition-opacity group-hover:opacity-100">
          {LENS_WORDS.picture}
        </span>
      </button>
    </>
  );
}

/** The place of a page that has no picture: where the page would stand, dimmed as it would be, and why it is not there. */
function NoPicture({
  side,
  why,
  area,
  page,
}: {
  side: Side;
  why: "late" | "failed";
  /** What of the version's cell is over the band, and where its page stands: stage px. */
  area: { x: number; y: number; w: number; h: number };
  page: { x: number; y: number; w: number; h: number };
}) {
  const top = Math.max(area.y, page.y);
  const foot = Math.min(area.y + area.h, page.y + page.h);
  const left = Math.max(area.x, page.x);
  const right = Math.min(area.x + area.w, page.x + page.w);
  if (foot <= top || right <= left) return null;
  return (
    <div
      role="status"
      data-testid={`lens-no-picture:${side}`}
      data-why={why}
      className="pointer-events-none absolute flex items-center justify-center bg-sunk px-4 text-center text-meta text-muted-foreground"
      style={{ left, top, width: right - left, height: foot - top }}
    >
      {LENS_WORDS.noPicture[why]}
    </div>
  );
}

/**
 * The picture of a page dimmed round the place the lens shows, ringed in the version's colour. The dim closes in (450 ms) from
 * the picture's edges onto the place as the lens opens (the moving edge draws the eye to where the lens cut); a new
 * place — from where it was; with reduced motion asked for, it stands there at once. So it does as a show ends: the window is still
 * dim round that very place (ShowGlass.tsx), and a dim closing in anew would be a second one. No place — the picture dimmed whole.
 */
function Spotlight({
  side,
  to,
  area,
  still,
}: {
  side: Side;
  to: { x: number; y: number; w: number; h: number } | null;
  area: { w: number; h: number };
  /** The person scrolls the picture: the place goes with it, not after it. */
  still: boolean;
}) {
  const whole = { x: 0, y: 0, w: area.w, h: area.h };
  const { showing } = useCompare().state;
  const [handed] = useState(showing?.phase === "out");
  const [at, setAt] = useState<typeof to>(null);
  const key = to
    ? `${Math.round(to.x)},${Math.round(to.y)},${Math.round(to.w)},${Math.round(to.h)}`
    : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the place
  useLayoutEffect(() => {
    if (!to) return;
    const raf = requestAnimationFrame(() => setAt(to));
    return () => cancelAnimationFrame(raf);
  }, [key]);
  if (!to) return <div aria-hidden className="absolute inset-0 bg-scrim" />;
  const now = still ? to : (at ?? (handed ? to : whole));
  return (
    <div
      data-testid={`lens-place:${side}`}
      className={cn(
        "absolute rounded-sm",
        !still &&
          "transition-[left,top,width,height] duration-[450ms] ease-out motion-reduce:transition-none",
        SIDE_RING[side],
      )}
      style={{
        left: now.x,
        top: now.y,
        width: now.w,
        height: now.h,
        boxShadow: "0 0 0 100vmax var(--scrim)",
        zIndex: OVER_FRAMES,
      }}
    />
  );
}

/**
 * The place the lens shows, on the picture of the page (stage px): its slot mapped back through the crop's scale into the
 * window, and the window drawn at the view's scale; none — no slot or no element.
 */
function ringOf(
  side: Side,
  r: Rect | null,
  l: { k: number },
  f: { left: number; top: number },
  top: number,
  lift: number,
): { x: number; y: number; w: number; h: number } | null {
  const t = lensTarget(side);
  if (!t || !r) return null;
  const p = lensPlace(t, r);
  const x = f.left + ((t.slot.x - p.left) / p.k) * l.k;
  const y = f.top - lift + ((t.slot.y - p.top) / p.k) * l.k;
  const w = (t.slot.w / p.k) * l.k;
  const h = Math.min((t.slot.h / p.k) * l.k, top - y - 2);
  return w > 1 && h > 1 ? { x, y, w, h } : null;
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
  const {
    state,
    undrawn,
    actions,
    entry,
    subject,
    lackIn,
    rows,
    numbered,
    inside,
    close,
    dims,
    room,
    sideRoom,
  } = useLens();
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
      subject?.kind,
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
                      absent={absentWord(subject, side, state.lensRects[side], undrawn[side])}
                      lack={lackIn(side)}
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
                      absent={absentWord(subject, side, state.lensRects[side], undrawn[side])}
                      lack={lackIn(side)}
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
            {entry && <LensDecide id={entry.uid} className="shrink-0" />}
          </>
        )}
        <Composer inLens />
      </section>
    </>
  );
}
