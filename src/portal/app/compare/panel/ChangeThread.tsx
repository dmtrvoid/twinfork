// What was said on the open change, over the buttons that decide it: the person's comments and the agent's answers. The answer
// hands the change back: «Accept» and «Comment» stand under it. A comment not answered yet can be taken back here. One that was
// sent has its steps under it (agent-work.ts): what became of it, while the person waits here.
import { useMemo } from "react";
import { StepMark } from "@/components/work";
import { cn } from "@/lib/utils";
import type { Decision, Fragment } from "../../../../reasons/types.js";
import {
  answerOf,
  isAnswered,
  isLive,
  isOfNow,
  isQuestion,
  noteState,
} from "../../../../review/notes.js";
import type { BranchNote, NoteLines, Round } from "../../../../review/types.js";
import { COMMENT_STEPS, COMMENT_WORDS, linesName } from "../../../../text/comment-words.js";
import { PREPARE } from "../../../../text/prepare-words.js";
import { useCompare } from "../model";
import { NoteWithdraw } from "../review/NoteWithdraw";
import { clock, useStoppedAt } from "../review/state";
import { type CommentStep, stepsOf } from "./agent-work";
import { linesAt } from "./change-notes";

function Lines({
  n,
  pieces,
  round,
}: {
  n: NoteLines;
  pieces: readonly Fragment[];
  round: boolean;
}) {
  // Found by their text: not looked for again as the panel is drawn for something else.
  const { lines, moved } = useMemo(() => linesAt(n, pieces, round), [n, pieces, round]);
  return (
    <span
      data-said-lines
      data-moved={moved ? "" : undefined}
      title={moved ? n.first : n.file}
      className="mr-1 rounded bg-muted px-1.25 font-mono text-caption"
    >
      <span className={cn(moved && "text-muted-foreground line-through")}>
        {linesName(n.file, lines)}
      </span>
      {moved && <span className="text-muted-foreground"> · {COMMENT_WORDS.moved}</span>}
    </span>
  );
}

/** The decision a comment is on; one the agent tells no more is struck out, as lines that are gone. */
const OnDecision = ({ what, told }: { what: string; told: boolean }) => (
  <span
    data-said-decision
    data-moved={told ? undefined : ""}
    title={what}
    className="mb-0.5 flex w-fit max-w-full rounded bg-muted px-1.25 text-caption"
  >
    <span className={cn("truncate", !told && "text-muted-foreground line-through")}>{what}</span>
    {!told && (
      <span className="shrink-0 whitespace-pre text-muted-foreground">
        {" "}
        · {COMMENT_WORDS.moved}
      </span>
    )}
  </span>
);

const Who = ({ name }: { name: string }) => (
  <b className="mr-1 font-semibold text-muted-foreground">{name}</b>
);

/** It still asks something of the agent: not answered, or answered in words where work was asked. */
const stands = (n: BranchNote): boolean =>
  !isAnswered(n) || (noteState(n) === "answered" && !isQuestion(n));

function Steps({ steps }: { steps: readonly CommentStep[] }) {
  return (
    <ol
      aria-label={COMMENT_STEPS.label}
      data-comment-steps
      className="m-0 list-none rounded-md bg-sunk px-2 py-1 ring-1 ring-border ring-inset"
    >
      {steps.map((s) => (
        <li
          key={s.id}
          data-comment-step={s.id}
          data-state={s.state}
          aria-current={s.state === "now" ? "step" : undefined}
          className={cn(
            "flex items-center gap-2 py-0.75",
            s.state === "wait" && "text-muted-foreground",
            (s.state === "now" || s.state === "warn") && "font-semibold",
          )}
        >
          <StepMark state={s.state} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="sr-only">{PREPARE.said[s.state]} </span>
            {s.name}
          </span>
          {s.at && (
            <time dateTime={s.at} className="shrink-0 font-mono text-caption text-muted-foreground">
              {clock(s.at)}
            </time>
          )}
        </li>
      ))}
    </ol>
  );
}

/** What the agent said on it, in a line; null — it has said nothing yet, or no more than its steps say (`stepped`). */
function Answer({ n, now, stepped }: { n: BranchNote; now: boolean; stepped: boolean }) {
  const last = answerOf(n);
  if (last?.type === "taken" && !last.text && stepped) return null;
  // Taken, and a commit came with no answer to it: nobody can say it is worked on.
  const a = last?.type === "taken" && !last.text && !now ? undefined : last;
  if (!a && now) return null;
  return (
    <div data-said-answer={a?.type ?? "none"} className="whitespace-pre-wrap">
      <Who name={COMMENT_WORDS.agent} />
      {a?.text || (
        <span className="text-muted-foreground">
          {a ? COMMENT_WORDS[a.type] : COMMENT_WORDS.silent}
        </span>
      )}
    </div>
  );
}

export function ChangeThread({
  notes,
  pieces,
  decided,
  rounds,
}: {
  /** Those on the change and on its parts, oldest first. */
  notes: readonly BranchNote[];
  /** The pieces of the branch now. */
  pieces: readonly Fragment[];
  /** What the agent tells it settled in the change and in its parts now. */
  decided: readonly Decision[];
  rounds: readonly Round[];
}) {
  const { state } = useCompare();
  const stopped = useStoppedAt();
  const shown = notes.filter((n) => isLive(n) || (n.withdrawn?.sent && isOfNow(n, rounds)));
  if (!shown.length) return null;
  return (
    <div
      data-change-thread
      className="mt-2 flex max-h-60 flex-col gap-1.25 overflow-y-auto border-muted-foreground border-l-2 pl-2.25 text-meta"
    >
      {shown.map((n) => {
        const now = isOfNow(n, rounds);
        const steps = stepsOf(n, { rounds, turn: state.agent?.turn, pair: state.pair, stopped });
        return (
          <div key={n.id} data-said={n.id} className="flex flex-col gap-1.25">
            <div className="whitespace-pre-wrap">
              <Who name={COMMENT_WORDS.you} />
              {n.change?.part && (
                <span className="mr-1 text-muted-foreground">«{n.change.part}»</span>
              )}
              {n.change?.decision && (
                <OnDecision
                  what={n.change.decision.what}
                  told={decided.some((d) => d.what === n.change?.decision?.what)}
                />
              )}
              {n.change?.lines && (
                <Lines n={n.change.lines} pieces={pieces} round={n.round === rounds.at(-1)?.n} />
              )}
              <span className={cn(n.withdrawn && "text-muted-foreground line-through")}>
                {n.text}
              </span>{" "}
              {now && stands(n) && <NoteWithdraw note={n} />}
            </div>
            {steps && <Steps steps={steps} />}
            {!n.withdrawn && <Answer n={n} now={now} stepped={!!steps} />}
          </div>
        );
      })}
    </div>
  );
}
