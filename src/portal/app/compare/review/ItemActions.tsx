// The buttons of the selected item in its card : «✓ Accept A» the card's one primary, «✎ Comment C» soft, «? Question» quiet — or, accepted,
// «Undo accept». The word of «Comment» says where the agent stands («✎ Comment again» after «done», «✎ Reply»
// after «answered»); an item with a thread has no «? Question» (its thread is in the
// card). The agent's refusal is a red line under the row until the next press.
import { type ReactNode, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { isCriticalTest } from "../../../../basetests/types.js";
import { acceptCalls, type Call, unacceptCalls } from "../../../../compare/groups.js";
import { capOf } from "../../../../compare/keytable.js";
import type { DecisionKey } from "../../../../compare/protocol.js";
import { wordsGoTo } from "../../../../compare/rows.js";
import type { SayInput } from "../../../../review/types.js";
import { BASE_TESTS_WORDS } from "../../../../text/basetests-words.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { NO_CHANGE } from "../../../../text/no-change-words.js";
import { writeLabel } from "../../../../text/review-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { decides } from "../fresh-press";
import { press } from "../key-hint";
import { POINT_MS, useCanAccept, useCanDecide, useCompare } from "../model";
import { askCritical } from "../panel/critical-ask";
import { useSiteDecision } from "../panel/reason-mode";
import { playOne } from "../scenarios/runs";
import { HintAt, useHeldHere } from "./KeyHint";
import { POINTED } from "./pointed";
import { type About, attempt, lineOf, useRefusal } from "./refusal";
import { acceptedIn, hasConversation, type Mark, markIn, openIn, useReviewView } from "./state";
import { useUnseen } from "./unseen";

/**
 * `say` with a busy flag and the error as text, for the buttons that write to the review. `next`:
 * an accept goes on to the next item nobody has looked at (actions.accept). `about` — what the buttons are of (the item,
 * a group's members, a row of «Just accepted»): a key's refusal about one of them is said in the same line as the
 * buttons' own.
 */
export function useSay(...about: readonly About[]) {
  const { actions } = useCompare();
  const can = useCanDecide();
  // Neither version answers — every accept button is off (`canAccept`); `held` is its hint.
  const accepts = useCanAccept();
  const own = lineOf("press", useId());
  const error = useRefusal(own, ...about);
  const [busy, setBusy] = useState(false);
  const say = async (id: string, input: SayInput, next = false): Promise<boolean> => {
    setBusy(true);
    const taken = await attempt(own, () =>
      next && input.type === "accept" ? actions.accept(id) : actions.say(id, input),
    );
    setBusy(false);
    return taken;
  };
  return {
    say,
    error,
    busy,
    can,
    accepts,
    held: accepts ? undefined : PAUSED_ACCEPT_HINT,
  };
}

/**
 * A list of writes, one after another, stopping at the first the review refuses (its error is `error`) — «Accept
 * all», a group's rule and its exceptions. false — it stopped.
 */
export function useSayEach(...about: readonly About[]) {
  const { say, error, busy, can, accepts, held } = useSay(...about);
  const sayEach = async (calls: readonly Call[]): Promise<boolean> => {
    for (const c of calls) if (!(await say(c.uid, c.input))) return false;
    return true;
  };
  return { sayEach, error, busy, can, accepts, held };
}

/**
 * A group's members decided together — one place for what each button of a group
 * takes: «Accept» the open ones, «Undo» every accepted one, in any round. The card, the lens, the rail's tray, «Decide»'s
 * line and «Unlinked» say it through this; A — `acceptOpen` (decide.ts).
 */
export function useGroupSay(elements: readonly string[]) {
  const view = useReviewView();
  const { state } = useCompare();
  // Elements of one edit are one decision: a word goes to it once, however many of them are on screen.
  const members = [
    ...new Set(elements.map((uid) => wordsGoTo(state.review?.review, state.selection, uid))),
  ];
  // A on the group is said here too.
  const { sayEach, busy, error, can, accepts, held } = useSayEach(
    ...members.map((uid) => lineOf("item", uid)),
  );
  const open = openIn(view, members);
  const taken = acceptedIn(view, members);
  const accept = () => sayEach(acceptCalls(open));
  const undo = () => sayEach(unacceptCalls(taken));
  // Several elements, one edit: the buttons say one accept, not how many elements there are.
  const one = members.length === 1 && elements.length > 1;
  return { open, taken, one, accept, undo, sayEach, busy, error, can, accepts, held };
}

/**
 * A or C
 * pressed in a site's frame only points at the «✓ Accept» / «✎ Comment» of the selected item, or of the open change of a branch
 * told as reasons (state.decisionPoint) — the focus is never moved to a decision button by a page. The pointer goes with another
 * item or change under the panel and after
 * `POINT_MS`; a decision written or the composer opening takes it away in the store.
 */
export function useDecisionPoint() {
  const { state, actions } = useCompare();
  const point = state.decisionPoint;
  const item = state.selection?.uid ?? null;
  const change = useSiteDecision()?.id ?? null;
  useEffect(() => {
    if (point && point.item !== item && point.item !== change) actions.pointDecision(null);
  }, [point, item, change, actions]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each request (its `n`) has a time of its own
  useEffect(() => {
    if (!point) return;
    const timer = setTimeout(() => actions.pointDecision(null), POINT_MS);
    return () => clearTimeout(timer);
  }, [point?.n]);
}

/** The screen points at this button now (state.decisionPoint): the site's A or C for this item, or this change. */
export function usePointed(kind: DecisionKey, item: string | undefined): boolean {
  const point = useCompare().state.decisionPoint;
  return item !== undefined && point?.kind === kind && point.item === item;
}

/** The pointer's look: a dashed outline in the amber of the palette; no focus (review/pointed.ts). */
export { POINTED };

/**
 * «Accept» — or, once accepted, «Undo accept». `label` and `outline` for a task («Accept anyway», soft); `kbd`: the
 * key in quiet mono (hidden from the name, said by `aria-keyshortcuts`); `className`: the place's own (the bar's).
 * Every accept button has `data-decision="accept"`.
 */
export function AcceptButton({
  id,
  accepted,
  say,
  busy,
  label = "✓ Accept",
  outline = false,
  kbd = false,
  className,
}: {
  id: string;
  accepted: boolean;
  say: ReturnType<typeof useSay>["say"];
  busy: boolean;
  label?: string;
  outline?: boolean;
  kbd?: boolean;
  className?: string;
}) {
  const pointed = usePointed("accept", id);
  // The hint «Press A to accept» may stop this button's click once per branch (key-hint.ts); it stands under it.
  const anchor = useId();
  const held = useHeldHere(anchor);
  // A critical test item is not accepted by a press — «Accept critical…» opens its question (soft, not the main).
  const critical = useCompare().state.entries.some((e) => e.uid === id && isCriticalTest(e));
  // On an older commit no decision is made (older.tsx); the item's own thread still says what was.
  const canDecideNow = useCanDecide();
  // Neither version answers — «Accept» is off (an accepted item's «Undo accept» stays).
  const paused = !useCanAccept();
  // An edit nothing of which was on screen: the button says it is accepted without seeing it, and waits while its page comes.
  const unseen = useUnseen(id);
  const wait = unseen === "on-the-way" ? EDIT_WORDS.onTheWay : undefined;
  if (!canDecideNow) return null;
  if (accepted) {
    const undo = (
      <Button
        variant="soft"
        size="22"
        className={cn(className, pointed && POINTED)}
        disabled={busy}
        data-decision="accept"
        {...decides(`unaccept:${id}`)}
        data-pointed={pointed || undefined}
        onClick={() => void say(id, { type: "unaccept" })}
      >
        Undo accept
      </Button>
    );
    if (unseen !== "seen-since") return undo;
    return (
      <>
        <Button
          size="22"
          className={className}
          disabled={busy || paused}
          data-decision="accept-seen"
          {...decides(`accept-seen:${id}`)}
          aria-keyshortcuts={kbd ? capOf("accept") : undefined}
          onClick={() => void say(id, { type: "accept" }, true)}
        >
          {EDIT_WORDS.acceptSeen}
        </Button>
        {undo}
      </>
    );
  }
  if (critical) {
    return (
      <Button
        size="22"
        variant="soft"
        className={cn(className, pointed && POINTED)}
        disabled={busy || paused}
        title={paused ? PAUSED_ACCEPT_HINT : undefined}
        data-decision="accept"
        {...decides(`accept:${id}`)}
        data-pointed={pointed || undefined}
        aria-keyshortcuts={kbd ? capOf("accept") : undefined}
        onClick={() => askCritical(id)}
      >
        {BASE_TESTS_WORDS.acceptCritical}
        {kbd && (
          <Kbd variant="quiet" aria-hidden>
            {capOf("accept")}
          </Kbd>
        )}
      </Button>
    );
  }
  return (
    <HintAt anchor={anchor}>
      <Button
        size="22"
        // The brightest button of a card is never the one that accepts what nobody saw.
        variant={outline || unseen ? "soft" : "pri"}
        className={cn(className, (pointed || held) && POINTED)}
        disabled={busy || paused || !!wait}
        title={paused ? PAUSED_ACCEPT_HINT : wait}
        data-decision="accept"
        data-unseen={unseen ?? undefined}
        {...decides(`accept:${unseen ? "unseen:" : ""}${id}`)}
        data-pointed={pointed || undefined}
        aria-keyshortcuts={kbd ? capOf("accept") : undefined}
        // A click (not Enter on the focused button) counts toward the hint and may be the one it stops.
        onClick={(e) =>
          press("accept", anchor, () => void say(id, { type: "accept" }, true), e.detail > 0)
        }
      >
        {unseen ? EDIT_WORDS.acceptUnseen : label}
        {kbd && (
          <Kbd variant="quiet" aria-hidden>
            {capOf("accept")}
          </Kbd>
        )}
      </Button>
    </HintAt>
  );
}

/**
 * «Comment» (soft unless `primary`); `kbd`: the key in quiet mono (said by `aria-keyshortcuts`, not in the name);
 * `className`: the place's own; `item` — the item it comments, for the panel's pointer (the site's C). Every comment
 * button has `data-decision="remark"`.
 */
export function CommentButton({
  label = "✎ Comment",
  primary = false,
  kbd = false,
  onClick,
  className,
  item,
}: {
  label?: string;
  primary?: boolean;
  kbd?: boolean;
  onClick: () => void;
  className?: string;
  item?: string;
}) {
  const pointed = usePointed("remark", item);
  if (!useCanDecide()) return null;
  return (
    <Button
      size="22"
      variant={primary ? "pri" : "soft"}
      className={cn(className, pointed && POINTED)}
      data-decision="remark"
      {...decides(`remark:${item ?? ""}`)}
      data-pointed={pointed || undefined}
      aria-keyshortcuts={kbd ? capOf("remark") : undefined}
      onClick={onClick}
    >
      {label}
      {kbd && (
        <Kbd variant="quiet" aria-hidden>
          {capOf("remark")}
        </Kbd>
      )}
    </Button>
  );
}

/**
 * The first buttons of an item's row — one for its card, a task's card and the collapsed bar: «✓ Accept», then «✎ Comment», its word where the agent stands. `first` — what the place has to
 * offer before them (the way to an edit not on screen): the accept is soft beside it.
 * A task with nothing changed at its element puts «Comment» first and primary, the accept soft: the
 * one place of that rule. What else the row has goes after them (the caller's). The keys are the keys' table's.
 */
export function RowActions({
  id,
  mark,
  say,
  busy,
  nothing = false,
  accept,
  comment,
  first: before,
  onComment,
}: {
  id: string;
  mark: Mark;
  say: ReturnType<typeof useSay>["say"];
  busy: boolean;
  /** A task with nothing changed at its element. */
  nothing?: boolean;
  /** The place's own words: a task's. */
  accept?: string;
  comment?: string;
  first?: ReactNode;
  onComment: () => void;
}) {
  const accepted = mark.verdict === "accepted";
  const first = nothing && !accepted;
  // Keyed by the item: where one place shows the selected item's buttons (the collapsed bar, the
  // lens), another item gets new buttons — a focused «✓ Accept» never turns into another item's under the person's Enter.
  const acceptButton = (
    <AcceptButton
      key={`accept:${id}`}
      id={id}
      accepted={accepted}
      say={say}
      busy={busy}
      label={accept ?? "✓ Accept"}
      outline={nothing || !!before}
      kbd
    />
  );
  const commentButton = (
    <CommentButton
      key={`comment:${id}`}
      item={id}
      label={comment ?? writeLabel(mark.agent)}
      primary={first}
      kbd
      onClick={onComment}
    />
  );
  return (
    <>
      {before}
      {first ? [commentButton, acceptButton] : [acceptButton, commentButton]}
    </>
  );
}

/** «? Question»: the quiet one of the row. */
export function QuestionButton({ onClick }: { onClick: () => void }) {
  if (!useCanDecide()) return null;
  return (
    <Button size="22" variant="ghost" onClick={onClick}>
      ? Question
    </Button>
  );
}

/** The error line under a row of buttons. */
export function ActionError({ error }: { error: string | null }) {
  return error ? <p className="mt-1.5 text-meta font-medium text-danger">{error}</p> : null;
}

/** The row of a card's buttons (gap 5, 7 under what is above). */
export const ACTS = "mt-1.75 flex flex-wrap items-center gap-1.25";

/**
 * The buttons of an agent's scenario that gave no change —
 * ▶ Replay (plays it again in both versions), Object (a remark: it goes back to the agent), ✓ Accept.
 */
export function NoChangeActions({
  id,
  scenario,
  className,
}: {
  id: string;
  scenario: string;
  className?: string;
}) {
  const { actions } = useCompare();
  const view = useReviewView();
  const { say, error, busy } = useSay(lineOf("item", id));
  if (!view) return null;
  const item = view.byId.get(id);
  const accepted = markIn(view, id).verdict === "accepted";
  return (
    <div className={className} data-testid={`actions:${id}`}>
      <div className={ACTS}>
        <Button
          variant="soft"
          size="22"
          onClick={() => void playOne({ name: scenario }, "all", actions)}
        >
          {NO_CHANGE.replay}
        </Button>
        {!hasConversation(item) && (
          <CommentButton
            key={`comment:${id}`}
            item={id}
            label={NO_CHANGE.object}
            onClick={() => actions.comment(id)}
          />
        )}
        <AcceptButton key={id} id={id} accepted={accepted} say={say} busy={busy} />
      </div>
      <ActionError error={error} />
    </div>
  );
}

export function ItemActions({
  id,
  first,
  lens,
  more,
  className,
}: {
  id: string;
  /** Before «Accept»: the way to an edit that is not on screen. */
  first?: ReactNode;
  /**
   * «Lens Z» of a reworked item on screen — the card's ready button, that opens the lens of its own
   * element: the row knows nothing of the lens.
   */
  lens?: ReactNode;
  /** The item's own quiet link at the end of the row (a data item's «Details for the agent»). */
  more?: ReactNode;
  className?: string;
}) {
  const { actions } = useCompare();
  const view = useReviewView();
  const { say, error, busy } = useSay(lineOf("item", id));
  if (!view) return more ? <div className={cn(ACTS, className)}>{more}</div> : null;
  const item = view.byId.get(id);
  const mark = markIn(view, id);
  const accepted = mark.verdict === "accepted";
  return (
    <div className={className} data-testid={`actions:${id}`}>
      <div className={ACTS}>
        <RowActions
          id={id}
          mark={mark}
          say={say}
          busy={busy}
          first={first}
          onComment={() => actions.comment(id, { question: false })}
        />
        {!accepted && !hasConversation(item) && (
          <QuestionButton onClick={() => actions.comment(id, { question: true })} />
        )}
        {lens}
        {more}
      </div>
      <ActionError error={error} />
    </div>
  );
}
