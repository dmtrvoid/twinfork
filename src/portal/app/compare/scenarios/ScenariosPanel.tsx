// «Scenarios» — a section of the item panel: every scenario of the
// branch (the agent's from the branch, the person's recordings), play whole (▶) or step by step (⏭), all of them
// («Play all»), how each run ended; rename and delete for the person's own. While a scenario plays its steps open
// under its line, the same signs as on the player's track (Player.tsx). The panel mounts `ScenariosSection` and
// nothing else of this file.
import { Check, MoreHorizontal, Play, SkipForward, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ScenarioInfo } from "../../../../scenarios/format.js";
import { plural } from "../../../../text/labels.js";
import { ONE_VERSION } from "../../../../text/one-version-words.js";
import { SCENARIO_IN_BRANCH } from "../../../../text/review-words.js";
import { SCENARIO_WORDS } from "../../../../text/scenario-words.js";
import { keeper } from "../../../keeper";
import { FoldSection } from "../../shell/FoldSection";
import { OFF_SAYS_WHY } from "../chrome-parts";
import { useCompare } from "../model";
import { StepSign } from "./Player";
import {
  loadList,
  playOne,
  touchFiles,
  useLayer,
  useRunAll,
  type Verdict,
  verdictOf,
} from "./runs";
import { trackOf } from "./track";

const stepsWord = (n: number) => `${n} ${plural(n, "step", "steps")}`;

function Outcome({ v, name }: { v: Verdict | undefined; name: string }) {
  if (!v) return <span className="size-3.5 shrink-0" />;
  if (v.kind === "ok" || v.kind === "reached") {
    return (
      <span
        role="img"
        aria-label={`${name}: ${v.kind === "reached" ? "reached the change" : "passed"}`}
        className="mt-px grid size-3.5 shrink-0 place-items-center rounded-full bg-foreground text-background"
      >
        <Check className="size-2.5" strokeWidth={4} />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={`${name}: stopped`}
      className="mx-0.5 mt-0.75 size-2.5 shrink-0 rounded-sm bg-danger"
    />
  );
}

function StopNote({ v }: { v: Verdict }) {
  if (v.kind === "ok") return null;
  // Not a stop: the scenario got to the branch's change — said in the same place, without the stop's colour.
  if (v.kind === "reached")
    return (
      <div data-testid="reached-note" className="mt-1.5 rounded-md bg-sunk px-2 py-1.5 text-ui">
        <div className="font-medium">{ONE_VERSION.reachedTitle(v.at, v.steps)}</div>
        <div className="text-muted-foreground">{v.detail}</div>
      </div>
    );
  const title =
    v.kind === "cancelled"
      ? "Stopped manually"
      : v.at === 0
        ? "Stopped: start page did not open"
        : `Stopped at step ${v.at} of ${v.steps}`;
  return (
    <div data-testid="stop-note" className="mt-1.5 rounded-md bg-sunk px-2 py-1.5 text-ui">
      <div className="font-medium">{title}</div>
      {v.kind === "stopped" && <div className="text-muted-foreground">{v.detail}</div>}
    </div>
  );
}

/** The steps of the scenario playing now, under its line: passed, current, next. */
function Steps() {
  const { state } = useCompare();
  const item = state.scenarios.current;
  const status = state.run?.goal.kind === "scenario" ? state.run.status : null;
  if (!item || !status) return null;
  const segs = trackOf(item, status, false);
  return (
    <ol className="m-0 mt-1.75 mb-0.5 flex list-none flex-col p-0">
      {segs.map((s, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: the steps of one scenario, in order
          key={i}
          className={cn(
            "flex items-center gap-2 py-0.5 text-ui",
            s.state === "cur" && "font-medium",
            s.state === "next" && "text-muted-foreground",
            s.state === "bad" && "font-medium text-danger",
          )}
        >
          <StepSign seg={s} />
          <span className="min-w-0 break-words">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function Row({ info }: { info: ScenarioInfo }) {
  const { state, actions } = useCompare();
  const L = useLayer();
  const Q = state.scenarios;
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [to, setTo] = useState(info.name);
  const [error, setError] = useState<string | null>(null);
  const hash = L.hash;
  const v = verdictOf(Q.verdicts[info.name]);
  const mine = info.source === "person";
  const playing = Q.current?.name === info.name;
  const run =
    state.run?.goal.kind === "scenario" && state.run.goal.name === info.name
      ? state.run.status
      : null;
  const progress =
    playing && run?.state === "running" && run.step > 0
      ? ` · step ${run.step} of ${run.of - 1}`
      : "";

  const guard = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      touchFiles();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  return (
    <li
      className={cn("rounded-md py-1.5 pr-1.5 pl-2", playing && "bg-sunk shadow-kerb")}
      data-scenario={info.name}
      data-testid={`scenario:${info.name}`}
    >
      <div className="flex items-start gap-2">
        {playing ? (
          <span
            role="img"
            aria-label={`${info.name}: running`}
            className="my-px size-3.5 shrink-0 animate-spin rounded-full border-spin border-border border-t-foreground"
          />
        ) : (
          <Outcome v={v} name={info.name} />
        )}
        <div className="min-w-0 flex-1">
          {renaming ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (hash && (await guard(() => keeper.scenarios.rename(hash, info.name, to))))
                  setRenaming(false);
              }}
            >
              <input
                // biome-ignore lint/a11y/noAutofocus: the person just chose «Rename»
                autoFocus
                aria-label="New name"
                value={to}
                onChange={(e) => setTo(e.target.value.trim())}
                onKeyDown={(e) => e.key === "Escape" && setRenaming(false)}
                className="h-5.5 min-w-0 flex-1 rounded-md border px-2 font-mono text-ui outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              <Button type="submit" variant="soft" size="22">
                Done
              </Button>
            </form>
          ) : (
            <div className="font-mono text-caption font-medium break-all">{info.name}</div>
          )}
          {info.error ? (
            <div className="mt-0.5 text-meta text-danger">File unreadable: {info.error}</div>
          ) : (
            <div className="mt-0.5 text-meta text-muted-foreground">
              <span
                className={cn(
                  "rounded-full px-1.5 text-caption",
                  mine
                    ? "ring-1 ring-border ring-inset"
                    : "bg-agent-soft font-medium text-agent-ink",
                )}
              >
                {mine ? "yours" : SCENARIO_IN_BRANCH.mark}
              </span>
              {" · "}
              {stepsWord(info.steps)} · <span className="break-all font-mono">{info.start}</span>
              {progress}
            </div>
          )}
          {playing ? <Steps /> : v && <StopNote v={v} />}
          {error && <div className="mt-1 text-meta font-medium text-danger">{error}</div>}
          {deleting && (
            <div className="mt-1.5 flex items-center gap-1.5 text-ui">
              <span>Delete “{info.name}”?</span>
              <Button
                size="22"
                variant="danger-fill"
                onClick={async () => {
                  if (hash && (await guard(() => keeper.scenarios.remove(hash, info.name))))
                    setDeleting(false);
                }}
              >
                Delete
              </Button>
              <Button size="22" variant="ghost" onClick={() => setDeleting(false)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
        {!info.error && (
          <>
            <Button
              variant="ghost"
              size="icon-22"
              disabled={Q.active}
              aria-label={`Run ${info.name}`}
              onClick={() => void playOne(info, "all", actions)}
            >
              <Play />
            </Button>
            <Button
              variant="ghost"
              size="icon-22"
              disabled={Q.active}
              aria-label={`Step through ${info.name}`}
              onClick={() => void playOne(info, "step", actions)}
            >
              <SkipForward />
            </Button>
          </>
        )}
        {mine ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-22" aria-label={`${info.name} actions`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent variant="work" align="end">
              <DropdownMenuItem
                onSelect={() => {
                  setTo(info.name);
                  setRenaming(true);
                }}
              >
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-danger focus:text-danger"
                onSelect={() => setDeleting(true)}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span aria-hidden className="w-5.5 shrink-0" />
        )}
      </div>
    </li>
  );
}

/**
 * The section of the panel, under «Off the page»: a section that folds by its chevron (shell/FoldSection.tsx),
 * «▷ Play all» / «Stop» at the right of its head.
 */
export function ScenariosSection() {
  const { actions } = useCompare();
  const { list, listError, hash, rev } = useLayer();
  const all = useRunAll();

  // Files changed under us (a save, a rename, the agent's commit): read them again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rev` is the trigger
  useEffect(() => {
    if (hash) loadList(hash);
  }, [hash, rev]);

  return (
    <section id="scenarios" aria-label="Scenarios">
      <FoldSection
        id="scenarios"
        title="Scenarios"
        count={all.count}
        action={
          all.running ? (
            <Button variant="soft" size="22" onClick={() => actions.stopRun()}>
              <Square className="size-2.5 fill-current" />
              {SCENARIO_WORDS.stop}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="22"
              disabled={all.count === 0}
              title={all.count === 0 ? SCENARIO_WORDS.none : undefined}
              className={OFF_SAYS_WHY}
              onClick={() => void all.start()}
            >
              <Play className="size-2.5" />
              {SCENARIO_WORDS.playAll}
            </Button>
          )
        }
      >
        <ul className="m-0 list-none p-0 pb-1.5">
          {list === null && !listError && (
            <li className="px-1 py-1.5 text-ui text-muted-foreground">Reading scenarios…</li>
          )}
          {listError && (
            <li className="px-1 py-1.5 text-ui text-danger">Could not read: {listError}</li>
          )}
          {list?.length === 0 && (
            <li className="px-1 pt-1.5 pb-2 text-ui text-muted-foreground">
              No scenarios yet.{" "}
              <span className="font-medium text-foreground">“Record scenario”</span> (R) — walk the
              path to a change: it replays in both versions and goes to the agent with your
              comments. The agent can attach scenarios too.
            </li>
          )}
          {list?.map((info) => (
            <Row key={info.name} info={info} />
          ))}
        </ul>
      </FoldSection>
    </section>
  );
}
