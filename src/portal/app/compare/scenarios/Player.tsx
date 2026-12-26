// The scenario player: a strip at the foot of the site — or at its
// top, the person's choice, kept by the browser — while a scenario plays and after it ended. The
// track has a segment per step with the step's kind (sign-in, address, click, input, Enter,
// scroll, wait); passed ones are filled, the current one ringed, the one the versions parted on
// red. The site gives the strip its room, nothing covers it. The same steps in detail are under
// the scenario's line in the panel (ScenariosPanel.tsx). No rewinding: a run only goes forward — in step mode a click on a step ahead plays on through it.
import {
  ArrowDownToLine,
  ArrowDownUp,
  ArrowUpToLine,
  CornerDownLeft,
  Hourglass,
  Keyboard,
  Link,
  LogIn,
  type LucideIcon,
  MousePointerClick,
  RotateCcw,
  ServerCog,
  Square,
  TextCursorInput,
  X,
} from "lucide-react";
import { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useCompare } from "../model";
import { playOne } from "./runs";
import { type PlayerSide, playerSide } from "./side";
import {
  type AnswerRule,
  answersOf,
  countOf,
  nowOf,
  type Seg,
  type StepKind,
  trackOf,
} from "./track";
import { useWalking } from "./useAgentAutoplay";

const ICON: Record<StepKind, LucideIcon> = {
  login: LogIn,
  goto: Link,
  click: MousePointerClick,
  input: TextCursorInput,
  enter: CornerDownLeft,
  scroll: ArrowDownUp,
  wait: Hourglass,
  key: Keyboard,
  // The proxy answers an API request in a state, in both versions.
  answer: ServerCog,
};

/** A step's round sign: its kind's icon, filled when passed, ringed when current, red when failed. */
export function StepSign({ seg, className }: { seg: Seg; className?: string }) {
  const Icon = ICON[seg.kind];
  return (
    <span
      aria-hidden
      data-testid="step-sign"
      className={cn(
        "grid size-4.5 shrink-0 place-items-center rounded-full",
        seg.state === "done" && "bg-foreground text-background",
        seg.state === "cur" &&
          "text-foreground ring-2 ring-foreground ring-offset-2 ring-offset-pane",
        seg.state === "next" && "text-muted-foreground ring-1 ring-border ring-inset",
        seg.state === "bad" && "bg-danger text-danger-foreground",
        className,
      )}
    >
      <Icon className="size-2.5" strokeWidth={2.4} />
    </span>
  );
}

// ---------- where the strip lives: bottom by default, top on request ----------

export type { PlayerSide };

export function usePlayerSide(): PlayerSide {
  return useSyncExternalStore(playerSide.subscribe, playerSide.get);
}

// ---------- the note on answers set by the scenario ----------

const ANSWERS_NOT_COMPARED =
  "API items for these requests are not compared while the scenario runs";

/**
 * Under the track while the run holds answers set by `answer` steps: one rule in full, several as
 * «Answers set · N» with the list on a click. Gone with the run.
 */
function AnswerNote({ rules, at }: { rules: AnswerRule[]; at: PlayerSide }) {
  const [open, setOpen] = useState(false);
  if (rules.length === 0) return null;
  const [only] = rules;
  const chip =
    "inline-flex h-5 items-center gap-1.5 rounded-full bg-sunk px-2 text-meta font-medium whitespace-nowrap text-foreground ring-1 ring-border ring-inset";
  return (
    <div
      className="relative flex basis-full flex-wrap items-center gap-x-2.5 gap-y-1 text-meta text-muted-foreground"
      data-testid="answers-note"
    >
      {rules.length === 1 && only ? (
        <span className={chip}>
          <span aria-hidden className="size-2 rounded-full bg-agent" />
          Answer set ·{" "}
          <b className="font-mono text-caption font-medium">
            {only.request} → {only.state}
          </b>
        </span>
      ) : (
        <button
          type="button"
          className={cn(chip, "cursor-pointer")}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden className="size-2 rounded-full bg-agent" />
          Answers set · {rules.length} {open ? "▴" : "▾"}
        </button>
      )}
      <span>{ANSWERS_NOT_COMPARED}</span>
      {open && rules.length > 1 && (
        <section
          aria-label="Answers set"
          className={cn(
            "absolute left-0 z-20 w-[min(400px,100%)] rounded-lg bg-pane p-2.5 text-ui text-foreground shadow-lift",
            at === "bottom" ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          <div className="mb-1.5 font-medium">Answers set · {rules.length}</div>
          {rules.map((r) => (
            <div key={r.request} className="py-0.5">
              <b className="font-mono text-caption font-medium">{r.request}</b> → {r.state}
            </div>
          ))}
          <div className="mt-2 border-t pt-2 text-meta text-muted-foreground">
            {ANSWERS_NOT_COMPARED}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------- the strip ----------

/** What the strip shows: the scenario now playing, or the last one until it is put away. */
function usePlayed() {
  const { state } = useCompare();
  const Q = state.scenarios;
  const run = state.run;
  const name = run?.goal.kind === "scenario" ? run.goal.name : null;
  // The session keeps the last scenario played after the queue ends (`QueueView.last`).
  const item = Q.last?.item;
  // «Open» (the branch map, the review opening on its first item) plays a jump to an address
  // with no steps of its own: that is not a scenario, nothing to show.
  // Nor is the way to a change of a branch told as reasons: it is shown on the site itself (ShowGlass.tsx).
  if (!run || !item || name !== item.name || item.steps.length === 0 || item.show) return null;
  return { item, login: Q.last?.login ?? false, run, Q };
}

export function Player({ at }: { at: PlayerSide }) {
  const { actions } = useCompare();
  const side = usePlayerSide();
  const played = usePlayed();
  // The agent's scenario walked by the screen itself: its plate over the canvas speaks while it plays.
  const quiet = useWalking();
  // Put away by ✕ (or by itself after a pass): the key of that run.
  const [gone, setGone] = useState<string | null>(null);
  const status = played?.run.status;
  const key = played ? `${played.item.name}|${played.Q.summary?.id ?? "-"}|${played.Q.index}` : "";
  const live = status?.state === "running";
  // Of an agent's trial the screen keeps no verdict: what came of it is in the run's own summary.
  const verdict = played?.item.trial
    ? played.Q.summary?.results.find((r) => r.name === played.item.name)
    : played?.Q.verdicts[played.item.name];
  const passed = !live && status?.state === "done" && verdict?.ok !== false;
  useEffect(() => {
    if (!passed) return;
    const t = window.setTimeout(() => setGone(key), 3000);
    return () => window.clearTimeout(t);
  }, [passed, key]);

  if (at !== side || !played || !status || quiet || (!live && gone === key)) return null;
  const { item, login, Q } = played;
  const segs = trackOf(item, status, login);
  const now = nowOf(item, status, live ? undefined : verdict);
  const paused = status.state === "running" && status.paused;
  const queue = Q.active && Q.length > 1 ? `scenario ${Q.index + 1} of ${Q.length}` : null;
  // A step ahead of the paused one is a button: play on up to it. The trail counts without
  // the sign-in segment, which is the first on the track when there is one.
  const lead = segs[0]?.kind === "login" ? 1 : 0;
  const step = Q.active && Q.mode === "step" ? "step by step" : null;
  const answers = live ? answersOf(item, status) : [];

  return (
    <div
      role="status"
      data-player={live ? "running" : status.state}
      data-testid={`player:${live ? "running" : status.state}`}
      className={cn(
        "relative flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 bg-pane px-2.5 py-1.75 text-meta",
        at === "bottom" ? "border-t" : "border-b",
      )}
    >
      {live ? (
        <Button variant="soft" size="22" onClick={() => actions.stopRun()}>
          <Square className="size-2.5 fill-current" />
          Stop
        </Button>
      ) : (
        <Button variant="soft" size="22" onClick={() => void playOne(item, "all", actions)}>
          <RotateCcw />
          Again
        </Button>
      )}
      <span className="font-mono font-medium whitespace-nowrap">
        {item.name}
        {(queue || step) && (
          <span className="font-sans font-normal text-muted-foreground">
            {" · "}
            {[queue, step].filter(Boolean).join(" · ")}
          </span>
        )}
      </span>
      <ol className="m-0 flex list-none items-center p-0" aria-label="Scenario steps">
        {segs.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the steps of one scenario, in order
          <Fragment key={i}>
            {i > 0 && (
              <span
                aria-hidden
                className={cn("h-0.5 w-2.25", s.state === "next" ? "bg-border" : "bg-foreground")}
              />
            )}
            <li>
              <Tooltip>
                <TooltipTrigger asChild>
                  {paused && s.state === "next" ? (
                    <button
                      type="button"
                      className="block cursor-pointer rounded-full"
                      aria-label={`Run to step ${i + 1}: ${s.label}`}
                      onClick={() => actions.stepTo(i - lead)}
                    >
                      <StepSign seg={s} />
                    </button>
                  ) : (
                    <span className="block">
                      <StepSign seg={s} />
                    </span>
                  )}
                </TooltipTrigger>
                <TooltipContent>
                  {paused && s.state === "next" ? "Run to: " : ""}
                  {i + 1} · {s.label}
                </TooltipContent>
              </Tooltip>
            </li>
          </Fragment>
        ))}
      </ol>
      <span
        className={cn("min-w-0 flex-1 truncate font-medium", now.bad && "text-danger")}
        data-player-now
        data-testid="player-now"
      >
        {now.text}
      </span>
      {live && (
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">
          {countOf(item, status)}
        </span>
      )}
      {paused && (
        <>
          <Button variant="pri" size="22" onClick={() => actions.nextStep()}>
            Step ▸
          </Button>
          <Button variant="soft" size="22" onClick={() => actions.nextStep(true)}>
            To the end
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="icon-22"
        aria-label={at === "bottom" ? "Player to top" : "Player to bottom"}
        title={at === "bottom" ? "Player to top" : "Player to bottom"}
        onClick={() => playerSide.set(at === "bottom" ? "top" : "bottom")}
      >
        {at === "bottom" ? <ArrowUpToLine /> : <ArrowDownToLine />}
      </Button>
      {!live && (
        <Button
          variant="ghost"
          size="icon-22"
          aria-label="Hide player"
          onClick={() => setGone(key)}
        >
          <X />
        </Button>
      )}
      <AnswerNote rules={answers} at={at} />
    </div>
  );
}
