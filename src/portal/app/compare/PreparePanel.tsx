// The agent's window until the review is ready: the steps of getting it ready (prepare.ts) and one button. On a wide window
// the compare screen takes its place by itself; on a narrow one — the browser pane of the agent's app, where two versions
// side by side have no room — the button opens the review in the person's own browser. Nobody is locked in: «Open now» is
// there while the steps go on. The environments' own page is under a quiet line, shut.
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { StateIcon, StepMark } from "@/components/work";
import { cn } from "@/lib/utils";
import { PREPARE } from "../../../text/prepare-words.js";
import { reviewAddress } from "../../../text/review-address.js";
import type { Pair } from "../../../types.js";
import { keeper } from "../../keeper";
import { dur } from "../pairs/format";
import { PairStatusBody } from "../pairs/PairStatusBody";
import { Fold } from "../pairs/parts";
import { useNow } from "../pairs/status-parts";
import { Canvas } from "../shell/Canvas";
import { useWorkspace } from "../shell/layout";
import { ThemeButton } from "../theme";
import type { PrepareStep } from "./prepare";
import { usePrepare } from "./use-prepare";

function StepRow({ step: s }: { step: PrepareStep }) {
  return (
    <li
      data-step={s.id}
      data-state={s.state}
      className="flex items-start gap-3 border-b py-2.75"
      aria-current={s.state === "now" ? "step" : undefined}
    >
      <StepMark state={s.state} />
      <div className="min-w-0 flex-1">
        <div className={cn("text-sm font-medium", s.state === "wait" && "text-muted-foreground")}>
          <span className="sr-only">{s.said ?? PREPARE.said[s.state]} </span>
          {s.name}
          {s.since !== undefined && <SoFar since={s.since} />}
        </div>
        {s.note && <div className="mt-0.5 text-ui break-words text-muted-foreground">{s.note}</div>}
      </div>
      {s.time && (
        <span className="shrink-0 pt-0.5 font-mono text-ui text-muted-foreground">{s.time}</span>
      )}
    </li>
  );
}

/** How long a step has gone on, beside its words: at the row's end nobody read it. Alone what is drawn anew each second. */
function SoFar({ since }: { since: number }) {
  const now = useNow(true);
  return (
    <span
      aria-hidden
      data-testid="so-far"
      className="ml-2.5 inline-block rounded-full bg-side-branch-soft px-2 font-semibold whitespace-nowrap text-side-branch-ink tabular-nums"
    >
      {PREPARE.soFar(dur(Math.max(0, now - since)))}
    </span>
  );
}

/** `onEnter` — the compare screen takes the panel's place in this window. */
export function PreparePanel({
  pair,
  strip,
  onEnter,
}: {
  pair: Pair;
  strip: ReactNode;
  onEnter: () => void;
}) {
  const { narrow } = useWorkspace();
  const shown = usePrepare(pair);
  const [details, setDetails] = useState(false);
  const [asked, setAsked] = useState<"no" | "opened" | { failed: string }>("no");
  const ready = shown.view === "panel" && shown.ready;
  // The agent stopped, both versions are up: nothing more comes by itself, the button is the person's.
  const stopped = shown.view === "panel" && shown.stopped === true;
  const opens = ready || stopped;
  // Wide and ready: the review comes by itself — unless the person is reading the details, then by the button.
  const enters = ready && !narrow && !details;
  useLayoutEffect(() => {
    if (enters) onEnter();
  }, [enters, onEnter]);
  useEffect(() => {
    document.title = `${pair.branch} · Twinfork`;
  }, [pair.branch]);

  /** `now` — before the steps are done: the window that opens goes straight to the comparison, not to these steps again. */
  const openOut = (now: boolean) =>
    keeper.pairs.openReview(pair.hash, now).then(
      () => setAsked("opened"),
      (e: Error) => setAsked({ failed: e.message }),
    );
  const open = (now: boolean) => (narrow ? () => void openOut(now) : onEnter);

  if (enters || shown.view === "status") return null;
  return (
    <Canvas>
      {strip}
      <header className="flex h-10 shrink-0 items-center gap-2 border-b pr-1.5 pl-3">
        <StateIcon state={pair.status} />
        <span className="max-w-3/5 shrink-0 truncate font-mono text-ui font-medium">
          {pair.branch}
        </span>
        <span className="min-w-0 flex-1 truncate text-ui text-muted-foreground">
          {pair.subject}
        </span>
        <ThemeButton className="size-5.5 rounded-md [&_svg]:size-3.25" />
      </header>
      {shown.view === "loading" ? (
        <h1 className="m-auto text-title font-semibold">Loading…</h1>
      ) : (
        <div data-testid="prepare" className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-140 flex-col px-9 py-9">
            <h1 className="text-xl font-bold" aria-live="polite">
              {ready ? PREPARE.readyTitle : PREPARE.title}
            </h1>
            <ol className="m-0 mt-2 list-none p-0">
              {shown.steps.map((s) => (
                <StepRow key={s.id} step={s} />
              ))}
            </ol>
            <Button
              variant={opens ? "pri" : "soft"}
              size="lg"
              className="mt-5.5 h-11 w-full rounded-lg font-semibold"
              disabled={!opens}
              onClick={open(!ready)}
            >
              {narrow && opens ? PREPARE.openOut : PREPARE.open}
            </Button>
            <Caption opens={opens} stopped={stopped} narrow={narrow} asked={asked} pair={pair} />
            {!opens && (
              <Button variant="ghost" size="24" className="mt-1 self-center" onClick={open(true)}>
                {PREPARE.openNow}
              </Button>
            )}
            <Fold
              label={PREPARE.details}
              open={details}
              onToggle={() => setDetails(!details)}
              className="mt-7"
              data-testid="prepare-details"
            >
              <div className="overflow-hidden rounded-md ring-1 ring-border ring-inset">
                <PairStatusBody hash={pair.hash} inPanel />
              </div>
            </Fold>
          </div>
        </div>
      )}
    </Canvas>
  );
}

/** What the button does, or what came of it. */
function Caption({
  opens,
  stopped,
  narrow,
  asked,
  pair,
}: {
  opens: boolean;
  stopped: boolean;
  narrow: boolean;
  asked: "no" | "opened" | { failed: string };
  pair: Pair;
}) {
  const failed = typeof asked === "object";
  const words = failed
    ? PREPARE.notOpened(asked.failed, reviewAddress(location.origin, pair.branch))
    : asked === "opened"
      ? PREPARE.opened
      : !opens
        ? PREPARE.notYet
        : narrow
          ? PREPARE.opensOut
          : "";
  return (
    <p
      role="status"
      data-testid="prepare-caption"
      className={cn(
        "mt-2.5 text-center text-ui break-words",
        failed ? "text-danger" : "text-muted-foreground",
      )}
    >
      {/* The step says it on screen; here it is told to a screen reader as it comes. */}
      {stopped && asked === "no" && <span className="sr-only">{PREPARE.told.stopped}. </span>}
      {words}
    </p>
  );
}
