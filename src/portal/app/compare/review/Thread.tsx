// The conversation about a review item, in its card: a line per word — the person's and the agent's with a
// rule on the left (the agent's in its colour), the grey lines of the review in the middle («agent took the comment ·
// 12:03», «you accepted: …», «acceptance undone»), then «Now» — whether the item still differs. An objection to an
// Effect has a thread of its own under its row of the cause's tree: `ObjectionThread`, with «Keep open» and
// «Withdraw objection» (the agent's answer does not withdraw it — the person does); it writes the withdrawal itself.

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DataEntry } from "../../../../compare/list.js";
import { BLIND_ACCEPT_NOTE } from "../../../../review/by-eye.js";
import { isQuestion } from "../../../../review/notes.js";
import { describeSubject, GONE } from "../../../../review/subject.js";
import {
  type Fix,
  fixOf,
  isTaskWords,
  objectionAt,
  sameEffect,
} from "../../../../review/thread.js";
import type { EffectRef, Message, ReviewItem } from "../../../../review/types.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { AGENT_DID, BRANCH_NOTES, FIX_ROUND, OBJECTION } from "../../../../text/review-words.js";
import { Change } from "../headline";
import { useCompare } from "../model";
import { ActionError, useSay } from "./ItemActions";
import { clock, itemThread, useReviewView } from "./state";

/** The item's thread as its card shows it: a task's own words (its remark of round 0) are its title, not a word said. */
const shown = (item: ReviewItem): Message[] =>
  itemThread(item).filter((m) => !(m.type === "remark" && isTaskWords(item, m)));

/**
 * The person said something about the item — a remark, a question: its card shows the thread, the agent's answers in
 * it. A task the agent marked done with nobody's word on it has its «agent done» in its line, not a thread.
 */
export const talks = (item: ReviewItem | undefined): boolean =>
  !!item && shown(item).some((m) => m.type === "remark");

/** A word of the person or of the agent: its head in small type, a rule on the left. */
export function Said({ agent, head, text }: { agent?: boolean; head: string; text: string }) {
  return (
    <div className={cn("border-l-2 pl-2", agent ? "border-agent" : "border-border")}>
      <div className={cn("text-meta", agent ? "text-agent-ink" : "text-muted-foreground")}>
        {head}
      </div>
      <div className="whitespace-pre-wrap">{text}</div>
    </div>
  );
}

/** A grey line of the review: «agent took the comment · 12:03». */
function Note({ words, at }: { words: string; at: string }) {
  const time = clock(at);
  return (
    <div className="text-center text-meta text-muted-foreground">
      {words}
      {time ? ` · ${time}` : ""}
    </div>
  );
}

function ItemMessage({ m }: { m: Message }) {
  // Exhaustive: a new type of message is a compile error here, not drawn as something else.
  switch (m.type) {
    case "remark":
      return (
        <Said
          head={`You · round ${m.round}${isQuestion(m) ? ` · ${BRANCH_NOTES.question}` : ""}`}
          text={m.text}
        />
      );
    case "taken":
      return <Note words="agent took the comment" at={m.at} />;
    case "done":
    case "answered":
      return (
        <Said agent head={`Agent · ${AGENT_DID[m.type]} · ${clock(m.at)}`} text={m.text ?? ""} />
      );
    case "accept":
      return (
        <Note
          words={
            m.note === BLIND_ACCEPT_NOTE
              ? `you accepted without viewing: ${m.note}`
              : m.seen === false
                ? `you ${EDIT_WORDS.acceptedUnseen}`
                : m.note
                  ? `you accepted: ${m.note}`
                  : m.was
                    ? `you accepted: ${m.was}`
                    : "you accepted"
          }
          at={m.at}
        />
      );
    case "unaccept":
      return <Note words="acceptance undone" at={m.at} />;
    case "objection":
    case "withdraw":
      // An objection and its withdrawal are the objection's thread (`itemThread` leaves them out).
      return null;
    default: {
      // A message of a newer version is kept but read by nobody (the version rule).
      const _newer: never = m;
      return null;
    }
  }
}

/** «Now · still differs: …» / «no longer differs». */
function Now({
  label = "Now",
  testId,
  children,
}: {
  /** The head: «Now», or a later round's «Round 1 → round 2». */
  label?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="rounded-md px-2 py-1.5 ring-1 ring-border ring-inset"
      data-now
      data-testid={testId}
    >
      <div className="text-caption text-muted-foreground uppercase">{label}</div>
      <div className="text-meta">{children}</div>
    </div>
  );
}

/**
 * The fix round: under a fixed item's thread — «Round 1 → round 2», what the item was when the person spoke (struck out), what it is
 * now; one that looks as it did says so. Only once the item was seen in a later round than the remark: before that its
 * subject is still the remark's round, and «now» would be a guess.
 */
function FixRounds({
  fix,
  item,
  now,
  gone,
}: {
  fix: Fix;
  item: ReviewItem;
  now: number;
  gone: boolean;
}) {
  const is = gone ? GONE : describeSubject(item.subject).acceptedAs;
  const was = fix.remark.was;
  const same = !gone && was !== undefined && was === is;
  return (
    <Now label={FIX_ROUND.rounds(fix.remark.round, now)} testId="fix-rounds">
      {was !== undefined && !same && (
        <span className="block text-muted-foreground line-through" data-was>
          {was}
        </span>
      )}
      <span className="block font-medium" data-is>
        {is}
        {same ? ` · ${FIX_ROUND.same}` : ""}
      </span>
    </Now>
  );
}

/**
 * The conversation about the item `id`: nothing when there is none (a plain item, or a thread of accepts only). The
 * card puts it under its head.
 */
export function Thread({ id, className }: { id: string; className?: string }) {
  const { state } = useCompare();
  const view = useReviewView();
  const item: ReviewItem | undefined = view?.byId.get(id);
  if (!item || !talks(item)) return null;
  const entry = state.entries.find((e) => e.uid === id);
  const gone = !!entry?.gone || item.gone !== undefined;
  const live = !!entry && "live" in entry && entry.live;
  const detail = describeSubject(item.subject).detail;
  const fix = fixOf(item);
  const round = view?.round ?? 1;
  return (
    <div className={cn("flex flex-col gap-1.75 text-ui", className)} data-testid="thread">
      {shown(item).map((m) => (
        <ItemMessage key={m.id} m={m} />
      ))}
      {fix && item.seenIn > fix.remark.round ? (
        <FixRounds fix={fix} item={item} now={round} gone={gone} />
      ) : (
        (live || gone) && <Now>{gone ? GONE : `still differs${detail ? `: ${detail}` : ""}`}</Now>
      )}
    </div>
  );
}

/**
 * «Now» of an objection: on the Effect's page, whether it still differs — still among the root's Effects (a folded
 * item: still in the list); null — not on its page, nothing to say.
 */
function nowOf(entry: DataEntry | undefined, effect: EffectRef, path: string, folded: boolean) {
  if (!entry?.live || effect.page !== path) return null;
  const still = folded || entry.root.echo.find((e) => sameEffect(e, effect));
  if (!still) return OBJECTION.gone(effect.label);
  const value = typeof still === "object" ? still.value : null;
  return value ? (
    <>
      {OBJECTION.still}: <Change pair={value} />
    </>
  ) : (
    OBJECTION.still
  );
}

/**
 * The thread of the open objection `effect` of the Root cause `id`: the person's claim and word, the agent's
 * answers, «Now», then «Withdraw objection» (the primary one) and «Keep open». It writes the withdrawal itself; `onDone` runs after either (the card folds the thread).
 */
export function ObjectionThread({
  id,
  effect: at,
  onDone,
  className,
}: {
  id: string;
  effect: Parameters<typeof objectionAt>[1];
  onDone?: () => void;
  className?: string;
}) {
  const { state } = useCompare();
  const view = useReviewView();
  const { say, error, busy } = useSay();
  const root = view?.byId.get(id);
  const open = root ? objectionAt(root, at) : undefined;
  if (!root || !open) return null;
  const effect = open.objection.effect;
  const live = state.entries.find((e) => e.uid === id);
  const entry = live?.kind === "data" ? live : undefined;
  const folded =
    !!effect.item && state.entries.some((e) => e.uid === effect.item && "live" in e && e.live);
  const now = nowOf(entry, effect, state.path, folded);
  const thread = root.thread.filter(
    (m) => m.id === open.objection.id || (m.from === "agent" && m.re === open.objection.id),
  );
  return (
    <div
      className={cn("flex flex-col gap-1.75 text-ui", className)}
      data-objection-thread
      data-testid="objection-thread"
    >
      {thread.map((m) =>
        m.type === "objection" ? (
          <Said
            key={m.id}
            head={`You · round ${m.round} · ${OBJECTION.said(effect.label)}`}
            text={m.text || OBJECTION.claim}
          />
        ) : m.type === "taken" ? (
          <Note key={m.id} words="agent took the objection" at={m.at} />
        ) : m.type === "done" || m.type === "answered" ? (
          <Said
            key={m.id}
            agent
            head={`Agent · ${AGENT_DID[m.type]} · ${clock(m.at)}`}
            text={m.text ?? ""}
          />
        ) : null,
      )}
      {now && <Now>{now}</Now>}
      <div className="flex gap-1.25">
        <Button
          variant="pri"
          size="22"
          disabled={busy}
          onClick={() =>
            void say(id, { type: "withdraw", re: open.objection.id }).then((ok) => ok && onDone?.())
          }
        >
          {OBJECTION.withdraw}
        </Button>
        <Button variant="soft" size="22" onClick={() => onDone?.()}>
          {OBJECTION.keep}
        </Button>
      </div>
      <ActionError error={error} />
    </div>
  );
}
