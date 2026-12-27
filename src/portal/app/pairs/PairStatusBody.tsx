// A review's status, without a page around it a head of 40 — the state's icon, the branch in
// mono, the commit's subject, the tags, and at the right the buttons («Stop environments», «⋯», «Open review»; a
// stopped review has «Start environments» instead) — and under it the state in words, the steps of both versions in
// two columns, a log's tail as a dark block. A review that is ready has the tabs «URLs / Steps / Logs»; one that is
// starting, stopped or failed has the steps alone («Restart from step …» is the one
// primary button on a failed one). The body takes its width from its container (`@container`), so the same body is
// the canvas's status on a wide window and the narrow window's page (PairStatusPage.tsx). The review's login is
// not chosen here: a review opens signed in, a guest comes through the toolbar's login menu.

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StateIcon } from "@/components/work";
import { cn } from "@/lib/utils";
import { FAILING_TAIL, failingLines, failingTitle } from "../../../text/failing-words.js";
import { END } from "../../../text/review-words.js";
import { REVIEW_WORD, STATUS_WORD } from "../../../text/shell-words.js";
import { START_WORDS } from "../../../text/start-words.js";
import { followsStopped, opensRounds, type Pair } from "../../../types.js";
import { LimitDialog } from "../branches/LimitDialog";
import { useStartReview } from "../branches/start";
import { Link, navigate } from "../router";
import { AgentMessage } from "./AgentMessage";
import { ActionError, pairScope } from "./action-errors";
import { agentMessage, setupFailure } from "./agent-message.js";
import {
  currentStep,
  dur,
  failedStep,
  hasDb,
  LIVENESS,
  SIDE_NAMES,
  STEP_NAMES,
  short,
  startedAt,
  upIn,
} from "./format";
import { Fold, ReviewMenu } from "./parts";
import { Logs, SideSteps, Sides, useNow, Versions } from "./status-parts";
import { actOnPair, setAutoFollow, usePairs } from "./store";

type Tab = "versions" | "steps" | "logs";
const TABS: Tab[] = ["versions", "steps", "logs"];

/** A small outlined pill next to the subject: «Branch deleted», «New commit 3a91c20 not picked up». */
function Tag({ danger, children }: { danger?: boolean; children: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-4.5 shrink-0 items-center rounded-full px-2 text-caption ring-1 ring-inset",
        danger ? "text-danger ring-danger/40" : "text-foreground ring-border",
      )}
    >
      {children}
    </span>
  );
}

/** «Ready», «Starting · postgres · 0:31», «Step failed: migrations», «Stopped» — the head word and what follows. */
function Title({ pair: p, elapsed }: { pair: Pair; elapsed: string }) {
  const step = currentStep(p);
  const failed = failedStep(p);
  if (setupFailure(p)) {
    return (
      <h1 className="text-lg font-semibold" data-testid="status-title">
        {START_WORDS.notStarted}
      </h1>
    );
  }
  const rest =
    p.status === "starting"
      ? [step && STEP_NAMES[step.id].toLowerCase(), elapsed].filter(Boolean).join(" · ")
      : p.status === "failed" && failed
        ? STEP_NAMES[failed.id].toLowerCase()
        : "";
  const head = isMergedOver(p)
    ? END.merged.title
    : { starting: "Starting", ready: "Ready", failed: "Step failed:", stopped: "Stopped" }[
        p.status
      ];
  return (
    <h1 className="text-lg font-semibold" data-testid="status-title">
      <span className={cn(p.status === "failed" && "text-danger")}>{head}</span>
      {rest && (
        <span className={cn(p.status === "failed" ? "" : "font-normal text-muted-foreground")}>
          {p.status === "starting" ? " · " : " "}
          {rest}
        </span>
      )}
    </h1>
  );
}

/**
 * Merged, and its versions stopped: the review is over, nothing here calls the person back to it. One merged here stays
 * over when its branch is deleted or gets a commit of the agent's own files alone; with new code on the branch it is not.
 */
const isMergedOver = (p: Pair) =>
  p.status === "stopped" &&
  (p.liveness === "merged" ||
    (!!p.mergeStopped && p.liveness !== "reset" && !p.behind?.branch && !p.follow));

/** The next work opens here by itself (`END.merged.over`): on a branch that is gone it cannot. */
const nextWork = (p: Pair) => p.liveness !== "branch-gone" && opensRounds(p);

/** «Follow the branch»: one switch, and what it does said under it. */
function FollowSwitch({ pair: p }: { pair: Pair }) {
  const on = followsStopped(p);
  const [busy, setBusy] = useState(false);
  // A deleted branch has no next commit: nothing to switch. Its agent's folder gone, it is followed; merged
  // or set back to main, the agent's next commit is a round again.
  if (p.liveness === "branch-gone") return null;
  return (
    <label
      htmlFor={`follow-${p.hash}`}
      className="flex items-start gap-2.5 text-ui"
      data-testid="follow-switch"
      data-on={on}
    >
      <Switch
        id={`follow-${p.hash}`}
        size="sm"
        className="mt-0.5"
        checked={on}
        disabled={busy}
        onCheckedChange={(next) => {
          setBusy(true);
          void setAutoFollow(p.hash, next).finally(() => setBusy(false));
        }}
      />
      <span className="flex flex-col gap-0.5">
        <b className="font-medium">{STATUS_WORD.follow.label}</b>
        <span className="text-muted-foreground">
          {on ? STATUS_WORD.follow.on : STATUS_WORD.follow.off}
        </span>
      </span>
    </label>
  );
}

/** The head: who the review is, its tags, and the buttons that act on its environments. */
function Head({
  pair: p,
  busy,
  quiet,
  opens,
  onAct,
}: {
  pair: Pair;
  busy: boolean;
  /** The message for the agent is the way on: «Open review» steps back. */
  quiet: boolean;
  /** «Open review» is here. */
  opens: boolean;
  onAct: (what: "stop" | "delete") => void;
}) {
  // «Start environments» is a start like «Start review»: over the limit it asks first.
  const start = useStartReview();
  const live = LIVENESS[p.liveness];
  const stopped = p.status === "stopped";
  return (
    <header
      data-testid="status-head"
      className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-3 py-1.5"
    >
      <div className="flex min-w-0 flex-[1_1_15rem] items-center gap-2">
        <StateIcon state={p.status} />
        <span className="shrink-0 font-mono text-ui font-medium">{p.branch}</span>
        <span className="min-w-0 truncate text-ui text-muted-foreground">{p.subject}</span>
        {live && <Tag>{live}</Tag>}
        {p.follow && (
          <span data-follow={p.follow.tip}>
            <Tag danger>{REVIEW_WORD.followed(short(p.follow.tip))}</Tag>
          </span>
        )}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {stopped ? (
          <Button
            variant={isMergedOver(p) ? "soft" : "pri"}
            size="24"
            disabled={busy || !!start.busy}
            onClick={() => void start.restart(p.hash, p.branch)}
          >
            {STATUS_WORD.start}
          </Button>
        ) : (
          <Button variant="soft" size="24" disabled={busy} onClick={() => onAct("stop")}>
            {STATUS_WORD.stop}
          </Button>
        )}
        <ReviewMenu branch={p.branch} disabled={busy} onDelete={() => onAct("delete")} />
        {opens && p.status === "ready" && (
          <Button variant={quiet ? "soft" : "pri"} size="24" asChild>
            <Link href={`/pair/${p.hash}/compare`}>{STATUS_WORD.openReview}</Link>
          </Button>
        )}
        {opens && p.status === "starting" && (
          <Button variant="pri" size="24" disabled>
            {STATUS_WORD.openReview}
          </Button>
        )}
      </div>
      <LimitDialog start={start} />
    </header>
  );
}

/** A quiet plaque on the sunk level: what is true of the review now. */
function Plaque({ children, danger }: { children: ReactNode; danger?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-md px-2.5 py-2 text-ui leading-snug break-words",
        danger ? "bg-danger/10 ring-1 ring-danger/30 ring-inset" : "bg-sunk",
      )}
    >
      {children}
    </div>
  );
}

/** The steps under the prompt of a project that did not start, or of a review that is over: there for whoever wants them, shut. */
function FoldedSteps({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Fold
      label={START_WORDS.stepsAndLogs}
      open={open}
      onToggle={() => setOpen(!open)}
      data-testid="setup-steps"
    >
      {children}
    </Fold>
  );
}

/** `inPanel` — under the steps of getting the review ready, which have the button that opens it: none here. */
export function PairStatusBody({ hash, inPanel = false }: { hash: string; inPanel?: boolean }) {
  const { pairs, loaded } = usePairs();
  const p = pairs.get(hash);
  if (!p) {
    return (
      <div data-testid="pair-status" className="@container flex min-h-0 flex-1 flex-col">
        {loaded && <p className="p-4 text-ui text-muted-foreground">{STATUS_WORD.notFound}</p>}
      </div>
    );
  }
  return <Status pair={p} inPanel={inPanel} />;
}

function Status({ pair: p, inPanel }: { pair: Pair; inPanel: boolean }) {
  const [tab, setTab] = useState<Tab>("versions");
  // undefined: not chosen yet, so the failed step is open; "": chosen to show none.
  const [openKey, setOpenKey] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const failed = failedStep(p);
  const open = openKey ?? (failed ? `${failed.side}:${failed.id}` : "");
  const now = useNow(p.status === "starting");

  const act = async (what: "stop" | "delete") => {
    setBusy(true);
    const done = await actOnPair(p.hash, what);
    setBusy(false);
    // A removal the keeper refused leaves the review where it is, with the reason at its head.
    if (done && what === "delete") navigate("/");
  };

  const start = startedAt(p);
  const upMs = upIn(p);
  const took = upMs === null ? "" : ` Up in ${dur(upMs)}.`;
  const elapsed = p.status === "starting" && start !== null ? dur(now - start) : "";
  const ready = p.status === "ready";
  const over = isMergedOver(p);
  const failing = { base: p.sides.base.failing, branch: p.sides.branch.failing };
  const failingHead = ready ? failingTitle(failing) : null;
  // An older commit's screen sends nothing: the review takes words for the latest commit only.
  const message = p.older ? null : agentMessage(p, (id) => STEP_NAMES[id]);
  const setup = message ? setupFailure(p) : null;

  const steps = (
    <Sides>
      {(["base", "branch"] as const).map((side) => (
        <SideSteps
          key={side}
          pair={p}
          side={side}
          now={now}
          open={open}
          onOpen={(key) => setOpenKey(open === key ? "" : key)}
          quiet={message !== null}
          onRetry={() => setOpenKey("")}
        />
      ))}
    </Sides>
  );

  return (
    <div
      data-testid="pair-status"
      data-state={p.status}
      className="@container flex min-h-0 flex-1 flex-col"
    >
      <Head pair={p} busy={busy} quiet={message !== null} opens={!inPanel} onAct={act} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-185 flex-col gap-3 px-4 py-4">
          <Title pair={p} elapsed={elapsed} />
          {over && (
            <div className="flex flex-col gap-2 text-ui leading-snug">
              <p className="font-semibold">{END.merged.over(nextWork(p))}</p>
              <p className="text-muted-foreground">{END.merged.record(p.branch)}</p>
            </div>
          )}
          <FollowSwitch pair={p} />
          <ActionError scope={pairScope(p.hash)} />
          {setup && message && (
            <div className="rounded-md bg-sunk px-4 py-3.5 text-ui leading-snug break-words ring-1 ring-danger/30 ring-inset">
              <b className="font-medium" data-testid="setup-failed">
                {START_WORDS.title(setup.step.id, setup.step.error)}
              </b>
              <p className="mt-1 text-muted-foreground">{START_WORDS.why(setup.both)}</p>
              <AgentMessage key={message} hash={p.hash} message={message} setup />
            </div>
          )}
          {failed && !setup && (
            <Plaque danger>
              <b className="font-medium">
                {SIDE_NAMES[failed.side]} · {STEP_NAMES[failed.id]}:
              </b>{" "}
              {failed.error || "step failed"}
              {message && <AgentMessage key={message} hash={p.hash} message={message} />}
            </Plaque>
          )}
          {p.follow && (
            <p className="text-ui leading-snug text-danger">
              {STATUS_WORD.followed(p.follow.error)}
            </p>
          )}
          {ready && failingHead && (
            <Plaque danger>
              <div data-testid="pair-failing">
                <b className="font-medium">{failingHead}.</b>
                {took}
                {failingLines(failing).map((l) => (
                  <p key={l} className="mt-1 font-mono text-[0.92em]">
                    {l}
                  </p>
                ))}
                <p className="mt-1">{FAILING_TAIL}</p>
              </div>
              {message && <AgentMessage key={message} hash={p.hash} message={message} />}
            </Plaque>
          )}
          {ready && !failingHead && (
            <Plaque>
              <b className="font-medium">{STATUS_WORD.respond}</b>
              {took}
            </Plaque>
          )}
          {p.status === "starting" && (
            <Plaque>
              <b className="font-medium">{STATUS_WORD.startingTitle}</b>{" "}
              {hasDb(p) ? STATUS_WORD.startingWithDb : STATUS_WORD.startingNoDb}{" "}
              {STATUS_WORD.startingEnd}
            </Plaque>
          )}
          {p.status === "stopped" && !over && <Plaque>{STATUS_WORD.stopped}</Plaque>}
          {ready ? (
            <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-3">
              <TabsList variant="pill">
                {TABS.map((t) => (
                  <TabsTrigger key={t} value={t}>
                    {STATUS_WORD.tabs[t]}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="versions" className="flex flex-col gap-3">
                <Versions pair={p} />
              </TabsContent>
              <TabsContent value="steps">{steps}</TabsContent>
              <TabsContent value="logs">
                <Logs pair={p} />
              </TabsContent>
            </Tabs>
          ) : setup || over ? (
            <FoldedSteps>{steps}</FoldedSteps>
          ) : (
            steps
          )}
        </div>
      </div>
    </div>
  );
}
