// The merge dialog of a review whose work is not committed: the way on instead of a refusal. The agent is asked to commit it
// (the main button while one is there — it knows its files and names the commit); the person may have Twinfork commit exactly
// what the review showed; and a branch with commits of its own merges without the files left out. The commit that comes takes
// the block off the pair, and the dialog goes on as the usual merge by itself.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isPlaceIn } from "../../../../review/told.js";
import {
  type MergeAsk,
  type MergeResult,
  mergeRefusalOf,
  type UncommittedWork,
} from "../../../../review/types.js";
import { COMMIT_WORK as W, WAKE } from "../../../../text/review-words.js";
import type { AgentStart, WakeState } from "../../../../types.js";
import { decides } from "../fresh-press";
import { useCompare } from "../model";
import { BringBack } from "./BringBack";
import { DecisionActions, DecisionTitle } from "./DecisionShell";
import { useCountBut } from "./state";

/** How many files are named; the rest are counted. */
const NAMED = 8;

function Files({ files }: { files: readonly string[] }) {
  return (
    <ul
      className="m-0 list-none rounded-lg bg-sunk px-2.5 py-2 font-mono text-meta break-all text-foreground"
      data-testid="uncommitted-files"
    >
      {files.slice(0, NAMED).map((f) => (
        <li key={f}>{f}</li>
      ))}
      {files.length > NAMED && (
        <li className="font-sans text-muted-foreground" title={files.slice(NAMED).join("\n")}>
          {W.more(files.length - NAMED)}
        </li>
      )}
    </ul>
  );
}

export function MergeUncommitted({
  branch,
  onBusy,
  onMerged,
}: {
  branch: string;
  /** The commit and the merge after it are one press: the dialog stays this one till both have answered. */
  onBusy: (busy: boolean) => void;
  onMerged: (r: MergeResult) => void;
}) {
  const { state, actions } = useCompare();
  // Where the merge would stand with the work committed: only then may one press commit and merge.
  const count = useCountBut("uncommitted");
  const [work, setWork] = useState<UncommittedWork | null>(null);
  const [view, setView] = useState<"ask" | "self" | "asked">("ask");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wake, setWake] = useState<WakeState | null>(null);
  const [start, setStart] = useState<AgentStart | null>(null);
  const field = useRef<HTMLInputElement>(null);
  // Part of it committed meanwhile, or a newer snapshot: other files are left out.
  const at = `${state.pair?.sides.branch.sha} ${state.pair?.snapshot?.tip}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `at` is what the answer is of
  useEffect(() => {
    let live = true;
    actions.uncommittedWork().then(
      (w) => {
        if (!live) return;
        setWork(w);
        setView((v) => (w?.asked ? "asked" : v === "asked" ? "ask" : v));
      },
      (e: Error) => live && setError(e.message),
    );
    actions.wakeState().then(
      (w) => live && setWake(w),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [actions, at]);
  const files = work?.files ?? [];
  const rest = work?.rest === true;
  const ready = count.standing === "ready";
  // The files left out are in no change of the agent's telling: that alone does not hold a merge without them.
  const readyWithout =
    ready ||
    (count.standing === "untold" &&
      count.blind.length === 0 &&
      count.held.every((place) => isPlaceIn(place, files)));

  const without = rest && readyWithout;
  // Nobody to ask, or asked already and the agent left these out: asking again would bring the same answer.
  const alone = state.agent?.on === false;
  const askable = !alone && !(without && work?.leftOut);
  // Nobody to ask and nothing to leave out: Twinfork's commit is the way at once.
  const mode = alone && !without && view === "ask" ? "self" : view;
  useEffect(() => {
    if (mode === "self") field.current?.focus();
  }, [mode]);

  const close = () => actions.setSheet(null);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /**
   * `seen` — the commit this dialog speaks of, not the one it opened on: the agent may have committed since. `made` — it is the
   * commit just made: a merge refused after it says that the commit is there.
   */
  const merge = async (force: boolean, how: MergeAsk & { seen: string }, made = false) => {
    const r = await actions
      .merge(force, how)
      .catch((e: Error & { code?: unknown }): MergeResult => {
        return { ok: false, code: mergeRefusalOf(e.code), reason: e.message };
      });
    if (r.ok || !made) onMerged(r);
    else onMerged({ resultCommit: how.seen, ...r, reason: `${W.notMerged} ${r.reason}` });
  };

  const failed = error && (
    <p className="text-ui font-semibold text-danger" data-error>
      {error}
    </p>
  );

  // What is left out decides what is offered: nothing is before it is known.
  if (!work) {
    return (
      <>
        <DecisionTitle>{W.title}</DecisionTitle>
        {failed}
        <DecisionActions>
          <Button variant="ghost" size="24" onClick={close}>
            Cancel
          </Button>
        </DecisionActions>
      </>
    );
  }

  if (mode === "asked") {
    return (
      <>
        <DecisionTitle>{W.askedTitle}</DecisionTitle>
        <div className="flex flex-col gap-2 text-ui" data-testid="merge-blocked" data-block="asked">
          <p role="status">{W.asked}</p>
          <Files files={files} />
          {start?.state === "failed" && (
            <p className="font-semibold text-danger" data-testid="start-failed">
              {WAKE.failed.lead} {start.reason}
            </p>
          )}
          {wake === "none" && <BringBack />}
        </div>
        {failed}
        <DecisionActions>
          <Button variant="ghost" size="24" onClick={() => setView("self")}>
            {W.self}
          </Button>
          <Button variant="soft" size="24" onClick={close}>
            Close
          </Button>
        </DecisionActions>
      </>
    );
  }

  if (mode === "self") {
    const words = (message ?? work?.message ?? "").trim();
    const commit = () =>
      act(async () => {
        if (!work || !words) return;
        onBusy(true);
        try {
          const { sha } = await actions.commitWork(work.of, words);
          // Something else still holds the merge: the usual dialog, which the commit opens, says what.
          if (ready) await merge(false, { seen: sha }, true);
        } finally {
          onBusy(false);
        }
      });
    return (
      <>
        <DecisionTitle>{ready ? W.selfTitle(branch) : W.selfTitleOnly(branch)}</DecisionTitle>
        <form
          className="flex flex-col gap-2 text-ui"
          data-testid="merge-blocked"
          data-block="self"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void commit();
          }}
        >
          <p>
            {alone && `${W.noAgent} `}
            {W.selfText}
          </p>
          <Files files={files} />
          <label className="flex flex-col gap-1">
            <span className="text-meta text-muted-foreground">{W.message}</span>
            <input
              ref={field}
              data-testid="commit-message"
              className="h-7 rounded-md border border-border bg-sunk px-2 text-ui text-foreground outline-none focus-visible:border-ring"
              value={message ?? work?.message ?? ""}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
        </form>
        {failed}
        <DecisionActions>
          <Button
            variant="ghost"
            size="24"
            onClick={alone && !without ? close : () => setView("ask")}
          >
            {alone && !without ? "Cancel" : W.back}
          </Button>
          <Button
            variant="pri"
            size="24"
            className="font-semibold"
            disabled={busy || !work || !words}
            {...decides("commit-work")}
            onClick={() => void commit()}
          >
            {ready ? W.commitAndMerge : W.commit}
          </Button>
        </DecisionActions>
      </>
    );
  }

  const ask = () =>
    act(async () => {
      setStart((await actions.returnWork({ commit: true })).agent ?? null);
      setView("asked");
    });
  return (
    <>
      <DecisionTitle>{rest ? W.titleRest(files.length) : W.title}</DecisionTitle>
      <div
        className="flex flex-col gap-2 text-ui"
        data-testid="merge-blocked"
        data-block="uncommitted"
      >
        <p>
          {readyWithout && `${W.accepted} `}
          {without && work?.leftOut
            ? W.textLeft(files.length)
            : rest
              ? W.textRest(files.length)
              : W.text}
        </p>
        <Files files={files} />
        {without && <p className="text-muted-foreground">{W.withoutHint(files.length)}</p>}
      </div>
      {failed}
      <DecisionActions>
        <Button variant="ghost" size="24" onClick={close}>
          Cancel
        </Button>
        <Button variant="soft" size="24" disabled={!work} onClick={() => setView("self")}>
          {W.self}
        </Button>
        {without && (
          <Button
            variant={askable ? "soft" : "pri"}
            size="24"
            disabled={busy}
            {...decides("merge-without")}
            onClick={() =>
              void act(async () => {
                if (work) await merge(!ready, { without: files, seen: work.tip });
              })
            }
          >
            {W.without(files.length)}
          </Button>
        )}
        {askable && (
          <Button
            variant="pri"
            size="24"
            disabled={busy || !work}
            {...decides("ask-commit")}
            onClick={() => void ask()}
          >
            {W.ask}
          </Button>
        )}
      </DecisionActions>
    </>
  );
}
