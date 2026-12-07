// Under the
// member shown large, a strip of every member — frames from the snapshots, base over the branch (`MemberFrameSvg`), each
// with «the exemplar», «= like the exemplar» or what it says otherwise (`differsFrom`); the selected row of the pattern
// lights the members that say it. A click goes into the member (the exemplar — back to the group).
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { cn } from "@/lib/utils";
import { differsFrom, type GroupLensView } from "../../../compare/group-lens.js";
import { explainOf } from "../../../compare/list.js";
import { GROUP_LENS_WORDS } from "../../../text/lens-words.js";
import { SIDES } from "../../../types.js";
import { MemberFrameSvg } from "./GroupFrames";
import { memberName } from "./GroupLens";
import { frameScale } from "./geometry";
import { lookNamed } from "./kinds";
import { groupMembersStep, litMembers } from "./lens-rows";
import { useLensView } from "./lens-view";
import { useCompare } from "./model";

export interface GroupStripProps {
  view: GroupLensView;
  /** A member's tile clicked: it is shown large (`CompareActions.pickInGroupLens`). */
  onPick(uid: string): void;
  /** The strip's width on screen (the band's), for the frames' scale. */
  width: number;
}

/** A tile's frames are at most this wide; one scale for all tiles keeps their sizes. */
const TILE_FRAME = 130;

export function GroupStrip({ view, onPick, width }: GroupStripProps) {
  const { state } = useCompare();
  const entries = state.entries;
  // Each member's lines once a list: the captions compare every member with the first.
  const said = useMemo(() => {
    const byUid = new Map(entries.map((e) => [e.uid, e]));
    return new Map(
      view.members.map((uid) => {
        const e = byUid.get(uid);
        return [uid, e ? explainOf(e) : []] as const;
      }),
    );
  }, [entries, view.members]);
  const lines = (uid: string) => said.get(uid) ?? [];
  const exemplarLines = lines(view.exemplar ?? "");
  const { row } = useLensView();
  const lit = new Set(litMembers(view, row));
  const k = frameScale(view.frames, Math.min(TILE_FRAME, Math.max(40, width - 80)));
  const prev = groupMembersStep(view, -1);
  const next = groupMembersStep(view, 1);
  const arrow = (to: string | null, label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      disabled={to === null || to === view.big}
      onClick={() => to !== null && onPick(to)}
      className="flex h-8 w-6 shrink-0 items-center justify-center self-center rounded text-muted-foreground hover:bg-sunk disabled:opacity-30"
    >
      {icon}
    </button>
  );
  return (
    <div data-testid="group-strip" className="flex min-w-0 items-start gap-1">
      {arrow(prev, GROUP_LENS_WORDS.prev, <ChevronLeft aria-hidden className="size-4" />)}
      <ul aria-label={GROUP_LENS_WORDS.strip} className="flex min-w-0 flex-1 flex-wrap gap-2">
        {view.members.map((uid, i) => {
          const selected = uid === view.big;
          const exemplar = uid === view.exemplar;
          const diff = exemplar ? null : differsFrom(exemplarLines, lines(uid));
          return (
            <li key={uid} className="list-none">
              <button
                type="button"
                data-testid={`strip-tile:${uid}`}
                data-selected={selected ? "true" : undefined}
                data-exemplar={exemplar || undefined}
                data-lit={lit.has(uid) || undefined}
                aria-current={selected ? "true" : undefined}
                onClick={() => onPick(uid)}
                className={cn(
                  "flex w-36 flex-col gap-1 rounded-lg bg-sunk/50 p-2 text-left ring-1 ring-border hover:bg-sunk",
                  selected && "ring-2 ring-primary",
                  row !== null && !lit.has(uid) && "opacity-45",
                )}
              >
                <span className="truncate text-meta font-medium">
                  {GROUP_LENS_WORDS.member(i + 1, memberName(entries, uid))}
                </span>
                <span className="flex flex-col gap-1">
                  {SIDES.map((side) => {
                    const f = view.frames[side].find((x) => x.uid === uid);
                    return f ? <MemberFrameSvg key={side} frame={f} side={side} k={k} /> : null;
                  })}
                </span>
                <span
                  data-testid={`strip-caption:${uid}`}
                  className={cn(
                    "text-meta",
                    diff ? lookNamed("changed").ink : "text-muted-foreground",
                  )}
                >
                  {exemplar ? GROUP_LENS_WORDS.isExemplar : (diff ?? GROUP_LENS_WORDS.likeExemplar)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {arrow(next, GROUP_LENS_WORDS.next, <ChevronRight aria-hidden className="size-4" />)}
    </div>
  );
}
