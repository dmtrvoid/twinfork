// The card at the top of «Decide» while the screen walks the agent's scenario by itself (autoplay.ts): the person did not
// ask for the run, so the list says what goes on — the scenario, its step, in both versions —, that items are still coming,
// and Stop — a quiet link after its cost (the items that came can be looked
// at meanwhile). The sites stay as they are: a click in one is the person taking over (it stops the walk). Gone when the
// walk ends; the player under the site then says how it ended.
import { Loader2 } from "lucide-react";
import { AGENT_WAY } from "../../../../text/agent-way-words.js";
import { useCompare } from "../model";
import { nowOf } from "./track";
import { useWalking } from "./useAgentAutoplay";

export function AgentWay() {
  const { state, actions } = useCompare();
  const live = useWalking();
  const item = state.scenarios.current;
  const status = state.run?.status;
  if (!live || !item || status?.state !== "running") return null;
  const n = item.steps.length;
  // The trail's step 0 is the jump to the start page, k — the scenario's step k.
  const k = Math.min(status.step, n);
  const Q = state.scenarios;
  const queue = Q.length > 1 ? ` (${AGENT_WAY.queue(Q.index + 1, Q.length)})` : "";
  const now = nowOf(item, status, undefined).text;
  return (
    <section
      aria-label={AGENT_WAY.title}
      data-testid="agent-way"
      data-step={k}
      data-of={n}
      className="mx-0.5 mt-1 mb-2 rounded-lg bg-agent/10 p-2.5 text-ui ring-1 ring-agent/60 ring-inset"
    >
      <h2 className="m-0 flex items-center gap-2 text-ui font-semibold">
        <Loader2 className="size-3.5 animate-spin text-agent" />
        {AGENT_WAY.title}
      </h2>
      <p className="mt-1 mb-0 text-muted-foreground" data-testid="agent-way-now">
        {AGENT_WAY.lead} <span className="font-mono text-foreground">{item.name}</span>
        {queue}
        {k > 0 && AGENT_WAY.step(k, n)} — {now} {AGENT_WAY.both}.
      </p>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={k}
        className="my-2 h-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-agent transition-[width] duration-300"
          style={{ width: `${n ? (k / n) * 100 : 0}%` }}
        />
      </div>
      <p className="m-0">{AGENT_WAY.wait}</p>
      <div className="mt-1.5 flex items-baseline justify-between gap-2 text-meta text-muted-foreground">
        <span>{AGENT_WAY.stopCost}</span>
        <button
          type="button"
          data-testid="agent-way-stop"
          onClick={() => actions.stopRun()}
          className="cursor-pointer bg-transparent p-0 whitespace-nowrap text-foreground/80 underline underline-offset-3 hover:text-foreground"
        >
          {AGENT_WAY.stop}
        </button>
      </div>
    </section>
  );
}
