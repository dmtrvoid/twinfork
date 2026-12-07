// A group's members
// as frames, no content — from the snapshots (`compare/group-lens.ts` `groupFrames`), since the portal has the pixels of
// one live view per version only. A member is its box and its parts' boxes, each part stroked by what happened to it:
// came, went, moved or resized, another look (the kinds' own colours, `kinds.ts`); a part that did not change is a faint
// frame for the member's shape.
// - `MemberFrameSvg`: one member in one version, at a scale (C's large row, the columns of all; B's strip);
// - `FramesView`: C — one row of the pattern large, base → branch, with the widths of what moved or resized; under it
//   every member in each version, and the legend.
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { type GroupLensView, type MemberFrame, placeOnly } from "../../../compare/group-lens.js";
import { GROUP_LENS_WORDS } from "../../../text/lens-words.js";
import { SIDES, type Side } from "../../../types.js";
import { frameScale } from "./geometry";
import { lookOf } from "./kinds";

/** The legend's four: moved or resized, came, went, another look — each in its kind's colour (`kinds.ts`). */
const LEGEND = ["moved", "added", "removed", "changed"] as const;

/** One member in one version as frames, at scale `k`; `widths` — the width in px over what moved or resized. */
export function MemberFrameSvg({
  frame,
  side,
  k,
  widths = false,
  className,
}: {
  frame: MemberFrame;
  side: Side;
  k: number;
  widths?: boolean;
  className?: string;
}) {
  const label = widths ? 12 : 0;
  const w = Math.round(frame.box.w * k);
  const h = Math.round(frame.box.h * k) + label;
  return (
    <svg
      data-testid={`frame:${side}:${frame.uid}`}
      width={w + 2}
      height={h + 2}
      viewBox={`-1 ${-1 - label} ${w + 2} ${h + 2}`}
      className={cn("block shrink-0 overflow-visible", className)}
      aria-hidden
    >
      <rect
        width={w}
        height={Math.round(frame.box.h * k)}
        rx={3}
        className="fill-sunk stroke-border"
      />
      {frame.kept.map((r) => (
        <rect
          key={`${r.x},${r.y}`}
          data-part="kept"
          x={r.x * k}
          y={r.y * k}
          width={Math.max(1, r.w * k)}
          height={Math.max(1, r.h * k)}
          rx={2}
          className="fill-none stroke-muted-foreground/40"
        />
      ))}
      {frame.parts.map((p) => (
        <g key={p.id}>
          <rect
            data-part={p.kind}
            x={p.box.x * k}
            y={p.box.y * k}
            width={Math.max(1, p.box.w * k)}
            height={Math.max(1, p.box.h * k)}
            rx={2}
            strokeWidth={1.5}
            className={cn("fill-none", lookOf(p.kind).stroke)}
          />
          {widths && placeOnly(p.kind) && (
            <text x={p.box.x * k} y={p.box.y * k - 3} className="fill-kind-moved text-caption">
              {`${Math.round(p.box.w)} px`}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/** C: one row of the pattern large, base → branch; every member in each version under it; the legend. */
export function FramesView({ view, width }: { view: GroupLensView; width: number }) {
  const first = (side: Side) =>
    view.frames[side].find((f) => f.uid === view.members[0]) ?? view.frames[side][0];
  // The large row: two of it and the arrow across the width; the columns: two of them and the legend.
  const large = frameScale(view.frames, Math.max(40, (width - 48) / 2));
  const small = Math.min(0.6, frameScale(view.frames, Math.max(40, (width - 140) / 2)));
  return (
    <div data-testid="group-frames" className="flex min-w-0 flex-col gap-3">
      <div
        data-testid="frames-large"
        className="flex items-end justify-center gap-3 rounded-lg bg-sunk/50 p-3 ring-1 ring-border"
      >
        {SIDES.map((side, k) => {
          const f = first(side);
          return (
            <div key={side} className="flex items-center gap-3">
              {k > 0 && <ArrowRight aria-hidden className="size-4 text-muted-foreground" />}
              <div className="flex flex-col gap-1">
                {f && <MemberFrameSvg frame={f} side={side} k={large} widths />}
                <span className="text-meta text-muted-foreground">
                  {side === "base" ? GROUP_LENS_WORDS.oneRow : GROUP_LENS_WORDS.sameRow}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex min-w-0 gap-4">
        {SIDES.map((side) => (
          <div key={side} data-testid={`frames-all:${side}`} className="flex flex-col gap-1">
            <span className="text-meta text-muted-foreground">
              {GROUP_LENS_WORDS.all(side, view.frames[side].length)}
            </span>
            {view.frames[side].map((f) => (
              <MemberFrameSvg key={f.uid} frame={f} side={side} k={small} />
            ))}
          </div>
        ))}
        <ul data-testid="frames-legend" className="flex flex-col gap-1 pt-5 text-meta">
          {LEGEND.map((word) => (
            <li key={word} className="flex items-center gap-1.5">
              <svg width={14} height={9} aria-hidden>
                <rect
                  x={0.75}
                  y={0.75}
                  width={12.5}
                  height={7.5}
                  rx={2}
                  className={cn("fill-none", lookOf(word).stroke)}
                />
              </svg>
              {GROUP_LENS_WORDS.legend[word]}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
