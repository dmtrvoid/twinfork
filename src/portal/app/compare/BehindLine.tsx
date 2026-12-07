// One quiet line under the toolbar
// when the review is behind — the branch has code past the commit the review is on, or main got
// code since the review started that the branch does not have (`Pair.behind`, worked out by the
// keeper). Each part in its version's colour, grey, no error colour but for a move that failed.
// The button depends on what moved: the branch — «Review the new tip» (both versions restart on
// the tip; a stopped review — «Start on the new tip»); only main — «Ask the agent to update from
// main» (a «Send back to agent» with that line in feedback.md). «Details» lists the commits and,
// for main, whether a merge now would conflict. While the versions restart the line gives way to
// the restart banner — unless the tip moved again past the commit they start on.
import { ChevronDown, CircleAlert, CircleArrowUp, Loader2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  BEHIND_BUTTON,
  behindBase,
  behindBranch,
  behindShort,
  COMMIT_TAG,
  conflictSaid,
  detailsBranch,
  detailsMain,
  failedTail,
  mainTail,
  moreCommits,
  reviewingTail,
  STOPPED_TAIL,
} from "../../../text/behind-words.js";
import type { Behind, BehindCommit, Pair, Side } from "../../../types.js";
import { ActionError, attempt } from "../pairs/action-errors";
import { short } from "../pairs/format";
import { Link, navigate } from "../router";
import { Said } from "./Banners";
import { SIDE_BG } from "./kinds";
import { useCompare } from "./model";

const Dot = ({ side }: { side: Side }) => (
  <span className={cn("size-1.5 shrink-0 rounded-full", SIDE_BG[side])} aria-hidden />
);

/** What the line offers, by what moved and where the review is. */
type Offer = "review" | "start" | "update" | "try";

function offerOf(pair: Pair, behind: Behind): Offer {
  if (behind.branch && pair.follow) return "try";
  if (behind.branch) return pair.desired === "stopped" ? "start" : "review";
  return "update";
}

export function BehindLine({ compact = false }: { compact?: boolean }) {
  const { state, actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const pair = state.pair;
  const behind = pair?.behind;
  if (state.status !== "ready" || !pair || !behind) return null;
  // Restarting: the restart banner says it, and the base part waits until both versions are up.
  // A tip newer than the one the versions are starting on stays — its move is put off till then.
  if (pair.status === "starting" && !behind.branch) return null;
  const hash = state.view?.hash ?? pair.hash;
  const offer = offerOf(pair, behind);
  const main = behind.main?.name ?? behind.conflict?.main ?? "main";
  // Main moved before the review started and a merge would conflict — the line says so, the way on is the same.
  const conflictOnly = !behind.main && !behind.branch ? behind.conflict : undefined;

  const scope = `behind:${hash}`;
  const toTip = async () => {
    setBusy(true);
    // A refusal is a strip under the line, until the move is tried again or the person closes it.
    await attempt(scope, `${label[offer]} failed`, async () => {
      // The limit of live reviews: the person decides which to stop on the status screen.
      if ((await actions.reviewTip()).state === "limit") navigate(`/pair/${hash}`);
    });
    setBusy(false);
  };
  const update = () => actions.setSheet({ kind: "return", updateFromMain: true });
  const act: Record<Offer, () => void> = {
    review: () => void toTip(),
    start: () => void toTip(),
    try: () => void toTip(),
    update,
  };
  const label: Record<Offer, string> = {
    review: BEHIND_BUTTON.review,
    start: BEHIND_BUTTON.start,
    try: BEHIND_BUTTON.tryNow,
    update: BEHIND_BUTTON.update(main),
  };

  const tail: ReactNode =
    offer === "try" && pair.follow ? (
      <Said pieces={failedTail(short(pair.follow.tip), pair.follow.error)} />
    ) : pair.desired === "stopped" ? (
      STOPPED_TAIL
    ) : behind.branch && !behind.main ? (
      <Said pieces={reviewingTail(short(pair.sides.branch.sha), short(behind.branch.tip))} />
    ) : behind.main && !behind.branch ? (
      mainTail(behind.main.conflicts?.length)
    ) : conflictOnly ? (
      conflictSaid(conflictOnly.main, conflictOnly.files).warn
    ) : null;

  // Base first, as everywhere on the screen: only the sides that hold unseen code.
  const parts: Array<{ side: Side; count: number; text: string }> = [];
  if (behind.main) {
    const n = behind.main.count;
    parts.push({ side: "base", count: n, text: behindBase(n, main) });
  }
  if (behind.branch) {
    const n = behind.branch.count;
    parts.push({ side: "branch", count: n, text: behindBranch(n) });
  }

  return (
    <>
      <div
        data-behind={parts.map((p) => p.side).join(" ")}
        data-testid="behind"
        data-offer={offer}
        className={cn(
          "flex h-7.5 shrink-0 items-center gap-2 overflow-hidden border-b bg-sunk pr-1.5 pl-2.5 text-ui whitespace-nowrap",
          compact && "gap-1.5 px-1.5",
        )}
      >
        {offer === "try" ? (
          <CircleAlert
            data-testid="behind-failed-icon"
            className="size-3.25 shrink-0 text-danger"
          />
        ) : (
          <CircleArrowUp className="size-3.25 shrink-0 text-side-branch" />
        )}
        {parts.map((p, i) => (
          <span key={p.side} className="inline-flex shrink-0 items-center gap-2">
            {i > 0 && <span className="text-muted-foreground">·</span>}
            <span data-part={p.side} className="inline-flex items-center gap-1.5">
              <Dot side={p.side} />
              {compact ? (
                behindShort(p.side, p.count)
              ) : (
                <>
                  <b className="font-medium">{p.side}</b>
                  {p.text}
                </>
              )}
            </span>
          </span>
        ))}
        {(!compact || conflictOnly) && tail && (
          <span className="min-w-0 truncate text-muted-foreground">{tail}</span>
        )}
        <span className="min-w-1 flex-1" />
        {offer === "try" ? (
          <Link
            href={`/pair/${hash}`}
            className="shrink-0 text-ui text-muted-foreground hover:text-foreground"
          >
            {BEHIND_BUTTON.status}
          </Link>
        ) : (
          <Details pair={pair} behind={behind} busy={busy} act={act} label={label} />
        )}
        <Button
          size="22"
          variant={offer === "try" ? "soft" : "pri"}
          disabled={busy}
          onClick={act[offer]}
        >
          {busy && <Loader2 className="animate-spin" />}
          {label[offer]}
        </Button>
      </div>
      <ActionError
        scope={scope}
        data-behind-error
        className="shrink-0 rounded-none border-b px-2.5 py-1"
      />
    </>
  );
}

/** «Details»: the commits of each side and, for main, whether a merge now would conflict. */
function Details({
  pair,
  behind,
  busy,
  act,
  label,
}: {
  pair: Pair;
  behind: Behind;
  busy: boolean;
  act: Record<Offer, () => void>;
  label: Record<Offer, string>;
}) {
  const [open, setOpen] = useState(false);
  const tip: Offer = pair.desired === "stopped" ? "start" : "review";
  const conflicts = behind.main?.conflicts ?? behind.conflict?.files;
  const name = behind.main?.name ?? behind.conflict?.main;
  const said = name && conflicts ? conflictSaid(name, conflicts) : null;
  const go = (o: Offer) => () => {
    setOpen(false);
    act[o]();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-0.5 text-ui text-muted-foreground hover:text-foreground"
        >
          {BEHIND_BUTTON.details}
          <ChevronDown className="size-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        data-behind-details
        data-testid="behind-details"
        align="end"
        className="w-[min(740px,calc(100vw-24px))] px-3 py-2.5 text-ui"
      >
        {behind.branch && (
          <Commits
            side="branch"
            title={
              <Said
                pieces={detailsBranch(
                  pair.branch,
                  behind.branch.count,
                  short(pair.sides.branch.sha),
                )}
              />
            }
            count={behind.branch.count}
            commits={behind.branch.commits}
          />
        )}
        {behind.main && (
          <Commits
            side="base"
            title={detailsMain(behind.main.name, behind.main.count)}
            count={behind.main.count}
            commits={behind.main.commits}
          />
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-meta text-muted-foreground sm:flex-nowrap">
          <span className="min-w-0 flex-1">
            {said && (
              <>
                {said.warn && <span className="font-medium text-danger">{said.warn}</span>}
                <Said pieces={said.rest} />
              </>
            )}
          </span>
          {behind.main && (
            <Button variant="soft" size="24" onClick={go("update")}>
              {label.update}
            </Button>
          )}
          {behind.branch && (
            <Button variant="pri" size="24" disabled={busy} onClick={go(tip)}>
              {label[tip]}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Commits({
  side,
  title,
  count,
  commits,
}: {
  side: Side;
  title: ReactNode;
  count: number;
  commits: BehindCommit[];
}) {
  const more = count - commits.filter((c) => c.code).length;
  return (
    <div className="[&+&]:mt-3">
      <h4 className="mb-1 flex items-center gap-1.5 text-ui font-medium">
        <Dot side={side} />
        <span>{title}</span>
      </h4>
      <ul>
        {commits.map((c) => (
          <li
            key={c.sha}
            data-code={c.code || undefined}
            className="flex items-baseline gap-2.5 border-t py-1.5"
          >
            <span className="w-14 shrink-0 font-mono text-caption text-muted-foreground">
              {short(c.sha)}
            </span>
            <span className={cn("min-w-0 flex-1 truncate", !c.code && "text-muted-foreground")}>
              {c.subject}
            </span>
            <span className="shrink-0 rounded-sm bg-sunk px-1.5 text-caption text-muted-foreground ring-1 ring-border ring-inset">
              {c.code ? COMMIT_TAG.code : COMMIT_TAG.notes}
            </span>
          </li>
        ))}
        {more > 0 && <li className="border-t py-1.5 text-muted-foreground">{moreCommits(more)}</li>}
      </ul>
    </div>
  );
}
