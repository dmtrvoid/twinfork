// A task in the list — what the person asked for, not a change: the pencil on the sunk level,
// no kind colour, no red. Its card: «Rename to “…”», «Task <n> · <element> · <tool> · agent done», what the comparison
// found at its element as a word (500, no box — «No change in markup · styles not compared»), and inside, on the sunk
// level, the changes found at it (`children`); selected, «Comment» / «Accept anyway» / «? Question».
// Clicking the head selects the task and, its page not on screen, opens that page.

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { TaskView } from "../../../../compare/tasks.js";
import { describeSubject, taskFound } from "../../../../review/subject.js";
import { TASK_TOOL, TASK_WORD } from "../../../../text/review-words.js";
import { ItemTile } from "../ItemTile";
import { useCompare } from "../model";
import { AcceptMark } from "../review/AcceptMark";
import { CardComposer } from "../review/Composer";
import { ACTS, ActionError, QuestionButton, RowActions, useSay } from "../review/ItemActions";
import { AgentWord } from "../review/marks";
import { lineOf } from "../review/refusal";
import { type Mark, useReviewView } from "../review/state";
import { Thread } from "../review/Thread";
import { Card, CardHead, type CardMode, Line, opens, SUB, taskWords } from "./RowParts";

/** No change at the task's element to point at — none in the markup, or the page not compared element by element. */
export const taskNothing = (t: TaskView): boolean => {
  const found = t.check === "linked" ? taskFound(t.task) : null;
  return found === "nothing" || found === "rewritten";
};

export function TaskRow({
  view: t,
  n,
  mark,
  selected,
  inner,
  review,
  mode,
  children,
}: {
  view: TaskView;
  /** «Task <n>»: its place among the review's tasks. */
  n: number;
  mark: Mark;
  /** The task itself is selected (its actions open). */
  selected: boolean;
  /** A change inside it is selected: the card is ringed, the change's own card opens inside. */
  inner?: boolean;
  review: boolean;
  /** Where it is drawn (`CardMode`): `aside` — the copy beside the list (P2), its own testids. */
  mode: CardMode;
  /** The changes at its element, on the sunk level. */
  children?: ReactNode;
}) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const task = t.task;
  const item = view?.byId.get(t.uid);
  const found = t.check === "linked" ? taskFound(task) : null;
  const label = describeSubject(task).title;
  const accepted = mark.verdict === "accepted";
  const select = () => actions.selectTask(t.uid);
  const aside = mode === "aside";
  return (
    <Card
      data-testid={aside ? "selected-task" : "task"}
      data-uid={t.uid}
      data-check={t.check}
      data-found={found ?? undefined}
      selected={selected || inner}
      done={accepted && !selected && !inner}
    >
      <CardHead
        tile={<ItemTile task />}
        title={taskWords(t, item)}
        muted={accepted}
        current={selected}
        testId={aside ? undefined : `task-select:${t.uid}`}
        onSelect={select}
        lines={
          <Line>
            {TASK_WORD.row(n, label, TASK_TOOL[task.source])}
            {mark.agent && (
              <>
                {" · "}
                <AgentWord state={mark.agent} fixed={mark.verdict === "fixed"} />
              </>
            )}
          </Line>
        }
        mark={
          review && (
            <AcceptMark
              id={t.uid}
              label={label}
              mark={mark}
              shown
              selected={selected}
              onSelect={select}
            />
          )
        }
      />
      {/* `contents`: no box of its own, the line inside lays out as before. */}
      <span
        className="contents"
        data-testid={aside ? undefined : `task-found:${t.check}:${found ?? "-"}`}
      >
        <Found
          view={t}
          found={found}
          agentDone={mark.agent === "done"}
          here={state.path === task.page.path}
        />
      </span>
      {item && (opens(mode) || !selected) && <Thread id={item.id} className="mt-1.75" />}
      {selected && opens(mode) && review && (
        // «Rewritten» as «nothing»: no change to point at — the agent is asked first.
        <>
          <TaskActions uid={t.uid} mark={mark} nothing={taskNothing(t)} />
          <CardComposer id={t.uid} />
        </>
      )}
      {children && <ul className={SUB}>{children}</ul>}
    </Card>
  );
}

/** What the comparison found at the element: nothing, no element, or not looked yet (changes are the children). */
function Found({
  view,
  found,
  agentDone,
  here,
}: {
  view: TaskView;
  found: ReturnType<typeof taskFound>;
  agentDone: boolean;
  here: boolean;
}) {
  const { actions } = useCompare();
  const line =
    "mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-meta text-muted-foreground";
  if (view.check !== "linked") {
    const path = view.task.page.path;
    return (
      <span className={line} data-task-state="unchecked">
        <span className="rounded-sm bg-sunk px-1.25 text-caption font-medium text-foreground">
          {TASK_WORD.unchecked}
        </span>
        {/* Looking for the element on the page in front: no way to go anywhere. */}
        {!(here && view.check === "locating") && (
          <Button size="22" variant="soft" onClick={() => actions.open(path)}>
            {TASK_WORD.open(path)}
          </Button>
        )}
      </span>
    );
  }
  if (found === "nothing" || found === "rewritten") {
    // What Twinfork compared — a word, not an answer: it does not claim there is no change (medium weight in the
    // text's ink, the agent's word after it).
    return (
      <span className={line} data-task-state={found}>
        <span className="font-medium text-foreground">{TASK_WORD[found]}</span>
        {agentDone && <span>{TASK_WORD.agentDone}</span>}
      </span>
    );
  }
  if (found === "not-found") {
    const css = view.task.target.css;
    return (
      <span className={line} data-task-state="not-found">
        <span className="font-medium text-foreground">{TASK_WORD.notFound}</span>
        {css && <code className="font-mono text-caption break-all">{css}</code>}
      </span>
    );
  }
  return null;
}

/**
 * The selected task's actions, as any item's: «Accept» and «Comment» — with no change at the element to point at
 * (none in the markup, or the page not compared element by element) the agent is likely wrong, so «Comment» comes
 * first and «Accept anyway» second — then «? Question», quiet.
 */
function TaskActions({ uid, mark, nothing }: { uid: string; mark: Mark; nothing: boolean }) {
  const { actions } = useCompare();
  const { say, error, busy } = useSay(lineOf("item", uid));
  const accepted = mark.verdict === "accepted";
  return (
    <div data-testid={`actions:${uid}`}>
      <div className={ACTS}>
        {/* «Comment» first when nothing changed at its element — the rule is the row's (`RowActions`). */}
        <RowActions
          id={uid}
          mark={mark}
          say={say}
          busy={busy}
          nothing={nothing}
          accept={nothing ? TASK_WORD.acceptAnyway : TASK_WORD.accept}
          comment={TASK_WORD.comment}
          onComment={() => actions.comment(uid, { question: false })}
        />
        {!accepted && (
          <QuestionButton key="question" onClick={() => actions.comment(uid, { question: true })} />
        )}
      </div>
      <ActionError error={error} />
    </div>
  );
}
