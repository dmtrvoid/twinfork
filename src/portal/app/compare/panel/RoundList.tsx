// The «Round N» tab: what the round brought, in
// sections — changed on screen, code touched · same on screen (precise), «Page code changed» folded, new, gone. Its head
// says the round's commits, the count by kind, a shared file that changed and «↶ Undo K»: the accepts the round's code
// touched precisely that still stand (`undoableIn`) — never the rest of a group. The kinds are src/round/slice.ts; this only
// draws them.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FoldChevron } from "@/components/work";
import { cn } from "@/lib/utils";
import type { EditRow } from "../../../../compare/edit-rows.js";
import { unacceptCalls } from "../../../../compare/groups.js";
import type { Entry } from "../../../../compare/list.js";
import { isEntry } from "../../../../review/subject.js";
import type { ReviewItem } from "../../../../review/types.js";
import {
  ROUND_KINDS,
  type RoundKind,
  type RoundSlice,
  toDecide,
  undoableIn,
} from "../../../../round/slice.js";
import { ROUND_WORDS } from "../../../../text/round-words.js";
import { decides } from "../fresh-press";
import { headline } from "../headline";
import { type LookName, lookNamed } from "../kinds";
import { useCompare } from "../model";
import { useSayEach } from "../review/ItemActions";
import { markIn, type ReviewView, useReviewView } from "../review/state";
import { type DecisionRow, useDecisionOrder } from "./decide";
import { EditCard } from "./EditCard";
import { EntryCard } from "./ItemCard";
import type { CardMode } from "./RowParts";
import { usePanelRows } from "./rows";

/**
 * The colour of each kind — the tag, the rail's dot: amber changed, blue (moved's) code, green (added's) new; the
 * page's file and a gone one grey. The page's frame takes the same kinds (`roundLook`, src/round/slice.ts).
 */
const LOOK: Record<RoundKind, LookName> = {
  changed: "changed",
  code: "moved",
  page: "neutral",
  new: "added",
  gone: "neutral",
};

export function RoundDot({ kind }: { kind: RoundKind }) {
  return (
    <span
      aria-hidden
      data-round-dot={kind}
      className={cn(
        "absolute -top-0.5 -left-0.5 size-1.75 rounded-full ring-2 ring-pane",
        lookNamed(LOOK[kind]).dot,
      )}
    />
  );
}

export function RoundTag({ kind, className }: { kind: RoundKind; className?: string }) {
  return (
    <span
      data-round-tag={kind}
      className={cn(
        "rounded-sm px-1 text-caption font-medium",
        lookNamed(LOOK[kind]).soft,
        lookNamed(LOOK[kind]).ink,
        kind === "gone" && "line-through",
        className,
      )}
    >
      {ROUND_WORDS.tag[kind]}
    </span>
  );
}

export function RoundList({ mode }: { mode: Exclude<CardMode, "aside"> }) {
  const { state } = useCompare();
  const view = useReviewView();
  const slice = view?.slice;
  const [pageOpen, setPageOpen] = useState(false);
  const byUid = new Map(state.entries.map((e) => [e.uid, e]));
  const { edits } = usePanelRows();
  const rows = new Map([...(edits?.here ?? []), ...(edits?.next ?? [])].map((r) => [r.uid, r]));
  const kinds = slice?.kinds ?? new Map<string, RoundKind>();
  // The list's order first (what the page numbers), then the review's for what the list does not hold (a file, a gone one).
  const order = [
    ...[...rows.keys()].filter((u) => kinds.has(u)),
    ...state.entries.map((e) => e.uid).filter((u) => kinds.has(u)),
    ...[...kinds.keys()].filter((u) => !byUid.has(u) && !rows.has(u)),
  ];
  const of = (kind: RoundKind) => order.filter((u) => kinds.get(u) === kind);
  // J / K walk the tab — its sections top to bottom, «Page code changed» only unfolded,
  // never «Gone»; an item the list has no card of (a file) is no stop.
  const walk = ROUND_KINDS.filter((k) => toDecide(k) && (k !== "page" || pageOpen))
    .flatMap(of)
    .filter((u) => byUid.has(u) || rows.has(u))
    .map((uid): DecisionRow => ({ kind: "entry", uid }));
  useDecisionOrder(walk, true, true);
  if (!view || !slice) return null;
  return (
    <div data-testid="round-list" data-round={slice.n}>
      <RoundHead slice={slice} view={view} />
      {slice.kinds.size === 0 && (
        <p className="px-1 py-5 text-center text-ui text-muted-foreground">{ROUND_WORDS.nothing}</p>
      )}
      {ROUND_KINDS.map((kind) => {
        const uids = of(kind);
        if (!uids.length) return null;
        const folded = kind === "page" && !pageOpen;
        return (
          <section key={kind} data-round-section={kind}>
            <div className="flex items-center gap-1 px-1 pt-2.5 pb-1 text-caption text-muted-foreground uppercase">
              {kind === "page" && (
                <FoldChevron
                  edge="section"
                  folded={folded}
                  label={`${folded ? "Expand" : "Collapse"} ${ROUND_WORDS.section.page}`}
                  onToggle={() => setPageOpen(!pageOpen)}
                  data-testid="round-page-fold"
                />
              )}
              <span className="flex-1">{ROUND_WORDS.section[kind]}</span>
              <span className="tabular-nums">{uids.length}</span>
            </div>
            {kind === "page" && (
              <p className="px-1 pb-1 text-caption text-muted-foreground">{ROUND_WORDS.pageNote}</p>
            )}
            {!folded && (
              <ul className="m-0 flex list-none flex-col gap-1.25 p-0">
                {uids.map((uid) => (
                  <RoundRow
                    key={uid}
                    uid={uid}
                    kind={kind}
                    entry={byUid.get(uid)}
                    row={rows.get(uid)}
                    view={view}
                    slice={slice}
                    mode={mode}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** The tab's head: «Round 2 · c9996d5», «since a1b2c3 · 3 commits», the count by kind, a shared file, «↶ Undo K». */
function RoundHead({ slice, view }: { slice: RoundSlice; view: ReviewView }) {
  const { sayEach, busy, can, error } = useSayEach();
  const undo = undoableIn(slice, view.byId);
  const code = slice.code;
  const counts = ROUND_KINDS.map(
    (k) => [k, [...slice.kinds.values()].filter((x) => x === k).length] as const,
  );
  return (
    <div
      data-testid="round-head"
      className="mx-1 mt-2 rounded-md border border-kind-changed/40 bg-kind-changed-soft/40 px-2 py-1.5 text-meta"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold text-kind-changed-ink">{ROUND_WORDS.tab(slice.n)}</span>
        {code && (
          <span className="font-mono text-caption text-muted-foreground">
            {ROUND_WORDS.since(code.since, code.commits)}
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {counts.map(([k, n]) =>
          n ? (
            <span key={k} data-round-count={k}>
              <RoundTag kind={k} className="tabular-nums" />
              <span className="sr-only"> {n}</span>
              <span className="ml-0.5 text-caption tabular-nums text-muted-foreground">{n}</span>
            </span>
          ) : null,
        )}
      </div>
      {code && code.shared.length > 0 && (
        <div data-testid="round-shared" className="mt-1 text-caption text-muted-foreground">
          {ROUND_WORDS.shared(code.shared)}
        </div>
      )}
      {undo.length > 0 && (
        <div className="mt-1.5 flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-meta"
            data-testid="round-undo"
            {...decides(`round-undo:${slice.n}:${undo.length}`)}
            aria-label={ROUND_WORDS.undoName(undo.length)}
            disabled={busy || !can}
            onClick={() => void sayEach(unacceptCalls(undo))}
          >
            {ROUND_WORDS.undo(undo.length)}
          </Button>
          <span className="text-caption text-muted-foreground">{ROUND_WORDS.undoNote}</span>
        </div>
      )}
      {error && <div className="mt-1 text-caption text-danger">{error}</div>}
    </div>
  );
}

/** One item of the round: its card as the list draws it, under a line of what the round did to it. */
function RoundRow({
  uid,
  kind,
  entry,
  row,
  view,
  slice,
  mode,
}: {
  /** The edit it is, in a review made of edits. */
  row: EditRow | undefined;
  uid: string;
  kind: RoundKind;
  entry: Entry | undefined;
  view: ReviewView;
  slice: RoundSlice;
  mode: Exclude<CardMode, "aside">;
}) {
  const item = view.byId.get(uid);
  const touch = slice.code?.touched[uid];
  const accepted = markIn(view, uid).accepted;
  return (
    <li data-testid={`round:${uid}`} data-round-kind={kind}>
      <div className="flex items-center gap-1.5 px-1 pb-0.5 text-caption text-muted-foreground">
        <RoundTag kind={kind} />
        {(kind === "code" || kind === "page") && touch && (
          <span className="truncate">{ROUND_WORDS.touch(touch)}</span>
        )}
        {kind === "changed" && accepted && <span>{ROUND_WORDS.acceptedIn(accepted.round)}</span>}
      </div>
      {entry && kind !== "gone" ? (
        <ul className="m-0 list-none p-0">
          <EntryCard entry={entry} mode={mode} />
        </ul>
      ) : row && kind !== "gone" ? (
        <ul className="m-0 list-none p-0">
          <EditCard row={row} mode={mode} />
        </ul>
      ) : (
        <PlainRow item={item} kind={kind} />
      )}
    </li>
  );
}

/** An item the list holds no card of — a file of the branch, a gone one: its name and line. */
function PlainRow({ item, kind }: { item: ReviewItem | undefined; kind: RoundKind }) {
  if (!item) return null;
  const s = item.subject;
  // An entry (a gone one) is named as the list names it; a file by its name and «+6 −2».
  const { main, sub } = isEntry(s) ? headline(s) : { main: s.label, sub: s.detail };
  return (
    <div
      className={cn(
        "flex items-baseline gap-2 rounded-md border border-border px-2 py-1.5 text-ui",
        kind === "gone" && "text-muted-foreground",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{main}</span>
      {sub && (
        <span className="max-w-1/2 shrink-0 truncate text-caption text-muted-foreground tabular-nums">
          {sub}
        </span>
      )}
    </div>
  );
}
