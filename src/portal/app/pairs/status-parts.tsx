// The pieces of a review's status the steps of a version — two columns, a step opens on a click into its command, the
// tail of its log (a dark block) and «Full log» —, the addresses of the versions, the logs. The status body
// (PairStatusBody.tsx) composes them.
import { Check, Minus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { StateIcon } from "@/components/work";
import { cn } from "@/lib/utils";
import { STATUS_WORD } from "../../../text/shell-words.js";
import type { Pair, Side, Step } from "../../../types.js";
import { keeper } from "../../keeper.js";
import { SIDE_BG } from "../compare/kinds";
import { ActionError } from "./action-errors";
import { hasDb, SIDE_NAMES, STEP_NAMES, short, stepTime } from "./format";
import { retryStep, stepScope } from "./store";

/** Re-renders every second while `on`, for the running timers. */
export function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** Two versions side by side where the container has room (`@xl`), one under the other where it has not. */
export function Sides({ children }: { children: ReactNode }) {
  return <div className="grid items-start gap-4 @xl:grid-cols-2">{children}</div>;
}

/** The dark block of a log (frames: dark in both themes). */
const LOG_BLOCK =
  "m-0 overflow-auto rounded-lg bg-neutral-950 px-3 py-2.5 font-mono text-meta leading-normal break-words whitespace-pre-wrap text-neutral-200";

function StepIcon({ state }: { state: Step["state"] }) {
  switch (state) {
    case "done":
      return (
        <Check aria-hidden className="size-3.25 shrink-0 text-muted-foreground" strokeWidth={2} />
      );
    case "failed":
      return <StateIcon state="failed" />;
    case "running":
      return <StateIcon state="starting" />;
    case "skipped":
      return <Minus aria-hidden className="size-3.25 shrink-0 text-muted-foreground" />;
    default:
      return <StateIcon state="stopped" />;
  }
}

function StepDetail({
  pair: p,
  side,
  step: s,
  quiet,
  onRetry,
}: {
  pair: Pair;
  side: Side;
  step: Step;
  /** Another button above is the way on: the restart steps back. */
  quiet: boolean;
  onRetry: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="pt-0.5 pb-2.5 pl-5.5">
      {s.command && (
        <div className="mb-1.5 break-all font-mono text-caption text-muted-foreground">
          {s.command}
        </div>
      )}
      <pre className={cn(LOG_BLOCK, "max-h-90")}>{s.tail.join("\n") || STATUS_WORD.noOutput}</pre>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {/* A stopped review comes back by «Start» alone: no restart of one step there. */}
        {s.state === "failed" && p.status !== "stopped" && (
          <Button
            variant={quiet ? "soft" : "pri"}
            size="24"
            className="h-auto min-h-6 whitespace-normal py-1"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const done = await retryStep(p.hash, side, s.id);
              setBusy(false);
              // Refused: the step stays open, the reason is under its button.
              if (done) onRetry();
            }}
          >
            {STATUS_WORD.restart(STEP_NAMES[s.id])}
          </Button>
        )}
        <Button variant="ghost" size="24" asChild>
          <a target="_blank" rel="noreferrer" href={keeper.pairs.logUrl(p.hash, `${side}/${s.id}`)}>
            {STATUS_WORD.fullLog}
          </a>
        </Button>
        <ActionError scope={stepScope(p.hash, side, s.id)} className="w-full" />
      </div>
    </div>
  );
}

/** The seven steps of a version: the head names the version, its commit and its Postgres port. */
export function SideSteps({
  pair: p,
  side,
  now,
  open,
  onOpen,
  quiet,
  onRetry,
}: {
  pair: Pair;
  side: Side;
  now: number;
  quiet: boolean;
  /** The key of the step that is open: `<side>:<step>`; "" — none. */
  open: string;
  onOpen: (key: string) => void;
  onRetry: () => void;
}) {
  const st = p.sides[side];
  const pg = hasDb(p) ? ` · pg :${st.dbPort}` : "";
  return (
    <section data-testid={`side:${side}`}>
      <div className="flex items-center gap-1.5 pb-1.5 text-ui">
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", SIDE_BG[side])} />
        <b className="font-medium">{SIDE_NAMES[side]}</b>
        <span className="font-mono text-caption text-muted-foreground">
          {short(st.sha)}
          {pg}
        </span>
      </div>
      {st.steps.map((s) => {
        const key = `${side}:${s.id}`;
        const isOpen = open === key;
        return (
          <div key={s.id} className="border-b last:border-b-0">
            <button
              type="button"
              disabled={s.state === "pending"}
              onClick={() => onOpen(key)}
              className={cn(
                "flex h-7 w-full items-center gap-2 rounded-sm text-left text-ui enabled:cursor-pointer",
                s.state === "pending" && "text-muted-foreground",
                s.state === "running" && "font-medium",
                s.state === "failed" && "text-danger",
              )}
            >
              <StepIcon state={s.state} />
              <span className="min-w-0 flex-1 truncate">{STEP_NAMES[s.id]}</span>
              <span
                className={cn(
                  "shrink-0 font-mono text-caption text-muted-foreground tabular-nums",
                  s.state === "running" && "text-foreground",
                  s.state === "failed" && "text-danger",
                )}
              >
                {stepTime(s, now)}
              </span>
            </button>
            {isOpen && <StepDetail pair={p} side={side} step={s} quiet={quiet} onRetry={onRetry} />}
          </div>
        );
      })}
    </section>
  );
}

/** «URLs»: where each version listens, and how to find its worktree and its Postgres. */
export function Versions({ pair: p }: { pair: Pair }) {
  const db = hasDb(p);
  return (
    <>
      <Sides>
        {(["base", "branch"] as const).map((side) => {
          const st = p.sides[side];
          return (
            <section key={side}>
              <div className="flex items-center gap-1.5 pb-1.5 text-ui">
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", SIDE_BG[side])} />
                <b className="font-medium">{SIDE_NAMES[side]}</b>
                <span className="font-mono text-caption text-muted-foreground">
                  {short(st.sha)}
                </span>
              </div>
              {Object.entries(st.ports).map(([name, port]) => (
                <div key={name} className="flex h-7 items-center gap-2 border-b text-ui">
                  <span className="min-w-11 font-medium">{name}</span>
                  <a
                    href={`http://localhost:${port}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-meta underline decoration-muted-foreground/50 hover:decoration-foreground"
                  >
                    localhost:{port}
                  </a>
                </div>
              ))}
              {db && (
                <div className="flex h-7 items-center gap-2 text-ui">
                  <span className="min-w-11 font-medium">pg</span>
                  <span className="font-mono text-meta text-muted-foreground">
                    localhost:{st.dbPort}
                  </span>
                </div>
              )}
            </section>
          );
        })}
      </Sides>
      <p className="font-mono text-caption leading-relaxed break-all text-muted-foreground">
        Worktrees are locked with “twinfork review {p.branch} (base|branch)”
        {db && (
          <>
            <br />
            Postgres in the process list: twinfork-{p.hash}-base, twinfork-{p.hash}-branch
          </>
        )}
      </p>
    </>
  );
}

/** «Logs»: a log of a step or of a server, chosen from a list; the end of it is shown. */
export function Logs({ pair: p }: { pair: Pair }) {
  const names: Array<[string, string]> = [];
  for (const side of ["base", "branch"] as const) {
    for (const s of p.sides[side].steps)
      if (s.state !== "pending")
        names.push([`${side}/${s.id}`, `${SIDE_NAMES[side]} · ${STEP_NAMES[s.id]}`]);
    for (const n of Object.keys(p.sides[side].ports))
      names.push([`${side}/service-${n}`, `${SIDE_NAMES[side]} · server ${n}`]);
  }
  const [chosen, setChosen] = useState("");
  const name = chosen || names.at(-1)?.[0] || "";
  const [text, setText] = useState<string>(STATUS_WORD.logsLoading);
  const view = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!name) return;
    let live = true;
    setText(STATUS_WORD.logsLoading);
    keeper.pairs.log(p.hash, name).then((t) => {
      if (!live) return;
      setText(t || STATUS_WORD.logsEmpty);
    });
    return () => {
      live = false;
    };
  }, [p.hash, name]);

  // Show the end of the log, where the news is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll after every text change
  useEffect(() => {
    if (view.current) view.current.scrollTop = view.current.scrollHeight;
  }, [text]);

  return (
    <div className="flex flex-col gap-2">
      <select
        value={name}
        onChange={(e) => setChosen(e.target.value)}
        className="h-6 w-fit max-w-full rounded-md bg-sunk px-1.5 text-ui ring-1 ring-border outline-none ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {names.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <pre ref={view} className={cn(LOG_BLOCK, "max-h-[60dvh]")}>
        {text}
      </pre>
    </div>
  );
}
