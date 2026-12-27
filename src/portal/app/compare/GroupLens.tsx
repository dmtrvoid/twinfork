// The parts of a group's lens the band draws (Lens.tsx `LensBand`) —
// the group's head (on the exemplar: the group; inside a member: the crumbs back to it), the rows of its pattern numbered
// as the exemplar's crop numbers them, with «in N of M», and «✓ Accept N»; and the band of frames (C), which shows no
// live version: the stage leaves the iframes where its view puts them.
import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { differsFrom, type GroupLensView } from "../../../compare/group-lens.js";
import { groupByKey } from "../../../compare/groups.js";
import { type Entry, explainOf } from "../../../compare/list.js";
import { EXPLAIN } from "../../../text/explain-words.js";
import { GROUP } from "../../../text/group-words.js";
import { GROUP_LENS_WORDS, LENS_WORDS } from "../../../text/lens-words.js";
import { LEFT } from "../../../text/pile-words.js";
import { MARK_WORD } from "../../../text/review-words.js";
import { LENS_MIN_BAND } from "../../../text/rules.js";
import { ExplainLines } from "./ExplainLines";
import { decides } from "./fresh-press";
import { FramesView } from "./GroupFrames";
import { GAP, OVER_FRAMES, useStageSize } from "./geometry";
import { ItemTile } from "./ItemTile";
import { insideMember } from "./lens-rows";
import { lensView, openGroupLens, useLensView } from "./lens-view";
import { useCompare } from "./model";
import { useGroupSay } from "./review/ItemActions";

/** The head's words by what the lens shows: the group on its exemplar, frames. */
function headWords(view: GroupLensView, entries: readonly Entry[]): string {
  if (view.shape === "frames") return GROUP_LENS_WORDS.frames;
  return GROUP_LENS_WORDS.exemplar(view.members.length, memberName(entries, view.exemplar));
}

/** A member's name: the words in its label's quotes («Element div “Mon”» — «Mon»), else the label, else its uid. */
export function memberName(entries: readonly Entry[], uid: string | null): string {
  const label = entries.find((x) => x.uid === uid)?.label ?? uid ?? "";
  return /“(.+)”/.exec(label)?.[1] ?? label;
}

/** Inside a member: it says what the exemplar says, or otherwise. */
function memberDiffers(view: GroupLensView, entries: readonly Entry[]): boolean {
  const of = (uid: string | null) => {
    const e = entries.find((x) => x.uid === uid);
    return e ? explainOf(e) : [];
  };
  return differsFrom(of(view.exemplar), of(view.big)) !== null;
}

/**
 * The group's head: its tile, title, what the lens shows of it, the controls, ×. Inside a member:
 * «← Slot rows › Sat · member 6 of 7 · differs from the exemplar» — the crumb (and Esc) goes back to the exemplar.
 */
export function GroupHead({
  view,
  wide,
  children,
}: {
  view: GroupLensView;
  wide: boolean;
  children?: ReactNode;
}) {
  const { state, actions } = useCompare();
  const inside = insideMember(view);
  return (
    <div data-testid="lens-head" className="flex min-w-0 items-center gap-2">
      {inside ? (
        <>
          <Button
            variant="soft"
            size="22"
            data-testid="group-lens-back"
            title={GROUP_LENS_WORDS.backHint}
            onClick={() => view.exemplar && actions.pickInGroupLens(view.exemplar)}
          >
            <span className="max-w-48 truncate">{GROUP_LENS_WORDS.back(view.title)}</span>
          </Button>
          <span aria-hidden className="text-muted-foreground">
            ›
          </span>
          <ItemTile kind="reworked" />
          <span className="truncate text-title font-semibold">
            {memberName(state.entries, view.big)}
          </span>
          <span data-testid="group-lens-what" className="truncate text-meta text-muted-foreground">
            {GROUP_LENS_WORDS.inside(
              view.members.indexOf(view.big ?? "") + 1,
              view.members.length,
              memberDiffers(view, state.entries),
            )}
          </span>
        </>
      ) : (
        <>
          <ItemTile kind="reworked" />
          <span className="truncate text-title font-semibold">{view.title}</span>
          <span data-testid="group-lens-what" className="truncate text-meta text-muted-foreground">
            {headWords(view, state.entries)}
          </span>
        </>
      )}
      <span className="flex-1" />
      {children}
      <span className="flex shrink-0 items-center">
        <Button
          variant="ghost"
          size="icon-22"
          aria-label={LENS_WORDS.close}
          onClick={() => openGroupLens(actions, null)}
        >
          <X />
        </Button>
        {wide && <Kbd variant="quiet">{LENS_WORDS.esc}</Kbd>}
      </span>
    </div>
  );
}

/**
 * The group's pattern as rows (on the exemplar, and in C): each line numbered as the exemplar's crop numbers it, with «in N
 * of M»; a click selects it — its part on the exemplar is lit, the strip lights the members that say it; «✓ Accept N»
 * accepts the members not accepted yet, as the card's does.
 */
/** A group gone from the list: nothing to accept or undo (one array, not a new one each draw). */
const NO_MEMBERS: readonly string[] = [];

export function PatternRows({ view, className }: { view: GroupLensView; className?: string }) {
  const { state } = useCompare();
  const { row } = useLensView();
  const group = groupByKey(state.entries, view.key);
  // «↶ Undo K» beside «Accept» — what the card's buttons take (`useGroupSay`).
  const { open, left, taken, one, accept, undo, busy, can, accepts, held } = useGroupSay(
    group?.members ?? NO_MEMBERS,
  );
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!row) return;
    box.current
      ?.querySelector(`[data-row="${CSS.escape(row)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [row]);
  return (
    <div data-testid="group-pattern" className={cn("flex min-h-0 flex-col gap-1", className)}>
      <div className="flex items-center justify-between px-2 text-meta text-muted-foreground">
        <span>{GROUP_LENS_WORDS.pattern}</span>
        <span className="font-mono text-caption">J / K</span>
      </div>
      <ul ref={box} aria-label={GROUP_LENS_WORDS.pattern} className="min-h-0 overflow-y-auto">
        {view.lines.map((line, k) => {
          const id = `line:${k}`;
          const on = row === id;
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: J / K select a row from the keyboard (keys.ts)
            <li
              key={id}
              data-row={id}
              data-testid={`pattern-row:${k}`}
              data-selected={on || undefined}
              onClick={() => lensView.set({ row: on ? null : id })}
              className={cn(
                "flex cursor-pointer items-start gap-2 rounded-md px-2 py-1",
                on ? "bg-accent" : "hover:bg-muted",
              )}
            >
              <span
                data-testid={`pattern-n:${k}`}
                className="w-4 shrink-0 pt-px text-right text-caption text-muted-foreground tabular-nums"
              >
                {k + 1}
              </span>
              <ExplainLines lines={[line]} className="min-w-0 flex-1" />
              <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
                {EXPLAIN.inOf(line.of, view.members.length).replace(/^ · /, "")}
              </span>
            </li>
          );
        })}
      </ul>
      {can && group && (open.length > 0 || left > 0 || taken.length > 0) && (
        <div className="flex items-center gap-2 px-2 pt-1">
          {open.length > 0 && (
            <Button
              variant="soft"
              size="22"
              disabled={busy || !accepts}
              title={held}
              data-testid="group-lens-accept"
              {...decides(`group-accept:${group.key}:${open.length}`)}
              onClick={() => void accept()}
            >
              {one ? "✓ Accept" : GROUP.accept(open.length)}
            </Button>
          )}
          {left > 0 && <span className="text-meta text-muted-foreground">{LEFT.toShow(left)}</span>}
          {taken.length > 0 && (
            <>
              <span className="text-meta text-muted-foreground tabular-nums">
                {one ? MARK_WORD.accepted : GROUP.count(taken.length, group.members.length)}
              </span>
              <Button
                variant="soft"
                size="22"
                disabled={busy}
                data-testid="group-lens-undo"
                {...decides(`group-undo:${group.key}:${taken.length}`)}
                title={GROUP.undoName(taken.length, view.title)}
                onClick={() => void undo()}
              >
                {one ? "Undo accept" : GROUP.undo(taken.length)}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** C: the band of frames — no live version in it; the page stays where its view puts it, dimmed above the band. */
export function FramesBand({ view }: { view: GroupLensView }) {
  const size = useStageSize();
  const top = Math.max(0, size.h - Math.max(Math.min(size.h, LENS_MIN_BAND), size.h * 0.6));
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 bg-scrim"
        style={{ height: top, zIndex: OVER_FRAMES }}
      />
      <section
        data-testid="lens:band"
        data-group-shape="frames"
        aria-label={view.title}
        className="absolute flex flex-col gap-2 overflow-hidden rounded-dialog bg-pane shadow-lift"
        style={{
          top,
          left: GAP / 2,
          right: GAP / 2,
          bottom: GAP / 2,
          padding: `${GAP + 2}px ${GAP + 2}px ${GAP / 2}px`,
          zIndex: OVER_FRAMES,
        }}
      >
        <GroupHead view={view} wide />
        <div className="flex min-h-0 flex-1 gap-4 overflow-auto">
          <div className="min-w-0 flex-[2]">
            <FramesView view={view} width={Math.max(200, (size.w * 2) / 3 - 40)} />
          </div>
          <PatternRows view={view} className="min-w-56 flex-1 border-l border-border pl-2" />
        </div>
      </section>
    </>
  );
}
