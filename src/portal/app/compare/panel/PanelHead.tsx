// The review panel's head: the review's state and its branch in mono, the decision about the branch
// («⋯» and «Merge into main…», review/DecisionBar.tsx), the quiet «Panel to bottom (Shift+L)» and the chevron «» L»;
// the branch's title — its first commit's subject (13 / 600), under it «N commits»; a segment per item — hatched: accepted, not checked in this round, solid
// past 40; «N of M accepted · K to recheck · L left · 1 objection — not ready» (no
// comments word; the objection in the text's ink, not red), of the branch's changes what is left by what to do about it —
// «2 to show · 1 to accept · 2 to read» (review/LeftCount.tsx); the lines of pages compared in part
// (Notes.tsx `PartLines`); the chips «Decide · Comments · All». P2
// draws the same parts on one line (`Bottom`, Panel.tsx).

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StateIcon } from "@/components/work";
import { cn } from "@/lib/utils";
import { notCheckedOf } from "../../../../review/counting.js";
import { AGENT_WAY } from "../../../../text/agent-way-words.js";
import { HOLD_WORDS } from "../../../../text/hold-words.js";
import { plural } from "../../../../text/labels.js";
import {
  BRANCH_NOTES,
  DECISION,
  EARLIER,
  NOT_TAKEN,
  OBJECTION,
  QUIET,
  RECHECK,
  REFACTORING,
  STANDS_ON,
  TOLD_COUNT,
} from "../../../../text/review-words.js";
import { UNSHOWN } from "../../../../text/unshown-words.js";
import { usePairs } from "../../pairs/store";
import { useCompare } from "../model";
import { useBranchCommits } from "../older";
import { LeftCount, leftSaid } from "../review/LeftCount";
import { setDecideTab } from "../review/left";
import { isHeld } from "../review/merge-standing";
import {
  type Count,
  type ItemFilter,
  isToldCount,
  useCount,
  useNotTaken,
  useReviewView,
  useUnviewedRoutes,
} from "../review/state";
import { ToldProgress, toldSegments } from "../review/ToldDecision";
import { useUnshownOpen } from "../review/unshown-view";
import { useWalking } from "../scenarios/useAgentAutoplay";
import { TestsNote } from "./BaseTests";
import { filterOptions } from "./filter-options";

/** The review's state as the sidebar's row draws it: the pair's status, the ring filled by the share accepted. */
export function ReviewState() {
  const { state } = useCompare();
  const { pairs } = usePairs();
  const { accepted, total } = useCount();
  const status = (state.view && pairs.get(state.view.hash)?.status) ?? "ready";
  return <StateIcon state={status} accepted={total ? accepted / total : 0} />;
}

/** The branch in mono, cut first when the head is tight. */
export function BranchName({ className }: { className?: string }) {
  const { state } = useCompare();
  return (
    <span
      className={cn("min-w-0 truncate font-mono text-caption text-muted-foreground", className)}
      title={state.view?.branch}
      data-testid="panel-branch"
    >
      {state.view?.branch}
    </span>
  );
}

/** A 4 px segment — filled, hatched (accepted, to recheck) or empty. */
const SEG = "h-1 min-w-0 flex-1 rounded-full";
const HATCH =
  "bg-[repeating-linear-gradient(135deg,var(--muted-foreground)_0_2.5px,transparent_2.5px_5px)]";
const EMPTY = "bg-sunk ring-1 ring-border ring-inset";

/**
 * One segment per item of the review: filled — accepted, hatched — accepted, to recheck. Past 40 a plain bar. Of a branch told as
 * changes one per change, in their order: hatched — commented, it waits for the agent.
 */
export function Segments({ className }: { className?: string }) {
  const view = useReviewView();
  const { accepted, total, recheck, earlier, told } = useCount();
  if (!view) return null;
  if (told && total <= 40)
    return (
      <div className={cn("flex gap-0.75", className)} data-segments={total} aria-hidden>
        {toldSegments(told).map((is, k) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: the changes in the order of the list
            key={k}
            data-seg={is}
            className={cn(
              SEG,
              is === "done" ? "bg-state-done" : is === "commented" ? HATCH : EMPTY,
            )}
          />
        ))}
      </div>
    );
  const checked = accepted - recheck;
  // Nothing to accept, or only what was left under «Earlier states» (V6, its frame): no bar to fill.
  if (total === earlier) return null;
  if (total > 40) {
    return (
      <div
        className={cn("h-1 overflow-hidden rounded-full", EMPTY, className)}
        data-segments="bar"
        aria-hidden
      >
        <div
          className="h-full bg-state-done"
          style={{ width: `${total ? (accepted / total) * 100 : 0}%` }}
        />
      </div>
    );
  }
  return (
    <div className={cn("flex gap-0.75", className)} data-segments={total} aria-hidden>
      {Array.from({ length: total }, (_, k) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: positional segments
          key={k}
          data-seg={k < checked ? "done" : k < accepted ? "recheck" : "open"}
          className={cn(SEG, k < checked ? "bg-state-done" : k < accepted ? HATCH : EMPTY)}
        />
      ))}
    </div>
  );
}

/**
 * The numbers the chapters and the tests read off the count (`data-testid="accepted"`, `data-accepted`,
 * `data-total`; e2e/lib/hooks.ts `acceptedOf`) — one source for every place that says the count (the head, the
 * collapsed bar, the narrow window's bar).
 */
export const countData = (r: { accepted: number; total: number } | undefined) => ({
  "data-accepted": r?.accepted,
  "data-total": r?.total,
  "data-testid": "accepted",
});

/** What the head says in place of «ready to merge» once everything is accepted; undefined — nothing holds it. */
function standingWord({ standing, held }: Pick<Count, "standing" | "held">): string | undefined {
  if (standing === "conflict") return DECISION.conflictWithMain;
  if (standing === "earlier") return STANDS_ON.hold;
  return isHeld(standing) ? HOLD_WORDS[standing].head(held.length) : undefined;
}

/**
 * «1 of 3 accepted · 2 left» (long), «1 / 3 2 left» (`short`: the collapsed bar); of the branch's edits «0 of 3 accepted · 2 to show
 * · 1 to accept · 2 to read», with those that wait for the agent said apart. `cut` — the long one gives way on a
 * tight line (the P2 head): cut with «…», the whole count on hover.
 */
export function Progress({
  short,
  cut,
  className,
}: {
  short?: boolean;
  cut?: boolean;
  className?: string;
}) {
  const view = useReviewView();
  const count = useCount();
  const { actions } = useCompare();
  const unshown = useUnshownOpen();
  // The comments went out and the agent has not taken them — the row opens the ways to bring it.
  const notTaken = useNotTaken();
  // Pages of the config's `routes` nobody opened: pages to look at, as a page compared in part is — they hold no
  // merge, and are said in place of «ready to merge».
  const unviewed = useUnviewedRoutes().length;
  if (!view) {
    const n = count.total;
    return (
      <span className={cn("text-meta text-muted-foreground", className)}>
        {n} {plural(n, "item", "items")}
      </span>
    );
  }
  if (isToldCount(count))
    return (
      <ToldProgress
        count={count}
        short={short}
        className={cn(cut && "min-w-0 truncate", className)}
        data={countData(count)}
      >
        {!short && <TestsNote />}
      </ToldProgress>
    );
  // «4 of 5 accepted · 2 to recheck · 1 left».
  const { accepted, total, left, objections, recheck, earlier, notes, onChanges, piled } = count;
  // Everything is accepted: what is said after the count — «ready to merge» only as the count says it (`Count.standing`),
  // else the one thing that holds the merge.
  const done = count.decided || count.standing === "conflict" || count.standing === "earlier";
  // What of the green nothing but a person's look stands behind.
  const eyes = done && count.byEye.paths.length > 0 && QUIET.byEye(count.byEye.paths.length);
  const unviewedWord =
    unviewed > 0 && (short ? QUIET.toLookShort(unviewed) : QUIET.pagesToLook(unviewed));
  // What is not read is a number of the count itself, decided or not; alone it is also what holds the merge.
  const readyWord =
    count.standing !== "unread" && (standingWord(count) ?? (unviewedWord || DECISION.readyToMerge));
  const commented = piled && count.commented > 0 && TOLD_COUNT.commented(count.commented);
  const byEye = eyes && (
    <>
      {" · "}
      <b className="font-semibold text-kind-changed-ink" data-testid="by-eye">
        {eyes}
      </b>
    </>
  );
  // This round's comments on the whole branch and on its changes hold it — said in place of «ready».
  const held = notes > 0 && BRANCH_NOTES.held(notes, onChanges);
  // What holds the merge from under the list.
  // A file with lines no item shows is said by its lines — «2 lines to look
  // at» — in place of one of the «left».
  const others = piled ? 0 : Math.max(0, left - earlier - unshown.files);
  // Lines the screen cannot prove are said as that instead: looking does not settle them —
  // of a file its items showed, and of a file that waits by its place (not checked, may not have run).
  const lookLines =
    unshown.beyond > 0
      ? UNSHOWN.beyondHead(unshown.beyond)
      : unshown.lines > 0 && UNSHOWN.head(unshown.lines);
  const lookNode =
    lookLines && unshown.beyond > 0 ? (
      <span className="font-medium text-kind-changed-ink" data-testid="beyond-head">
        {lookLines}
      </span>
    ) : (
      lookLines
    );
  const leftBehind = !piled && earlier > 0 && EARLIER.count(earlier);
  const rechecks = recheck > 0 && <span>{` · ${RECHECK.count(recheck)}`}</span>;
  // An open objection holds the branch; in the text's ink, not red.
  const objected = objections > 0 && (
    <span className="font-medium text-foreground">
      {` · ${OBJECTION.count(objections)} — ${OBJECTION.notReady}`}
    </span>
  );
  const data = countData(count);
  // Nothing but files in the count (or nothing at all) — no item to accept; what is left is
  // the files the screen has not shown: «Nothing to accept · 12 files not checked», then «· ready to merge».
  const { files } = count;
  const filesLeft = files.total - files.accepted;
  // The files seen by their route whose edit may not have run — «1 code change to look at», said first.
  const code = files.byWait["may-not-run"];
  const nothing = piled ? total === 0 : total - earlier === files.total;
  if (nothing && objections === 0 && recheck === 0) {
    // The files to look at are not «not checked»: nothing would check them.
    const toLook = files.byWait["cannot-see"];
    const notChecked = notCheckedOf(files.byWait);
    // The pages compared in part, and those of `routes` nobody opened: one number of pages to look at.
    const pages = files.partPages + unviewed;
    const rest =
      filesLeft || code || lookLines || held || unviewed
        ? [
            ...(code && leftBehind ? [REFACTORING.head(code)] : []),
            ...(lookLines && (code || leftBehind) ? [lookLines] : []),
            ...(pages ? [short ? QUIET.toLookShort(pages) : QUIET.pagesToLook(pages)] : []),
            ...(toLook ? [short ? QUIET.toLookShort(toLook) : QUIET.toLook(toLook)] : []),
            ...(notChecked
              ? [short ? QUIET.notCheckedShort(notChecked) : QUIET.notChecked(notChecked)]
              : []),
            ...(held ? [held] : []),
          ].join(" · ")
        : done
          ? readyWord
          : null;
    return (
      <span
        className={cn(
          "text-meta tabular-nums",
          short ? "whitespace-nowrap" : "block text-muted-foreground",
          short && cut && "min-w-0 truncate",
          className,
        )}
        {...data}
      >
        <span className={short ? "font-medium" : undefined}>
          {leftBehind || (code ? REFACTORING.head(code) : lookLines ? lookNode : QUIET.nothing)}
        </span>
        {commented && ` · ${commented}`}
        <LeftCount count={count} />
        {rest && <span className="text-muted-foreground">{` · ${rest}`}</span>}
        {byEye}
        {!short && <TestsNote />}
      </span>
    );
  }
  if (short) {
    const whole = [
      `${accepted} / ${total}${piled ? "" : ` ${left} left`}`,
      ...leftSaid(count),
      recheck > 0 && RECHECK.count(recheck),
      held,
      objections > 0 && `${OBJECTION.count(objections)} — ${OBJECTION.notReady}`,
    ];
    return (
      <span
        className={cn(
          "text-meta whitespace-nowrap tabular-nums",
          cut && "min-w-0 truncate",
          className,
        )}
        title={cut ? whole.filter(Boolean).join(" · ") : undefined}
        {...data}
      >
        <span className="font-medium">
          {accepted} / {total}
        </span>
        <span className="text-muted-foreground">
          {piled ? <LeftCount count={count} /> : ` ${left} left`}
          {rechecks}
          {held && ` · ${held}`}
        </span>
        {objected}
      </span>
    );
  }
  const whole = cut
    ? [
        `${accepted} of ${total} accepted`,
        commented,
        ...leftSaid(count),
        ...(done
          ? [readyWord, eyes]
          : [
              recheck > 0 && RECHECK.count(recheck),
              others > 0 && `${others} left`,
              unviewedWord,
              lookLines,
              leftBehind,
              objections > 0 && `${OBJECTION.count(objections)} — ${OBJECTION.notReady}`,
              held,
              notTaken && NOT_TAKEN.head(view.round + 1),
            ]),
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  return (
    <div
      className={cn(
        "text-meta text-muted-foreground tabular-nums",
        cut && "min-w-0 truncate",
        className,
      )}
      title={whole}
      {...data}
    >
      {accepted} of {total} accepted
      {commented && ` · ${commented}`}
      <LeftCount count={count} />
      {done ? (
        <>
          {readyWord && ` · ${readyWord}`}
          {byEye}
        </>
      ) : (
        <>
          {rechecks}
          {others > 0 && ` · ${others} left`}
          {unviewedWord && ` · ${unviewedWord}`}
          {lookLines && (
            <>
              {" · "}
              {lookNode}
            </>
          )}
          {leftBehind && ` · ${leftBehind}`}
          {objected}
          {held && ` · ${held}`}
        </>
      )}
      {notTaken && (
        <>
          {" · "}
          <button
            type="button"
            className="cursor-pointer font-medium text-foreground underline decoration-dotted underline-offset-2"
            title={NOT_TAKEN.headHint}
            data-testid="not-taken-row"
            onClick={() => actions.setSheet({ kind: "return" })}
          >
            {NOT_TAKEN.head(view.round + 1)}
          </button>
        </>
      )}
      <TestsNote />
    </div>
  );
}

/** The chips «Decide N · Comments N · All N» (20 px high, the one on — sunk, a hairline). */
export function Filter({
  value,
  onChange,
  short,
  className,
}: {
  value: ItemFilter;
  onChange: (f: ItemFilter) => void;
  /** The bottom panel's head: «R2» for «Round 2», so the head stays one line from 768 px. */
  short?: boolean;
  className?: string;
}) {
  // The head's own count: tasks of every app, files by their group, no line of state.
  const c = useCount();
  const options = filterOptions(c, short);
  // The agent's scenario walked on opening: items are still being found — the count beside «Decide» is not final yet
  // (decided 2026-12-14: the number found so far and a spinner, no «+»).
  const finding = useWalking();
  // A number of the head, or «Read the next one» of the merge, goes to what «Decide» lists.
  useEffect(() => {
    setDecideTab(() => onChange("unseen"));
    return () => setDecideTab(null);
  }, [onChange]);
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as ItemFilter)}
      aria-label="Filter"
      className={cn("flex gap-1", className)}
    >
      {options.map(([key, label, n]) => (
        <ToggleGroupItem
          key={key}
          value={key}
          className="h-5 min-w-0 shrink-0 gap-1 rounded-full px-1.75 text-meta font-normal text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground data-[state=on]:bg-sunk data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-border data-[state=on]:ring-inset"
        >
          <span>
            {label} <span className="text-muted-foreground tabular-nums">{n}</span>
          </span>
          {finding && key === "unseen" && (
            <Loader2
              aria-label={AGENT_WAY.finding}
              data-testid="decide-finding"
              className="size-3 animate-spin text-muted-foreground"
            />
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** The commit subject: the head's title (13 / 600). */
export function PanelTitle({ className }: { className?: string }) {
  const { state } = useCompare();
  const subject = state.view?.subject;
  if (!subject) return null;
  return (
    <div className={cn("text-title font-semibold", className)} data-testid="panel-title">
      {subject}
    </div>
  );
}

/**
 * Under the title (the branch's first commit): «N commits», folded; open — the first lines of all of them, newest first,
 * the list's height capped and scrolling. A branch of one commit has nothing to list: the title is that commit.
 */
export function PanelCommits({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const loaded = useBranchCommits(true);
  const commits = loaded && "commits" in loaded ? loaded.commits.commits : [];
  if (commits.length < 2) return null;
  return (
    <div className={className} data-testid="panel-commits">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-caption text-muted-foreground hover:text-foreground"
      >
        {open ? "▾" : "▸"} {commits.length} commits
      </button>
      {open && (
        <ul className="mt-1 max-h-28 overflow-y-auto" data-testid="panel-commit-list">
          {commits.map((c) => (
            <li key={c.sha} className="flex gap-2 text-caption text-muted-foreground">
              <span className="shrink-0 font-mono">{c.sha.slice(0, 7)}</span>
              <span className="min-w-0 break-words">{c.subject}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
