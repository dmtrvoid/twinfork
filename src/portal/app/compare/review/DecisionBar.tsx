// The decision about the branch: instead of the panel's foot, «Merge into
// main…» (the primary button, 600, once everything is accepted) and «⋯» with the rest — Summary, Environment status,
// Send back to agent, Discard branch… One menu of the decision for every place that
// has it: the panel head's «⋯», «Branch decision ▴» of the
// collapsed bottom bar and the review rail's cell (panel/Panel.tsx), the narrow window's «⋯» (NarrowChrome.tsx). A
// branch git will not delete (open in the main folder or in a worktree): «Discard branch…» is dimmed and the reason and
// what to do stand under the menu at once, without hovering.
// What the decision rests on is review/state.ts (`useDecision`) and `useNoDiscard` below; the dialogs are ReviewSheets.tsx.
import { MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { READ_ONLY_HINT } from "../../../../text/older-words.js";
import { DECISION, DISCARD_BLOCKED } from "../../../../text/review-words.js";
import { pathLabel } from "../../branches/format";
import { useBranch } from "../../branches/store";
import { usePairs } from "../../pairs/store";
import { navigate } from "../../router";
import { decides } from "../fresh-press";
import { canDecide, useCompare } from "../model";
import { isOver } from "./end-state";
import { useCount, useDecision } from "./state";
import { useUnshownOpen } from "./unshown-view";

/**
 * Why «Send back to agent» is off, for its tooltip (it stays off with only a recorded scenario and
 * no remark, and the button says why): on an older commit the review is read only, otherwise there is nothing to send.
 * undefined — it is on.
 */
export function useReturnWhy(): string | undefined {
  const { state } = useCompare();
  const d = useDecision();
  if (!d || d.canReturn) return undefined;
  return canDecide(state) ? DECISION.returnNothing : READ_ONLY_HINT;
}

/**
 * Why «Discard branch…» is off: the
 * branch is checked out — in the main checkout or in a worktree — and git will not delete it (src/review/merge.ts
 * discardRefusal). The reason and what frees the branch; null — «Discard branch…» is on. Here, not in review/state.ts:
 * it reads the branches' and the pairs' stores, which the node tests of state.ts cannot load.
 */
function useNoDiscard(): string | null {
  const { state } = useCompare();
  const { root } = usePairs().meta;
  const open = useBranch(state.view?.branch ?? "")?.checkout;
  if (!open) return null;
  return open.kind === "main"
    ? DISCARD_BLOCKED.main
    : DISCARD_BLOCKED.worktree(pathLabel(open.path, root));
}

/**
 * The items of the decision, in one order everywhere: Summary · Environment status · Send
 * back to agent · Merge into main… · — · Discard branch…, the reason under it when it is off. `merge` — false where
 * «Merge into main…» is a button beside the menu (the panel's head); `status` — false where the menu around already
 * has «Environment status»; `send` — false where the sending is a button (ToldDecision.tsx) (the narrow window's «⋯», whose canvas items have it).
 * A finished review (`isOver`) has no merge anywhere: git would refuse it, and the end card says what it came to.
 */
export function DecisionItems({
  merge = true,
  send = true,
  status = true,
}: {
  merge?: boolean;
  send?: boolean;
  status?: boolean;
}) {
  const { state, actions } = useCompare();
  const d = useDecision();
  const returnWhy = useReturnWhy();
  const noDiscard = useNoDiscard();
  const hash = state.view?.hash;
  return (
    <>
      <DropdownMenuItem
        title={DECISION.summaryHint}
        onSelect={() => actions.setSheet({ kind: "summary" })}
      >
        {DECISION.summary}
      </DropdownMenuItem>
      {status && hash && (
        <DropdownMenuItem onSelect={() => navigate(`/pair/${hash}`)}>
          {DECISION.status}
        </DropdownMenuItem>
      )}
      {send && (
        <DropdownMenuItem
          disabled={!d?.canReturn}
          title={returnWhy}
          onSelect={() => actions.setSheet({ kind: "return" })}
        >
          {DECISION.return}
        </DropdownMenuItem>
      )}
      {merge && !isOver(state.pair?.liveness) && (
        <DropdownMenuItem
          disabled={!canDecide(state)}
          onSelect={() => actions.setSheet({ kind: "merge" })}
        >
          {DECISION.merge}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="text-danger focus:text-danger"
        disabled={!!noDiscard}
        onSelect={() => actions.setSheet({ kind: "discard" })}
      >
        {DECISION.discard}
      </DropdownMenuItem>
      {noDiscard && (
        <p
          className="max-w-60 px-2.25 pt-0.5 pb-1.5 text-meta break-words text-muted-foreground"
          data-testid="discard-blocked"
        >
          {noDiscard}
        </p>
      )}
    </>
  );
}

/**
 * The menu of the decision behind a trigger of the caller's (`children`, a button: «⋯», «Branch decision ▴», the
 * rail's cell). `merge`, `status` — as `DecisionItems`.
 */
export function DecisionMenu({
  children,
  merge,
  send,
  status,
  side,
  align = "end",
}: {
  children: ReactNode;
  merge?: boolean;
  send?: boolean;
  status?: boolean;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={side}>
        <DecisionItems merge={merge} send={send} status={status} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The decision in the panel's head: «⋯» with the rest, then «Merge into main…» — primary and 600 once the branch is
 * ready to merge (`Count.ready`), soft before. `data-ready` says which, for whoever reads the screen. Of a branch told as changes
 * only «⋯»: the merge stands under the count, by the sending (ToldDecision.tsx). Of a finished review only «⋯» too.
 */
export function DecisionBar({ className }: { className?: string }) {
  const { state, actions } = useCompare();
  const d = useDecision();
  // A hook, so before the early return below (the bar drew before the review came: more hooks than the render before).
  const unshownOpen = useUnshownOpen().files;
  const { told } = useCount();
  if (!d) return null;
  const main = d.ready;
  // Lines no item shows wait for a look — «Merge into main…» is not the main button
  // then, it is dim; the card's «✓ Looked, accept» is the most visible one.
  const dim = unshownOpen > 0;
  return (
    <div className={cn("flex shrink-0 items-center gap-1", className)}>
      <DecisionMenu merge={false} send={!told}>
        <Button variant="ghost" size="icon-22" aria-label={DECISION.menu} title={DECISION.menu}>
          <MoreHorizontal />
        </Button>
      </DecisionMenu>
      {!told && !isOver(state.pair?.liveness) && (
        <Button
          // After a merge refused on a conflict «Send back to agent» is the primary one.
          variant={main ? "pri" : "soft"}
          size="22"
          className={cn("shrink-0", main && "font-semibold", dim && "opacity-55")}
          data-ready={d.ready}
          data-main={main}
          data-testid="merge"
          {...decides("merge")}
          // A merge takes the latest commit's review — not from an older commit.
          disabled={!canDecide(state)}
          title={canDecide(state) ? undefined : READ_ONLY_HINT}
          onClick={() => actions.setSheet({ kind: "merge" })}
        >
          {DECISION.merge}
        </Button>
      )}
    </div>
  );
}
