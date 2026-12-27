// The decisions about the whole branch, in the person's words — send it back to the agent (each item with the person's last
// word on it), merge it into main (what is still open when not all is accepted; a conflict explained, its files
// folded), throw it away. No git commands and no review files on the surface; a refusal from the keeper is already a
// sentence for the person and is shown as is — the only red of the dialog. After a merge or a discard — the way on.
// The containers (a dialog in the middle, a sheet in the narrow window) are ReviewSheets.tsx.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { WakeState } from "../../../../adapters/types.js";
import { neitherAnswers } from "../../../../compare/answering.js";
import { acceptedWords } from "../../../../review/commit-words.js";
import { isQuestion } from "../../../../review/notes.js";
import { CHANGED_WORD } from "../../../../review/signature.js";
import { acceptedIn, commentsIn } from "../../../../review/start-over.js";
import { isEntry } from "../../../../review/subject.js";
import { owed, unanswered, verdictOf } from "../../../../review/thread.js";
import {
  type DiscardResult,
  type KeptFolder,
  type MergeResult,
  mergeRefusalOf,
  type ReviewItem,
  type Switched,
  type ToldStanding,
} from "../../../../review/types.js";
import { BRANCH_UID } from "../../../../review/uid.js";
import { checkedByTick, rowsIn, unshownFilesOf } from "../../../../review/unshown-rows.js";
import { shellQuote } from "../../../../shell.js";
import { updateAsked } from "../../../../text/behind-words.js";
import { COMMENT_WORDS, noteAbout } from "../../../../text/comment-words.js";
import { HOLD_WORDS, untoldPieces } from "../../../../text/hold-words.js";
import { counted } from "../../../../text/labels.js";
import { LEFT, MERGE, type NotDone } from "../../../../text/pile-words.js";
import {
  AGENT_WORD,
  ASKED,
  BRANCH_NOTES,
  DECISION,
  DISCARD_WORD,
  END,
  FIXED_WORD,
  FOLDER,
  MARK_WORD,
  MERGE_BLOCK,
  MERGE_LINE,
  OBJECTION,
  RECHECK,
  RETURN_LIST,
  resultCommitted,
  STANDS_ON,
  START_OVER,
  TOLD_COUNT,
  UNSAVED_SEND,
  WAKE,
  wholeCommand,
} from "../../../../text/review-words.js";
import { PAUSED_MERGE_TITLE, pausedMergeReason } from "../../../../text/unavailable-words.js";
import { UNSHOWN } from "../../../../text/unshown-words.js";
import { type AgentStart, followsStopped, type Pair, seededPoint } from "../../../../types.js";
import { usePairs } from "../../pairs/store";
import { navigate } from "../../router";
import { WakeText } from "../../WakeText";
import { decides } from "../fresh-press";
import { headline } from "../headline";
import { ItemTile } from "../ItemTile";
import { canDecide, useCompare } from "../model";
import { pausedSubject } from "../panel/noteWords";
import { useChangesAccepted, useShownChanges } from "../panel/reason-mode";
import { MergeUnshown } from "../panel/Unshown";
import { useLayer } from "../scenarios/runs";
import { BringBack } from "./BringBack";
import { commentOn } from "./comment-on";
import { hereOf } from "./comment-subject";
import { DecisionActions, DecisionTitle } from "./DecisionShell";
import { isFix, remarkInput, unsavedOf, useDraft } from "./draft";
import { useGoToLeft } from "./left";
import { MergeLeft } from "./MergeLeft";
import { MergeUncommitted } from "./MergeUncommitted";
import { CheckedTick, NoAnswers, UnprovenPlaces } from "./MergeUnproven";
import type { MergeBlock } from "./merge-block";
import { groupsOfEdits, groupsOfTold, notDoneOf } from "./merge-groups";
import { type MergeLine, mergeLines } from "./merge-lines";
import { isHeld } from "./merge-standing";
import { mergeTitle, readyLine } from "./merge-words";
import { PathList } from "./PathList";
import {
  type BranchNote,
  commentsToSend,
  heldBy,
  notesOfBranch,
  returnScopeCounts,
  toRework,
  unseenFiles,
  useCount,
  useDecision,
  useMergeBlock,
  useNotTaken,
  useReviewView,
} from "./state";
import { ToldOutgoing, ToldWaiting } from "./ToldRows";

const sha7 = (s: string) => s.slice(0, 7);
const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const files = (n: number) => counted(n, "file", "files");

/**
 * An item as one line: «before → after» or its label; a file by its name, the path on hover; a task by its target's
 * label.
 */
function ItemName({ item }: { item: ReviewItem }) {
  const s = item.subject;
  if (s.kind === "file") return <span title={s.path}>{baseName(s.path)}</span>;
  if (!isEntry(s)) return <>{s.label}</>;
  return <>{headline(s).main}</>;
}

/** `ItemName` in quotes; a name that quotes the screen's words («“Save” added») has its own. */
const Quoted = ({ item }: { item: ReviewItem }) =>
  item.subject.label.includes("“") ? (
    <ItemName item={item} />
  ) : (
    <>
      “<ItemName item={item} />”
    </>
  );

const CountChip = ({ id, word, n }: { id: string; word: string; n: number }) => (
  <span
    className="inline-flex h-5.5 items-center gap-1.25 rounded-full bg-sunk px-2 text-ui"
    data-count={id}
    data-testid={`count:${id}`}
  >
    {word} <span className="text-muted-foreground tabular-nums">{n}</span>
  </span>
);

/** «To fix 1 · Questions 1 · Objections 1 · Accepted 0 · Files without an item 1». */
function Counts({
  redo,
  questions,
  objections,
  accepted,
  unseen,
  branch,
  changes,
  withdrawn,
}: {
  redo: number;
  questions: number;
  objections: number;
  accepted: number;
  unseen: number;
  /** The notes to the whole branch of this round. */
  branch: number;
  /** Those on its changes. */
  changes: number;
  /** Notes the agent has that the person took back. */
  withdrawn: number;
}) {
  const chip = (key: string, word: string, n: number) => <CountChip id={key} word={word} n={n} />;
  return (
    <div className="flex flex-wrap gap-1.25">
      {chip("redo", "To fix", redo)}
      {chip("questions", "Questions", questions)}
      {objections > 0 && chip("objections", "Objections", objections)}
      {changes > 0 && chip("changes", COMMENT_WORDS.onChanges, changes)}
      {branch > 0 && chip("branch", BRANCH_NOTES.title, branch)}
      {withdrawn > 0 && chip("withdrawn", BRANCH_NOTES.withdrawnCount, withdrawn)}
      {chip("accepted", "Accepted", accepted)}
      {unseen > 0 && chip("files", "Files without an item", unseen)}
    </div>
  );
}

/** «To fix 1 · Questions 1 · Accepted 7 · Not decided 1» — of a branch told as changes. */
function ToldCounts({
  comments,
  questions,
  objections,
  told,
  withdrawn,
}: {
  comments: number;
  questions: number;
  objections: number;
  told: ToldStanding;
  withdrawn: number;
}) {
  return (
    <div className="flex flex-wrap gap-1.25">
      <CountChip id="redo" word="To fix" n={comments} />
      {questions > 0 && <CountChip id="questions" word="Questions" n={questions} />}
      {objections > 0 && <CountChip id="objections" word="Objections" n={objections} />}
      {withdrawn > 0 && (
        <CountChip id="withdrawn" word={BRANCH_NOTES.withdrawnCount} n={withdrawn} />
      )}
      <CountChip id="accepted" word="Accepted" n={told.accepted.length} />
      {told.open.length > 0 && <CountChip id="open" word="Not decided" n={told.open.length} />}
    </div>
  );
}

/** One item of what goes back: its head always; opened, the whole comment — and for a lens element only the changes commented. */
function Outgoing1({
  item,
  open,
  onToggle,
}: {
  item: ReviewItem;
  open: boolean;
  onToggle: () => void;
}) {
  const { remark, objections } = owed(item);
  const on = commentOn(item);
  const [others, setOthers] = useState(false);
  const total = (on?.part ? 1 : 0) + (on?.others.length ?? 0);
  return (
    <div className="rounded-lg border px-2 py-1.5 text-ui" data-testid={`outgoing:${item.id}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center gap-2 text-left"
      >
        <span aria-hidden className="w-3 shrink-0 text-muted-foreground">
          {open ? "▾" : "▸"}
        </span>
        {isEntry(item.subject) && <ItemTile kind={item.subject.kind} />}
        {item.subject.kind === "task" && <ItemTile task />}
        <span className="min-w-0 flex-1 truncate font-medium">
          <ItemName item={item} />
        </span>
        <span className="shrink-0 text-meta text-muted-foreground">
          {on?.part
            ? RETURN_LIST.inside(total, on.question ? "question" : "comment")
            : remark
              ? isQuestion(remark)
                ? "question"
                : "comment"
              : OBJECTION.count(objections.length)}
        </span>
      </button>
      {remark?.text && !open && (
        <div className="mt-0.75 line-clamp-2 pl-5">
          <span className="text-muted-foreground">You: </span>
          {on?.text ?? remark.text}
        </div>
      )}
      {remark && isQuestion(remark) && (
        <div className="mt-0.75 pl-5">
          <AskedLine on={item.id} remark={remark} />
        </div>
      )}
      {open && (
        <div className="mt-1 flex flex-col gap-1 pl-5" data-testid={`outgoing-body:${item.id}`}>
          {on?.part ? (
            <div className="border-l-2 border-ring pl-2.5" data-testid="outgoing-change">
              <div className="flex items-center gap-1.5 font-medium">
                <span className="grid size-4 shrink-0 place-items-center rounded-full bg-ring text-caption text-white">
                  {on.n}
                </span>
                {on.part.label}
              </div>
              <div className="mt-0.75 whitespace-pre-wrap">
                <span className="text-muted-foreground">You: </span>
                {on.text}
              </div>
            </div>
          ) : (
            remark?.text && (
              <div className="whitespace-pre-wrap">
                <span className="text-muted-foreground">You: </span>
                {remark.text}
              </div>
            )
          )}
          {on && on.others.length > 0 && (
            <div className="text-meta text-muted-foreground" data-testid="outgoing-others">
              <button
                type="button"
                className="cursor-pointer underline decoration-border underline-offset-3"
                onClick={() => setOthers((o) => !o)}
              >
                {others ? RETURN_LIST.hideOthers : RETURN_LIST.others(on.others.length)}
              </button>
              {others && (
                <ul className="m-0 mt-0.75 list-none p-0">
                  {on.others.map((p) => (
                    <li key={p.id} className="truncate">
                      {p.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {objections.map(({ objection: o }) => (
            <div key={o.id} className="whitespace-pre-wrap" data-outgoing-objection>
              <span className="text-muted-foreground">{OBJECTION.tag} · </span>“{o.effect.label}”{" "}
              {OBJECTION.claim}
              {o.text ? `: ${o.text}` : ""}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * «Sent as a question — the agent will answer, not change code · Make it a fix»: a comment that ends in «?»
 * goes back as a question; the sheet says so before the sending, and one press makes it a fix (the saved remark is
 * changed in place). `on` — the item it is on, or the whole branch.
 */
function AskedLine({ on, remark }: { on: string; remark: { id: string; text: string } }) {
  const { actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const makeFix = async () => {
    setBusy(true);
    setError(null);
    try {
      await actions.say(on, { type: "remark", text: remark.text, fix: true, re: remark.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="block text-meta text-muted-foreground" data-testid="asked-line">
      {ASKED.sentAs}
      {" · "}
      <button
        type="button"
        disabled={busy}
        data-testid="make-fix"
        className="cursor-pointer underline decoration-border underline-offset-3"
        onClick={() => void makeFix()}
      >
        {ASKED.makeFix}
      </button>
      {error && <span className="block font-semibold text-danger">{error}</span>}
    </span>
  );
}

/** The comments of no item that go back: on the changes of the branch, each by its change; on the branch as a whole. */
function Notes({
  id,
  title,
  notes,
  numbers,
}: {
  id: string;
  title: string;
  notes: readonly BranchNote[];
  /** The numbers the changes have in the list, by their names. */
  numbers?: ReadonlyMap<string, number>;
}) {
  if (!notes.length) return null;
  return (
    <div className="rounded-lg border px-2 py-1.5 text-ui" data-testid={id}>
      <div className="font-medium">{title}</div>
      {notes.map((n) => (
        <p key={n.id} className="mt-0.5 text-muted-foreground" data-testid="outgoing-note">
          {n.change && (
            <span className="text-foreground">
              {numbers?.has(n.change.name) && `${numbers.get(n.change.name)} · `}
              {noteAbout(n.change)}:{" "}
            </span>
          )}
          {n.question && <span className="font-medium">{BRANCH_NOTES.question} · </span>}
          {n.text}
          {n.question && (
            <span className="mt-0.5 block font-normal">
              <AskedLine on={BRANCH_UID} remark={n} />
            </span>
          )}
        </p>
      ))}
    </div>
  );
}

/** What goes back: each item to redo or to answer, with the person's last word on it, every one opening to the whole of it. */
/** `notes`: the comments on the whole branch that go too — counted with the comments, shown in their own block below. */
function Outgoing({
  items,
  accepted,
  notes,
}: {
  items: ReviewItem[];
  accepted: ReviewItem[];
  notes: number;
}) {
  const [scope, setScope] = useState<"comments" | "all">("comments");
  // The first one is open: the most often there is one or two comments, and they are what the person came to read.
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    items[0] ? { [items[0].id]: true } : {},
  );
  const setAll = (v: boolean) => setOpen(Object.fromEntries(items.map((i) => [i.id, v])));
  const counts = returnScopeCounts(items.length, notes, accepted.length);
  const seg = (key: "comments" | "all", word: string, n: number) => (
    <button
      type="button"
      aria-pressed={scope === key}
      data-testid={`scope:${key}`}
      onClick={() => setScope(key)}
      className={`cursor-pointer rounded-md px-3 py-0.75 text-ui ${scope === key ? "bg-sunk font-medium" : "text-muted-foreground"}`}
    >
      {word} <span className="tabular-nums">{n}</span>
    </button>
  );
  return (
    <div className="flex min-h-0 flex-col gap-1.25" data-summary data-testid="summary">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-muted p-0.5">
          {seg("comments", RETURN_LIST.only, counts.comments)}
          {seg("all", RETURN_LIST.all, counts.all)}
        </div>
        <span className="text-meta text-muted-foreground">
          <button type="button" className="cursor-pointer underline" onClick={() => setAll(true)}>
            {RETURN_LIST.expandAll}
          </button>
          {" · "}
          <button type="button" className="cursor-pointer underline" onClick={() => setAll(false)}>
            {RETURN_LIST.collapseAll}
          </button>
        </span>
      </div>
      <div className="flex max-h-[45dvh] min-h-0 flex-col gap-1.25 overflow-y-auto">
        {items.map((i) => (
          <Outgoing1
            key={i.id}
            item={i}
            open={!!open[i.id]}
            onToggle={() => setOpen((o) => ({ ...o, [i.id]: !o[i.id] }))}
          />
        ))}
        {scope === "all" &&
          accepted.map((i) => (
            <div
              key={i.id}
              data-testid={`accepted:${i.id}`}
              className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-ui text-muted-foreground"
            >
              {isEntry(i.subject) && <ItemTile kind={i.subject.kind} />}
              <span className="min-w-0 flex-1 truncate">
                <ItemName item={i} />
              </span>
              <span className="shrink-0 text-meta">{MARK_WORD.accepted}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

/** A refusal: the box of an error — the only red of the dialog. */
function Refusal({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-2 text-ui text-danger">
      {children}
    </div>
  );
}

/** Folded details of a refusal: the files of a conflict, the command that frees a folder. */
function Folded({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="mt-1.5 text-ui">
      <summary className="cursor-pointer font-medium text-foreground">{summary}</summary>
      <div className="mt-1 ml-3.5 font-mono text-meta break-all text-muted-foreground">
        {children}
      </div>
    </details>
  );
}

/** The line above the button of «Send back to agent»: who picks the comments up (someone waits, or nobody). */
function WakeLine({ state }: { state: WakeState }) {
  return (
    <p className="rounded-lg bg-sunk px-2.5 py-2" data-wake={state} data-testid="wake">
      <WakeText state={state} />
    </p>
  );
}

export function ReturnBody() {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const notTaken = useNotTaken();
  const L = useLayer();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // What the keeper did about starting an ended session: the start may fail (an expired login).
  const [start, setStart] = useState<AgentStart | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Who would pick the comments up (asked when the dialog opens; unknown — said nothing, not guessed).
  const [wake, setWake] = useState<WakeState | null>(null);
  // Words typed in the comment box and not saved are not in the review: the agent would not get them (draft.ts).
  const [draft, changeDraft] = useDraft();
  const unsaved = unsavedOf(draft, hereOf(state));
  const savable = unsaved.every((u) => remarkInput(u.target, u.text));
  useEffect(() => {
    let live = true;
    actions
      .wakeState()
      .then((w) => live && setWake(w))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [actions]);
  if (!view) return null;
  const unseen = unseenFiles(state.branchmap?.files ?? [], view).length;
  const mine = (L.list ?? []).some((s) => s.source === "person");
  const { redo, questions, objected } = toRework(view);
  const notes = notesOfBranch(view).owed;
  const { told } = view.readiness;
  const numbers = new Map(
    [...(told?.commented ?? []), ...(told?.open ?? []), ...(told?.accepted ?? [])].map(
      (r) => [r.name, r.n] as const,
    ),
  );
  const comments = commentsToSend(view);
  const sendWord = told && comments > 0 ? TOLD_COUNT.sendComments(comments) : DECISION.return;
  const branchNow = notes.filter((n) => !n.change);
  const onChanges = notes.filter((n) => n.change);
  const toTell = view.toTell ?? [];
  // A root with a remark and objections goes once.
  const outgoing = [...new Set([...redo, ...questions, ...objected])];
  // «Ask the agent to update from main» opened this dialog — feedback.md asks it too.
  const updateFromMain = state.sheet?.kind === "return" && state.sheet.updateFromMain === true;
  const main = state.pair?.behind?.main;
  // Out — the comments are with the agent (sent now, or already: the head's «not taken yet» opens
  // this again); `bring` — nobody has taken them, and no listening or started agent is on its way to.
  const out = sent || (!!view.sent && !updateFromMain);
  const pending = notTaken || (sent && !view.sent);
  const bring = pending && wake !== "waiting" && start?.state !== "started";

  /** `withTyped`: the words typed and not saved are saved first, each to its own item; the draft goes as it is saved. */
  const send = async (withTyped: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (withTyped) {
        for (const u of unsaved) {
          const input = remarkInput(
            u.target,
            u.text,
            isFix(u.text, u.fix, u.target.mode === "question"),
          );
          if (!input) continue;
          await actions.say(u.target.item, input);
          if (u.parkedAt === undefined) changeDraft({ text: "", asked: null, asFix: false });
          else {
            const { [u.parkedAt]: _saved, ...rest } = draft.parked;
            changeDraft({ parked: rest });
          }
        }
      }
      const done = await actions.returnWork(updateFromMain ? { updateFromMain } : undefined);
      setStart(done.agent ?? null);
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DecisionTitle
        sub={
          <>
            <span className="font-mono">{view.branch}</span> · round {view.round} → {view.round + 1}
          </>
        }
      >
        {DECISION.return}
      </DecisionTitle>
      <div className="flex min-h-0 flex-col gap-2 text-ui">
        {unsaved.length > 0 && !out && (
          <p
            className="rounded-lg bg-kind-changed-soft px-2.5 py-2 font-semibold text-kind-changed-ink"
            data-testid="unsaved-plaque"
          >
            {UNSAVED_SEND.plaque(unsaved.length)}
            {!savable && (
              <span className="block font-normal text-foreground">{UNSAVED_SEND.objection}</span>
            )}
          </p>
        )}
        {told ? (
          <ToldCounts
            comments={notes.filter((n) => !n.question).length + redo.length}
            questions={notes.filter((n) => n.question).length + questions.length}
            objections={view.readiness.objections}
            told={told}
            withdrawn={toTell.length}
          />
        ) : (
          <Counts
            redo={redo.length}
            questions={questions.length}
            objections={view.readiness.objections}
            accepted={view.readiness.decisions.accepted}
            unseen={unseen}
            branch={branchNow.length}
            changes={onChanges.length}
            withdrawn={toTell.length}
          />
        )}
        {toTell.length > 0 && (
          <div className="rounded-lg border px-2 py-1.5 text-ui" data-testid="outgoing-withdrawn">
            <div className="font-medium">{BRANCH_NOTES.withdrawnCount}</div>
            {toTell.map((n) => (
              <p key={n.id} className="mt-0.5 text-muted-foreground line-through">
                {n.text}
              </p>
            ))}
          </div>
        )}
        <Notes
          id="outgoing-changes"
          title={
            !told
              ? COMMENT_WORDS.onChanges
              : onChanges.every((n) => n.question)
                ? "Questions"
                : "To fix"
          }
          notes={onChanges}
          numbers={numbers}
        />
        <Notes id="outgoing-branch" title={BRANCH_NOTES.title} notes={branchNow} />
        {/* Told as changes, Twinfork's own list goes only where the person spoke on it. */}
        {(!told || outgoing.length > 0) && (
          <Outgoing
            items={outgoing}
            notes={notes.length}
            accepted={[...view.byId.values()].filter((i) => verdictOf(i) === "accepted")}
          />
        )}
        {told && <ToldOutgoing told={told} />}
        {updateFromMain && (
          <p data-update-from-main data-testid="update-from-main" className="font-medium">
            {updateAsked(main?.name ?? "main", main?.count, main?.conflicts?.length)}
          </p>
        )}
        {!told && (
          <p className="text-muted-foreground">
            The agent gets your comments, questions{objected.length ? ", objections" : ""}
            {mine ? " and scenarios" : ""} in the branch. When it answers, the comparison is
            recomputed and scenarios replay on their own — you will see it in the item list.
          </p>
        )}
        {bring && <BringBack />}
        {out && (!bring || start?.state === "failed") && (
          <p data-sent data-testid="sent">
            <span className="font-semibold">
              {WAKE.sent.lead} to agent · round {view.round + 1}.
            </span>{" "}
            {wake === "waiting" && WAKE.sent.rest}
            {start?.state === "started" && WAKE.started}
          </p>
        )}
        {!out && wake && <WakeLine state={wake} />}
        {start?.state === "failed" && (
          <p className="font-semibold text-danger" data-start-failed data-testid="start-failed">
            {WAKE.failed.lead} {start.reason}
            <span className="block font-normal text-foreground">{WAKE.failed.rest}</span>
          </p>
        )}
        {error && (
          <p className="font-semibold text-danger" data-error>
            {error}
          </p>
        )}
      </div>
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={() => actions.setSheet(null)}>
          {out ? "Close" : "Cancel"}
        </Button>
        {!out && unsaved.length > 0 && savable && (
          <Button
            variant="ghost"
            size="24"
            disabled={busy}
            data-testid="send-without-typed"
            onClick={() => void send(false)}
          >
            {UNSAVED_SEND.without}
          </Button>
        )}
        {!out && (
          <Button
            variant="pri"
            size="24"
            disabled={busy}
            {...decides("return-send")}
            onClick={() => void send(unsaved.length > 0 && savable)}
          >
            {unsaved.length > 0 && savable
              ? wake === "start"
                ? UNSAVED_SEND.saveAndStart
                : UNSAVED_SEND.saveAndSend
              : wake === "start"
                ? DECISION.returnAndStart
                : sendWord}
          </Button>
        )}
      </DecisionActions>
    </>
  );
}

/** What an open item waits for: its glyph and the words. */
function openReason(item: ReviewItem): [string, string] {
  // An open objection holds the root, accepted or not; the agent's answer does not settle it.
  const debt = owed(item);
  const objected = debt.objections;
  if (objected.length) {
    const waiting = objected.some((o) => o.agent === "waiting" || o.agent === "taken");
    const what = objected.map((o) => `“${o.objection.effect.label}”`).join(", ");
    return [
      "✎",
      `${OBJECTION.tag} on ${what} — ${waiting ? AGENT_WORD.waiting : "agent answered, waiting for your decision"}`,
    ];
  }
  const verdict = verdictOf(item);
  if (verdict === "changed") return ["○", CHANGED_WORD];
  if (verdict === "fixed") return ["○", FIXED_WORD];
  if (item.subject.kind === "file") return ["○", "file without an item"];
  if (verdict !== "remark") return ["○", MARK_WORD.unseen];
  return [
    "✎",
    debt.remark ? "comment waiting for agent" : "agent answered, waiting for your decision",
  ];
}

/** What was said on an item, and where the word stands; undefined — nobody has said or decided anything. */
const saidOn = (item: ReviewItem): string | undefined => {
  const [, why] = openReason(item);
  return why === MARK_WORD.unseen ? undefined : why;
};

function OpenLine({
  line: { ids, group },
  item,
  recheck,
}: {
  /** One decision — a group's members, or an element with the steps under it; named once. */
  line: MergeLine;
  /** The line's first item. */
  item: ReviewItem | undefined;
  /** Accepted, not checked in this round (the round). */
  recheck?: number;
}) {
  const [glyph, why]: [string, string] =
    recheck !== undefined
      ? ["✓", RECHECK.notChecked(recheck)]
      : item
        ? openReason(item)
        : ["○", MARK_WORD.unseen];
  const name = group?.title ?? (item ? <ItemName item={item} /> : ids[0]);
  const tail = group
    ? MERGE_LINE.changes(ids.length, group.held)
    : ids.length > 1 && MERGE_LINE.under(ids.length - 1);
  return (
    <li className="flex gap-1.5" data-decision>
      <span className="w-3.5 shrink-0 text-center">{glyph}</span>
      <span className="min-w-0 wrap-anywhere text-foreground">
        {name}
        {tail && <span className="text-muted-foreground"> · {tail}</span>}{" "}
        <span className="text-muted-foreground">— {why}</span>
      </span>
    </li>
  );
}

/** The way on after the branch is discarded: back to the list of reviews, or stay. */
function Onward() {
  const { actions } = useCompare();
  return (
    <DecisionActions>
      <Button variant="ghost" size="24" onClick={() => actions.setSheet(null)}>
        Close
      </Button>
      <Button variant="pri" size="24" onClick={() => navigate("/")}>
        {DECISION.toList}
      </Button>
    </DecisionActions>
  );
}

/** The decision done: a dark ✓, the title, what it means. */
function Done({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span
        aria-hidden
        className="grid size-5.5 shrink-0 place-items-center rounded-full bg-foreground text-ui font-semibold text-background"
      >
        ✓
      </span>
      <div className="flex flex-col gap-1">
        <DecisionTitle>{title}</DecisionTitle>
        <div className="text-ui text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

/** The folder a merge leaves where it is, said by the branch it is on. */
const folderStays = (folder: KeptFolder) =>
  folder.branch === null ? (
    FOLDER.staysWhere
  ) : (
    <>
      {FOLDER.stays} <span className="font-mono">{folder.branch}</span>
    </>
  );

/**
 * «Merged into main»: that is all — said first, with one main button. What stops does so by itself; main was open in no
 * folder — where the folder stands, and a quiet button that takes it to main.
 */
function Merged({
  branch,
  merge: { sha, stays, agentTold },
}: {
  branch: string;
  merge: Extract<MergeResult, { ok: true }>;
}) {
  const { state, actions } = useCompare();
  const [switched, setSwitched] = useState<Switched | null>(null);
  const pair = state.pair;
  const down = pair?.desired === "stopped";
  // A round comes only where the agent goes on on this branch: its own folder, or the project's one left on it.
  const stayed = !switched?.ok && stays?.branch === branch;
  // The merge stops both versions: only a review marked «Follow the branch» comes up again by itself.
  const round = !!pair && followsStopped(pair) && (stayed || pair.source.kind === "worktree");
  const [busy, setBusy] = useState(false);
  const toMain = async () => {
    setBusy(true);
    try {
      setSwitched(await actions.switchToMain());
    } catch (e) {
      setSwitched({ ok: false, reason: FOLDER.notSwitched((e as Error).message) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Done title={DECISION.merged}>
        {branch} is in main, merge commit <span className="font-mono">{sha7(sha)}</span>.
        <p className="my-0.5 font-semibold text-foreground" data-testid="merge-over">
          {END.merged.over(round)}
        </p>
        {agentTold && <p data-testid="merge-told">{DECISION.agentTold}</p>}
        {down ? END.merged.stopped : END.merged.stops}{" "}
        {stays && (
          <span data-testid="merge-folder" title={stays.path}>
            {switched?.ok ? (
              FOLDER.switched(switched.main)
            ) : (
              <>
                {folderStays(stays)}
                {stays.branch === branch && FOLDER.goOn} ·{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toMain()}
                  className="text-foreground underline decoration-dotted underline-offset-2 disabled:opacity-50"
                >
                  {FOLDER.switch(stays.main)}
                </button>
              </>
            )}
          </span>
        )}
      </Done>
      {switched?.ok === false && <Refusal>{switched.reason}</Refusal>}
      <DecisionActions>
        <Button variant="soft" size="24" onClick={() => navigate("/")}>
          {DECISION.toList}
        </Button>
        <Button variant="pri" size="24" onClick={() => actions.setSheet(null)}>
          {END.merged.done}
        </Button>
      </DecisionActions>
    </>
  );
}

const MERGE_NOTE = `The branch goes into main as one merge commit. Review files stay out of main. If the branch and main changed the same lines — ${DECISION.nothingChanged.toLowerCase()}, and I name the files.`;

/**
 * The merge cannot pass and
 * the screen knows it — the files of the conflict named, no merge button, «Send back to agent» the main one. The server's refusal of the merge is as it was; this is the dialog before the press.
 */
function MergeBlocked({ block }: { block: Extract<MergeBlock, { kind: "conflict" }> }) {
  const { state, actions } = useCompare();
  const d = useDecision();
  const close = () => actions.setSheet(null);
  // A conflict main brought before or after the review started has no remark of its own to send: the agent is asked to
  // update from main; a remembered refusal is already a reason to send the branch back (`canReturn`).
  const fromMain = !state.review?.review.conflict?.files.length;
  return (
    <>
      <DecisionTitle>{MERGE_BLOCK.conflictTitle(block.main)}</DecisionTitle>
      <div data-testid="merge-blocked" data-block="conflict">
        <Refusal>
          <b className="font-semibold">{MERGE_BLOCK.conflictBox(block.files.length)}</b>
          <ul
            className="m-0 mt-1 list-none p-0 font-mono text-meta break-all"
            data-testid="conflicts"
          >
            {block.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Refusal>
      </div>
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={close}>
          Cancel
        </Button>
        <Button
          variant="pri"
          size="24"
          disabled={!canDecide(state) || (!fromMain && !d?.canReturn)}
          {...decides("return")}
          onClick={() =>
            actions.setSheet(
              fromMain ? { kind: "return", updateFromMain: true } : { kind: "return" },
            )
          }
        >
          {DECISION.return}
        </Button>
      </DecisionActions>
    </>
  );
}

/** The branch stands on another one main does not have: which goes first, and the way to it. */
function MergeAfter({ branch, from }: { branch: string; from: string }) {
  const { actions } = useCompare();
  const close = () => actions.setSheet(null);
  return (
    <>
      <DecisionTitle>{STANDS_ON.title(from)}</DecisionTitle>
      <div data-testid="merge-blocked" data-block="earlier" className="flex flex-col gap-2 text-ui">
        <p className="m-0">{STANDS_ON.text(branch, from)}</p>
        <p className="m-0 font-medium">{STANDS_ON.way(from)}</p>
        <p className="m-0 text-muted-foreground">
          {STANDS_ON.both}{" "}
          <code className="font-mono text-meta break-all">{wholeCommand(shellQuote(branch))}</code>
        </p>
      </div>
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={close}>
          Cancel
        </Button>
        <Button
          variant="pri"
          size="24"
          onClick={() => navigate(`/review/${encodeURIComponent(from)}`)}
        >
          {STANDS_ON.open(from)}
        </Button>
      </DecisionActions>
    </>
  );
}

export function MergeBody() {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const d = useDecision();
  const block = useMergeBlock();
  // The lines no item shows are named where they are open, and what a look accepted is said.
  const count = useCount();
  const eyes = count.byEye.paths.length;
  const seen = useShownChanges();
  const unshown = useMemo(
    () =>
      new Map(
        (view ? unshownFilesOf([...view.byId.values()], view.round) : []).map((f) => [f.id, f]),
      ),
    [view],
  );
  // One line per decision, as the title counts them (`mergeLines`).
  const lines = useMemo(() => {
    if (!view) return { open: [], recheck: [] };
    const { open, recheck, same } = view.readiness;
    const block = new Set(same.map((r) => r.id));
    return mergeLines(open, recheck, [...view.byId.values()], heldBy(view), block);
  }, [view]);
  // Places the screen cannot prove come first, named by why; the other open decisions fold under them. «Merge anyway» waits
  // for «I checked these N myself»: the readiness holds the branch on them (`Readiness.unproven`). One with an open comment
  // is not the tick's to accept: it stands among the open decisions, with the comment.
  const beyond = useMemo(
    () => (view ? checkedByTick(view.readiness.unproven, [...view.byId.values()], view.round) : []),
    [view],
  );
  const beyondRuns = rowsIn(beyond);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MergeResult | null>(null);
  const goToLeft = useGoToLeft();
  // Asked as the dialog opens: the person may have gone to another branch since the screen did. Not known — not said.
  const [folder, setFolder] = useState<KeptFolder | null>(null);
  useEffect(() => {
    let gone = false;
    actions.folderKept().then(
      (f) => !gone && setFolder(f),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [actions]);
  // The work was committed while the dialog was open: what the person saw is the review on that commit now.
  const waited = useRef(false);
  // Held while the person's own commit and merge go on: the commit takes the block away before the merge has answered.
  const [committing, setCommitting] = useState(false);
  const uncommitted = block?.kind === "uncommitted" || committing;
  useEffect(() => {
    if (waited.current && !uncommitted && !result) actions.setSheet({ kind: "merge" });
    waited.current = uncommitted;
  }, [uncommitted, result, actions]);
  if (!view) return null;
  // Where the merge stands, as the head and the card say it. `over` — the branch's code is not what the review looked at:
  // nothing to force, the merge is asked for and its refusal says why.
  const { standing } = count;
  const ready = standing === "ready" || standing === "over";
  const decided = standing !== "undecided";
  const run = async (force = !ready, checked?: readonly string[]) => {
    setBusy(true);
    try {
      setResult(await actions.merge(force, { checked }));
    } catch (e) {
      // A refusal of the keeper (a 409) carries its code: the dialog decides by it, not by the words.
      const code = mergeRefusalOf((e as { code?: unknown }).code);
      setResult({ ok: false, code, reason: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const close = () => actions.setSheet(null);

  if (result?.ok) {
    return <Merged branch={view.branch} merge={result} />;
  }
  if (result && !result.ok) {
    const conflicts = result.conflicts ?? [];
    // The round is not checked yet (its page not compared on screen, or the map not computed) —
    // the way past it is the one past items not accepted: «Merge anyway», the merge confirmed. By
    // the refusal's code, not its words; items not accepted since the dialog opened — the same way past them.
    const anyway = result.code === "not-compared" || result.code === "not-ready";
    return (
      <>
        <DecisionTitle>{conflicts.length ? "Not merged: conflict" : "Not merged"}</DecisionTitle>
        <Refusal>
          {conflicts.length ? (
            <>
              <b className="font-semibold">
                The branch and main changed the same places — {files(conflicts.length)}.
              </b>
              <div className="mt-1 text-foreground">
                {result.resultCommit
                  ? resultCommitted(view.branch, result.resultCommit)
                  : DECISION.nothingChanged}
                . Send the branch back to the agent to merge main and resolve the conflict.
              </div>
              <Folded summary="Which files">
                <ul className="m-0 list-none p-0" data-testid="conflicts">
                  {conflicts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </Folded>
            </>
          ) : (
            <b className="font-semibold">{result.reason}</b>
          )}
        </Refusal>
        <DecisionActions>
          <Button variant={conflicts.length || anyway ? "ghost" : "soft"} size="24" onClick={close}>
            Close
          </Button>
          {conflicts.length > 0 && d?.canReturn && (
            <Button variant="pri" size="24" onClick={() => actions.setSheet({ kind: "return" })}>
              {DECISION.return}
            </Button>
          )}
          {anyway && (
            <Button
              variant="danger-fill"
              size="24"
              className="font-semibold"
              disabled={busy}
              {...decides("merge-anyway-now")}
              onClick={() => void run(true)}
            >
              {DECISION.mergeAnyway}
            </Button>
          )}
        </DecisionActions>
      </>
    );
  }
  if (uncommitted)
    return <MergeUncommitted branch={view.branch} onBusy={setCommitting} onMerged={setResult} />;
  if (block?.kind === "conflict") return <MergeBlocked block={block} />;
  if (block?.kind === "earlier") return <MergeAfter branch={view.branch} from={block.from} />;
  // Neither version answers — nothing was compared since, whatever is left to decide: said over the list too.
  const paused = standing === "paused" || (!decided && neitherAnswers(state.unavailable));
  // Places the screen cannot prove say themselves before any other hold: what stands between them and main is the person's
  // own check, not the count (an accept without viewing does not free them either — review/readiness.ts).
  const unproven = !paused && beyond.length > 0;
  // What is not read is named in a group of its own.
  const unread = standing === "unread";
  const held =
    !paused && !unproven && !unread && isHeld(standing) ? HOLD_WORDS[standing].dialog : null;
  const { told } = view.readiness;
  // The person's comments on the whole branch the agent has not answered: one box, however many.
  const toBranch = notesOfBranch(view).owed.filter((n) => !n.change);
  // Of a branch told as changes: the comments that hold it and stand by none of its changes, nor in that box.
  const elsewhere =
    view.readiness.notes -
    view.readiness.onChanges +
    (told?.strays ?? 0) -
    toBranch.filter((n) => !n.question).length;
  const untold = told?.untold ?? [];
  const beyondIds = new Set(beyond.map((f) => f.id));
  const others = lines.open.filter((l) => !beyondIds.has(l.ids[0]));
  const noAnswer = (id: string) => {
    const item = view.byId.get(id);
    return !!item && unanswered(item) > 0;
  };
  const onlyComments = lines.open.every((l) => l.ids.every(noAnswer));
  // Under those places the rest folds, but not a word of the person's the agent has not answered: it has a box of its own.
  const boxed = (id: string) => unproven && noAnswer(id);
  const waiting = others.flatMap((l) =>
    l.ids.filter(boxed).flatMap((id) => view.byId.get(id) ?? []),
  );
  const unboxed = others.flatMap(({ ids, ...line }) => {
    const [id, ...more] = ids.filter((i) => !boxed(i));
    return id === undefined ? [] : [{ ...line, ids: [id, ...more] as MergeLine["ids"] }];
  });
  // Of the branch's changes what is left stands in groups, by what to do about it; the lines after them — a comment that waits, an
  // objection — and of a list of differences every line.
  const byEdits =
    count.piled && !told
      ? groupsOfEdits(view.readiness, unboxed, view.byId, heldBy(view), saidOn, Date.now())
      : null;
  const groups =
    byEdits ?? (told ? groupsOfTold(view.readiness, told, (r) => seen.has(r.n), Date.now()) : null);
  const left: NotDone = groups ? notDoneOf(groups) : {};
  const rest = byEdits?.rest ?? unboxed;
  const restLines = rest.length + lines.recheck.length;
  const restCount = unboxed.length + lines.recheck.length;
  // The way on: to the first nobody saw, or decided on; with none — to the first to read.
  const next =
    groups?.notShown.length || groups?.shown.length ? "show" : left.notRead ? "read" : null;
  const list = (
    <ul
      className="m-0 max-h-[38dvh] list-none space-y-0.5 overflow-y-auto p-0 text-left"
      data-testid="open-items"
    >
      {rest.map((line) => {
        const [id] = line.ids;
        const file = unshown.get(id);
        return file && !file.accepted ? (
          <MergeUnshown key={id} file={file} />
        ) : (
          <OpenLine key={id} line={line} item={view.byId.get(id)} />
        );
      })}
      {lines.recheck.length > 0 && rest.length > 0 && (
        <li className="pt-1.5 text-meta text-muted-foreground" data-testid="recheck-head">
          {RECHECK.head(lines.recheck.length, view.round)}
        </li>
      )}
      {lines.recheck.map((line) => (
        <OpenLine
          key={line.ids[0]}
          line={line}
          item={view.byId.get(line.ids[0])}
          recheck={view.round}
        />
      ))}
    </ul>
  );
  return (
    <>
      <DecisionTitle>
        {paused
          ? PAUSED_MERGE_TITLE
          : unproven
            ? UNSHOWN.beyondTitle(beyondRuns)
            : held
              ? held.title(count.held.length)
              : mergeTitle(view.readiness, view.branch, view.round, onlyComments, left)}
      </DecisionTitle>
      {(paused || held) && (
        <div
          data-testid={paused ? "merge-paused" : "merge-held"}
          className="rounded-lg border border-kind-changed/35 bg-kind-changed-soft px-2.5 py-2 text-ui font-semibold text-kind-changed-ink"
        >
          {paused
            ? pausedMergeReason(pausedSubject(state.unavailable) ?? "")
            : held?.box(count.held.length)}
          {standing === "untold" && <PathList paths={count.held} />}
        </div>
      )}
      {untold.length > 0 && standing !== "untold" && (
        <div
          data-testid="merge-untold"
          className="rounded-lg border border-kind-changed/35 bg-kind-changed-soft px-2.5 py-2 text-ui font-semibold text-kind-changed-ink"
        >
          {untoldPieces(untold.length)}:
          <PathList paths={untold} />
        </div>
      )}
      <div className="space-y-2 text-ui">
        {groups && !unproven && <MergeLeft groups={groups} />}
        {told && !decided && (
          <>
            <ToldWaiting told={told} />
            {elsewhere > 0 && (
              <p className="pt-0.5" data-testid="merge-notes">
                ✎ {BRANCH_NOTES.held(elsewhere, told.strays)}
              </p>
            )}
          </>
        )}
        {unproven && <UnprovenPlaces files={beyond} />}
        <NoAnswers
          on={[
            ...waiting.map((i) => ({ id: i.id, name: <Quoted item={i} /> })),
            ...(toBranch.length ? [{ id: BRANCH_UID, name: BRANCH_NOTES.title }] : []),
          ]}
        />
        {held || unread ? null : unproven ? (
          restCount + (left.notRead ?? 0) > 0 && (
            <details className="text-ui" data-testid="merge-rest">
              <summary className="cursor-pointer text-muted-foreground">
                {[
                  restCount > 0 && UNSHOWN.beyondRest(restCount),
                  left.notRead && LEFT.notRead(left.notRead),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </summary>
              {groups && <MergeLeft groups={groups} />}
              {list}
            </details>
          )
        ) : decided ? (
          // The full bar is the sign of «all done»: never under what holds the merge.
          <div className="rounded-lg bg-sunk px-2.5 py-2">
            <b className="font-semibold text-foreground">
              {standing === "ready"
                ? readyLine(view.readiness)
                : acceptedWords(view.readiness.decisions)}
              {eyes > 0 && ` · ${UNSHOWN.byEye(eyes)}`}
            </b>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border">
              <div className="h-full w-full bg-state-done" />
            </div>
          </div>
        ) : restLines > 0 ? (
          list
        ) : null}
      </div>
      {unproven ? (
        <CheckedTick files={beyond} ticked={ticked} onTick={setTicked} />
      ) : (
        <>
          {folder && (
            <p className="text-ui text-foreground" data-testid="merge-folder" title={folder.path}>
              {folderStays(folder)}.
            </p>
          )}
          <p className="text-ui text-muted-foreground">{MERGE_NOTE}</p>
        </>
      )}
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={close}>
          Cancel
        </Button>
        {unproven ? (
          // The way on is the agent's test or the person's own check: «Send back to agent» is the dialog's main button,
          // «Merge anyway» stays grey until «I checked these N myself» is ticked.
          <>
            <Button
              variant={ticked ? "danger-fill" : "soft"}
              size="24"
              className="font-semibold"
              disabled={busy || !ticked}
              {...decides("merge-anyway-now")}
              onClick={() =>
                void run(
                  true,
                  beyond.map((f) => f.id),
                )
              }
            >
              {DECISION.mergeAnyway}
            </Button>
            <Button
              variant="pri"
              size="24"
              disabled={!d?.canReturn}
              {...decides("return")}
              onClick={() => actions.setSheet({ kind: "return" })}
            >
              {DECISION.return}
            </Button>
          </>
        ) : (
          <>
            {next && (
              <Button
                variant="pri"
                size="24"
                data-testid="merge-next"
                onClick={() => {
                  close();
                  goToLeft(next);
                }}
              >
                {next === "show" ? MERGE.showNext : MERGE.readNext}
              </Button>
            )}
            <Button
              variant={ready ? "pri" : "danger-fill"}
              size="24"
              className="font-semibold"
              disabled={busy}
              {...decides(ready ? "merge-now" : "merge-anyway-now")}
              onClick={() => void run()}
            >
              {ready ? DECISION.mergeNow : DECISION.mergeAnyway}
            </Button>
          </>
        )}
      </DecisionActions>
    </>
  );
}

/** The command that brings a deleted branch back: the same words as the CLI's. */
function Restore({ branch, sha }: { branch: string; sha: string }) {
  return (
    <code
      className="mt-1.5 block w-fit max-w-full rounded-md bg-sunk px-2 py-1 font-mono text-meta break-all text-foreground"
      data-testid="discard-restore"
    >
      {DISCARD_WORD.restore(shellQuote(branch), sha7(sha))}
    </code>
  );
}

/**
 * The branch's tip as the keeper last told it:
 * new commits it saw, else the commit a snapshot is taken on, else the pair's own. After the discard the dialog names the
 * commit really deleted.
 */
const knownTip = (pair: Pair | undefined): string | undefined =>
  pair && (pair.behind?.branch?.tip ?? pair.snapshot?.tip ?? pair.sides.branch.sha);

export function DiscardBody() {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { pairs } = usePairs();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DiscardResult | null>(null);
  const branch = view?.branch ?? state.view?.branch ?? "branch";
  const hash = state.view?.hash ?? state.pair?.hash;
  const tip = knownTip((hash ? pairs.get(hash) : undefined) ?? state.pair ?? undefined);
  const run = async () => {
    setBusy(true);
    try {
      setResult(await actions.discard());
    } catch (e) {
      setResult({ ok: false, code: "failed", reason: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const close = () => actions.setSheet(null);

  if (result?.ok) {
    return (
      <>
        <Done title={DECISION.discarded}>
          <span className="font-mono">{branch}</span> deleted, nothing went into main. To get it
          back:
          <Restore branch={branch} sha={result.sha} />
        </Done>
        <Onward />
      </>
    );
  }
  return (
    <>
      <DecisionTitle>{result ? "Not discarded" : `Discard branch ${branch}?`}</DecisionTitle>
      {!result && (
        <div className="text-ui text-muted-foreground">
          {DISCARD_WORD.ask}
          {tip && <Restore branch={branch} sha={tip} />}
        </div>
      )}
      {result && !result.ok && (
        <Refusal>
          <b className="font-semibold">{result.reason}</b>
          {result.command && <Folded summary="How to free it">{result.command}</Folded>}
        </Refusal>
      )}
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={close}>
          {result ? "Close" : "Cancel"}
        </Button>
        {!result && (
          <Button
            variant="danger-fill"
            size="24"
            disabled={busy}
            {...decides("discard-now")}
            onClick={() => void run()}
          >
            {DECISION.discardNow}
          </Button>
        )}
      </DecisionActions>
    </>
  );
}

/**
 * «Start over»: every accept and comment of the person is taken back, the changes are counted as new. The dialog says
 * what goes, from the head's own count and the comments of the review, and that the branch itself is not touched. A
 * refusal (an older commit, the keeper gone) stays in the dialog, in red, and nothing is cleared.
 */
export function StartOverBody() {
  const { state, actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const held = state.review?.review;
  const changes = useChangesAccepted();
  const accepted = (held ? acceptedIn(held) : 0) + changes;
  const comments = held ? commentsIn(held) : 0;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await actions.startOver();
      actions.setSheet(null);
    } catch (e) {
      setError(START_OVER.failed((e as Error).message));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <DecisionTitle>{START_OVER.title}</DecisionTitle>
      <div className="flex flex-col gap-1 text-ui text-muted-foreground">
        {accepted + comments > 0 && (
          <span data-testid="start-over-taken">{START_OVER.taken(accepted, comments)}</span>
        )}
        <span>{START_OVER.rest(seededPoint(state.pair) !== undefined)}</span>
      </div>
      {error && <Refusal>{error}</Refusal>}
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={() => actions.setSheet(null)}>
          Cancel
        </Button>
        <Button
          variant="pri"
          size="24"
          disabled={busy}
          {...decides("start-over-now")}
          onClick={() => void run()}
        >
          {busy ? START_OVER.busy : START_OVER.now}
        </Button>
      </DecisionActions>
    </>
  );
}
