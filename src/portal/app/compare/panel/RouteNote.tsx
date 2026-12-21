// The way to an item that is not on screen: how far the walk to it is, or where it stopped and why — under whatever stands
// for the item: its card, its row under «Earlier states», its group's chips.
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Entry } from "../../../../compare/list.js";
import type { AskedAgain } from "../../../../compare/steps.js";
import { ASKED_AGAIN, EARLIER } from "../../../../text/review-words.js";
import { type CompareState, useCompare } from "../model";
import { ACTS } from "../review/ItemActions";

/** The route status shown at an entry: the run's, while that entry is its goal. */
export function routeStatusOf(run: CompareState["run"], uid: string) {
  return run?.goal.kind === "entry" && run.goal.uid === uid ? run.status : null;
}

/** A route on its way, or where it stopped and why — under the entry it was going to. */
export function RouteNote({ entry }: { entry: Pick<Entry, "uid" | "left"> }) {
  const { state, actions } = useCompare();
  const st = routeStatusOf(state.run, entry.uid);
  if (!st) return null;
  if (st.state === "done")
    return st.answer ? <AnswerNote uid={entry.uid} answer={st.answer} /> : null;
  if (st.state === "running") {
    const share = st.of ? Math.round((st.step / st.of) * 100) : 0;
    return (
      <span
        className="mt-1.75 flex items-center gap-2 text-meta text-foreground"
        data-route="running"
      >
        {st.phase === "login"
          ? "Going to the item · logging in…"
          : `Going to the item · step ${st.step + 1} of ${st.of}`}
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-sunk ring-1 ring-border ring-inset">
          <span
            className="block h-full bg-foreground"
            style={{ width: `${Math.max(8, share)}%` }}
          />
        </span>
      </span>
    );
  }
  return (
    <span
      className="mt-1.75 block rounded-lg bg-sunk px-2 py-1.5 text-meta ring-1 ring-border ring-inset"
      data-route="stopped"
    >
      <span className="block font-medium">
        {st.at >= st.of
          ? "Route done, item not there"
          : `Route stopped at step ${st.at + 1} of ${st.of}`}
      </span>
      <span className="mt-0.5 block font-medium">
        ✕ {st.steps[st.at] ? `${st.steps[st.at]} — ${sideLabel(st.side)}` : sideLabel(st.side)}
      </span>
      <span className="block text-muted-foreground">{st.detail}</span>
      {entry.left && <span className="mt-1 block">{EARLIER.stopped}</span>}
      <StepsDone steps={st.steps} at={st.at} side={sideLabel(st.side)} />
      <span className={ACTS}>
        <Button size="22" variant="pri" onClick={() => actions.select(entry.uid)}>
          Retry
        </Button>
        {entry.left && (
          <Button size="22" variant="soft" onClick={() => actions.dropLeft([entry.uid])}>
            {EARLIER.drop}
          </Button>
        )}
        <Button size="22" variant="ghost" onClick={() => actions.dismissRoute(entry.uid)}>
          Stay here
        </Button>
      </span>
    </span>
  );
}

/** The way led to a difference no element shows: what the server answered this time. */
function AnswerNote({ uid, answer }: { uid: string; answer: AskedAgain }) {
  const { actions } = useCompare();
  return (
    <span
      className="mt-1.75 block rounded-lg bg-sunk px-2 py-1.5 text-meta ring-1 ring-border ring-inset"
      data-route="answered"
      data-answer={answer.how}
    >
      <span className="block font-medium">{ASKED_AGAIN[answer.how]}</span>
      <span className="block text-muted-foreground">{ASKED_AGAIN.detail(answer)}</span>
      {answer.how !== "differs" && (
        <>
          <StepsDone steps={answer.steps} />
          <span className={ACTS}>
            <Button size="22" variant="pri" onClick={() => actions.select(uid)}>
              Retry
            </Button>
            <Button size="22" variant="ghost" onClick={() => actions.dismissRoute(uid)}>
              Stay here
            </Button>
          </span>
        </>
      )}
    </span>
  );
}

/** The steps of the way, the one it stopped at marked; `at` absent — all were done. */
function StepsDone({ steps, at, side }: { steps: readonly string[]; at?: number; side?: string }) {
  const stop = at ?? steps.length;
  return (
    <details className="mt-1 text-muted-foreground">
      <summary className="cursor-pointer">{EARLIER.showSteps(steps.length)}</summary>
      <span className="my-1 block space-y-0.5">
        {steps.map((text, k) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: steps are positional
            key={k}
            className={cn(
              "flex gap-1.5",
              k === stop && "font-medium",
              k > stop && "text-muted-foreground",
            )}
          >
            <span className="w-3 shrink-0 text-center">
              {k < stop ? "✓" : k === stop ? "✕" : "·"}
            </span>
            {k === stop ? `${text} — ${side}` : text}
          </span>
        ))}
      </span>
    </details>
  );
}

const sideLabel = (side: "base" | "branch" | "both") =>
  side === "both" ? "in both versions" : `in ${side}`;
