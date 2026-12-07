// «pick a commit of the branch». The pill with
// the commit the branch version is on — in the panel's head and in the narrow window's line — opens the branch's
// commits; an older one restarts the branch version on it (`actions.hold`) and the pair holds it (`Pair.older`): the
// line «Older commit … · To latest» over the canvas, the review read only (the keeper refuses a decision, the buttons
// of a decision are not drawn — `useOlder`). The tip, or «To latest», lets go.
import { Check, GitCommitHorizontal, History, Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  aheadTail,
  commitSub,
  olderLine,
  olderShort,
  PICKER,
  READ_ONLY,
  short,
  toLatest,
} from "../../../text/older-words.js";
import type { BranchCommit, BranchCommits } from "../../../types.js";
import { ActionError, attempt } from "../pairs/action-errors";
import { navigate } from "../router";
import { Said } from "./Banners";
import { useCompare } from "./model";

/** The older commit the branch version stands on; null — it follows the tip. */
function useOlder(): string | null {
  const { state } = useCompare();
  return state.pair?.older ?? null;
}

/** The round whose branch commit `sha` is (`ReviewFile.rounds`, the last of them); null — none was. */
function useRoundOf(): (sha: string) => number | null {
  const { state } = useCompare();
  const rounds = state.review?.review.rounds;
  const of = useMemo(() => new Map((rounds ?? []).map((r) => [r.branch, r.n])), [rounds]);
  return (sha) => of.get(sha) ?? null;
}

type Loaded = { commits: BranchCommits } | { error: string } | null;

/** The branch's commits, read while `on` and again when the branch version moves. */
export function useBranchCommits(on: boolean): Loaded {
  const { state, actions } = useCompare();
  const at = state.pair?.sides.branch.sha;
  const tip = state.pair?.behind?.branch?.tip;
  const [loaded, setLoaded] = useState<Loaded>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when the version or the tip moves
  useEffect(() => {
    if (!on) return;
    let live = true;
    actions.commits().then(
      (commits) => live && setLoaded({ commits }),
      (e: unknown) => live && setLoaded({ error: (e as Error).message }),
    );
    return () => {
      live = false;
    };
  }, [on, at, tip]);
  return loaded;
}

/** A move of the branch version: to `sha`, or to the tip (null). The limit of live reviews — the status screen decides. */
function useMove(scope: string) {
  const { state, actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const move = async (sha: string | null) => {
    setBusy(true);
    await attempt(scope, PICKER.moveFailed, async () => {
      if ((await actions.hold(sha)).state === "limit") navigate(`/pair/${state.view?.hash ?? ""}`);
    });
    setBusy(false);
  };
  return { move, busy };
}

/** The pill's own layout; the narrow window's chip passes its own (`className`). */
const PILL = "inline-flex h-5.5 shrink-0 items-center gap-1 px-2";

/**
 * The commit pill: the short commit of the branch version (amber on an older commit) and the list of the branch's commits.
 * `className` — another layout (the narrow window's chip), `children` — what it says there; the pill by default.
 */
export function CommitPicker({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const older = useOlder();
  const at = state.pair?.sides.branch.sha ?? state.view?.sides.branch.sha ?? "";
  const loaded = useBranchCommits(open);
  const roundOf = useRoundOf();
  const scope = `hold:${state.view?.hash ?? ""}`;
  const { move, busy } = useMove(scope);
  if (!at) return null;
  const pick = (c: BranchCommit, tip: string) => {
    setOpen(false);
    if (c.sha !== at) void move(c.sha === tip ? null : c.sha);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="commit-pill"
          data-older={older ? "" : undefined}
          aria-label={PICKER.label}
          title={PICKER.label}
          className={cn(
            "rounded-full font-mono text-caption ring-1 ring-inset",
            older
              ? "bg-kind-changed-soft text-kind-changed-ink ring-kind-changed"
              : "bg-sunk text-muted-foreground ring-border hover:text-foreground",
            className ?? PILL,
          )}
        >
          {children ?? (
            <>
              {busy ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                // The icon is the first to go from a tight head row (panel/Panel.tsx, its `@container`).
                <GitCommitHorizontal className="size-3.25 @max-[339px]:hidden" aria-hidden />
              )}
              {short(at)}
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        data-testid="commit-list"
        align="end"
        className="w-[min(430px,calc(100vw-24px))] p-1.5 text-ui"
      >
        <div className="border-b px-2 pt-1 pb-2">
          <div className="font-medium">{PICKER.heading(state.view?.branch ?? "")}</div>
          {loaded && "commits" in loaded && (
            <div className="text-meta text-muted-foreground">
              {PICKER.against(loaded.commits.main)}
            </div>
          )}
        </div>
        {!loaded && <p className="px-2 py-3 text-muted-foreground">{PICKER.loading}</p>}
        {loaded && "error" in loaded && (
          <p className="px-2 py-3 text-danger">{PICKER.failed(loaded.error)}</p>
        )}
        {loaded && "commits" in loaded && (
          <ul className="max-h-[min(420px,60vh)] overflow-y-auto py-1">
            {loaded.commits.commits.map((c) => (
              <CommitRow
                key={c.sha}
                commit={c}
                current={c.sha === at}
                latest={c.sha === loaded.commits.tip}
                round={roundOf(c.sha)}
                onPick={() => pick(c, loaded.commits.tip)}
              />
            ))}
          </ul>
        )}
        <p className="border-t px-2 pt-2 pb-1 text-meta text-muted-foreground">{PICKER.foot}</p>
      </PopoverContent>
    </Popover>
  );
}

function CommitRow({
  commit: c,
  current,
  latest,
  round,
  onPick,
}: {
  commit: BranchCommit;
  current: boolean;
  latest: boolean;
  round: number | null;
  onPick: () => void;
}) {
  // A commit of only `.twinfork/` shows what the commit below it shows: nothing to go to (the tip is always one).
  const notes = !c.code && !latest;
  return (
    <li>
      <button
        type="button"
        data-commit={c.sha}
        data-current={current ? "" : undefined}
        disabled={notes}
        onClick={onPick}
        className={cn(
          "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left",
          current ? "bg-sunk" : "hover:bg-accent",
          notes && "opacity-45",
        )}
      >
        <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center">
          {current && <Check className="size-3.5 text-side-branch" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5">
            <span className="shrink-0 font-mono text-caption text-muted-foreground">
              {short(c.sha)}
            </span>
            <span className="min-w-0 truncate">{c.subject}</span>
            {round && (
              <span className="shrink-0 rounded bg-side-branch/20 px-1.5 text-meta">
                {PICKER.round(round)}
              </span>
            )}
            {latest && (
              <span className="shrink-0 rounded bg-foreground px-1.5 text-meta text-background">
                {PICKER.latest}
              </span>
            )}
          </span>
          <span className="block text-meta text-muted-foreground">
            {notes ? PICKER.notesOnly : commitSub(c.author, timeOf(c.at))}
          </span>
        </span>
      </button>
    </li>
  );
}

/** «14:05» today, «12 Nov 14:05» before. */
function timeOf(at: number): string {
  const d = new Date(at);
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? hm
    : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${hm}`;
}

/** The line over the canvas while the branch version is on an older commit: what it is, and «To latest». */
export function OlderLine({ compact = false }: { compact?: boolean }) {
  const { state } = useCompare();
  const older = useOlder();
  const loaded = useBranchCommits(older !== null);
  const roundOf = useRoundOf();
  const scope = `older:${state.view?.hash ?? ""}`;
  const { move, busy } = useMove(scope);
  if (!older || state.status !== "ready") return null;
  const list = loaded && "commits" in loaded ? loaded.commits : null;
  const subject = list?.commits.find((c) => c.sha === older)?.subject ?? "";
  // How far the tip is: the code the pair has not followed (`Pair.behind`, the merge guard's own count).
  const ahead = state.pair?.behind?.branch?.count ?? 0;
  const tip = state.pair?.behind?.branch?.tip ?? list?.tip ?? null;
  const round = roundOf(older);
  return (
    <>
      <div
        data-testid="older"
        data-older={older}
        className={cn(
          "flex shrink-0 items-center gap-2 overflow-hidden border-b border-kind-changed/50 bg-kind-changed-soft pr-1.5 pl-2.5 text-ui text-kind-changed-ink",
          compact ? "min-h-11 py-1 pl-2" : "h-8",
        )}
      >
        <History className="size-3.5 shrink-0" aria-hidden />
        {compact ? (
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate font-medium">{olderShort(older, round)}</span>
            {ahead > 0 && <span className="block truncate opacity-80">{aheadTail(ahead)}</span>}
          </span>
        ) : (
          <>
            <span className="min-w-0 truncate font-medium">
              <Said pieces={olderLine(older, subject, round)} />
            </span>
            {ahead > 0 && <span className="shrink-0 opacity-80">· {aheadTail(ahead)}</span>}
            <span className="min-w-1 flex-1" />
          </>
        )}
        <Button size="22" variant="pri" disabled={busy} onClick={() => void move(null)}>
          {busy && <Loader2 className="animate-spin" />}
          {toLatest(compact ? null : tip)}
        </Button>
      </div>
      <ActionError scope={scope} className="shrink-0 rounded-none border-b px-2.5 py-1" />
    </>
  );
}

/** In the composer's place on an older commit (`canDecide`): the review is read only. */
export function ReadOnlyNote({ className }: { className?: string }) {
  return (
    <p
      data-testid="read-only"
      className={cn(
        "rounded-md bg-kind-changed-soft px-2.5 py-2 text-meta text-kind-changed-ink ring-1 ring-kind-changed/40 ring-inset",
        className,
      )}
    >
      {READ_ONLY}
    </p>
  );
}
