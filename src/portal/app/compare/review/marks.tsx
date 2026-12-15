// The marks of the review: a state mark drawn by shape (colours already mean the kind of a change; blue is the agent's
// voice only) and the agent's word. The mark is
// the workspace's `ItemMark` (14 px) with the testid the chapters read, `mark:<kind>`; the agent's
// state is a word in the card's line, not a pill.
import { ItemMark, type ItemMarkState } from "@/components/work";
import { cn } from "@/lib/utils";
import type { AgentState } from "../../../../review/types.js";
import {
  AGENT_WORD,
  CHANGED_WORD,
  FIXED_WORD,
  MARK_WORD,
  RECHECK,
} from "../../../../text/review-words.js";
import type { Mark } from "./state";

const kindOf = (m: Mark): keyof typeof MARK_WORD =>
  m.verdict === "remark" && m.question ? "question" : m.verdict;

export const markWord = (m: Mark): string => MARK_WORD[kindOf(m)];

/** The mark in words — the mark's own name and the rail cell's: «accepted · not checked in round 2». */
export const markSaid = (m: Mark): string =>
  `${markWord(m)}${m.recheck ? ` · ${RECHECK.notChecked(m.recheck)}` : ""}`;

/**
 * The shape of a mark: dashed — not viewed, accepted and changed since, or fixed by the agent since the comment (open
 * again); filled ✓ — accepted; dashed ✓ — accepted in an earlier round, not checked in this one; outlined ✎ — remark;
 * outlined ? — question.
 */
export function shapeOf(m: Mark): ItemMarkState {
  if (m.verdict === "accepted") return m.recheck !== undefined ? "recheck" : "accepted";
  if (m.verdict === "remark") return m.question ? "question" : "remark";
  return "unseen";
}

/** The name the chapters read a mark by. */
export const markTestId = (m: Mark): string => `mark:${kindOf(m)}`;

/** The review's mark of an item; with `onClick` a button (it selects the item, whose card has the thread). */
export function StateMark({
  mark,
  label,
  onClick,
  className,
}: {
  mark: Mark;
  /** What it marks, for the accessible name: «Filter “Priority”: comment». */
  label: string;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <ItemMark
      state={shapeOf(mark)}
      label={`${label}: ${markSaid(mark)}`}
      onClick={onClick}
      className={className}
      data-testid={markTestId(mark)}
    />
  );
}

/**
 * Under an item accepted in an earlier round that this round has not seen: «not checked in round 2 · open <page> to check».
 */
export function RecheckNote({ mark, page }: { mark: Mark; page: string }) {
  if (mark.recheck === undefined) return null;
  return (
    <span className="mt-0.5 block text-meta text-muted-foreground" data-recheck-note={mark.recheck}>
      <span className="font-medium text-foreground">{RECHECK.notChecked(mark.recheck)}</span> ·{" "}
      {RECHECK.open} <code className="font-mono text-caption text-foreground">{page}</code>{" "}
      {RECHECK.toCheck}
    </span>
  );
}

/** Under an accepted item the next round saw as something else: the word and what was accepted. */
export function ChangedNote({ mark }: { mark: Mark }) {
  if (mark.verdict !== "changed") return null;
  return (
    <span className="mt-0.5 block text-meta text-muted-foreground">
      <span className="font-medium text-foreground">{CHANGED_WORD}</span>
      {mark.accepted?.was && (
        <span className="block">
          accepted in round {mark.accepted.round}: {mark.accepted.was}
        </span>
      )}
    </span>
  );
}

/**
 * «agent done», «agent answered» in the agent's colour; «waiting for agent», «agent working» quiet. `fixed` — the agent's
 * «done» on the person's comment (after a fix): «fixed · decide again», the person's to decide,
 * in the text's colour.
 */
export function AgentWord({
  state,
  fixed = false,
  className,
}: {
  state: AgentState;
  fixed?: boolean;
  className?: string;
}) {
  if (fixed)
    return (
      <span data-testid="fixed-word" className={cn("font-medium text-foreground", className)}>
        {FIXED_WORD}
      </span>
    );
  const voice = state === "done" || state === "answered";
  return (
    <span
      data-agent={state}
      data-testid={`agent:${state}`}
      className={cn(voice ? "text-agent-ink" : "text-muted-foreground", className)}
    >
      {AGENT_WORD[state]}
    </span>
  );
}
