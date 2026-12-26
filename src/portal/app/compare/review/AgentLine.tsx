// The line of the review's head while a turn of the branch's agent runs: who works, on how many of the comments sent, since when —
// so the person stays here and not in the agent's chat. Claimed only while the keeper says so (`AgentHere.turn`). Of any
// branch, told as changes or not.
import { StepMark } from "@/components/work";
import { cn } from "@/lib/utils";
import { sentAndOwed, sentNow } from "../../../../review/thread.js";
import { clock } from "../../../../text/clock.js";
import { AGENT_WORK } from "../../../../text/review-words.js";
import { AGENT_NAME } from "../../../../text/shell-words.js";
import type { AgentTurn } from "../../../../types.js";
import { useBranchOnce } from "../../branches/store";
import { useNow } from "../../pairs/status-parts";
import { useCompare } from "../model";

/** `inline` — in a head of one line: the note is on hover. */
export function AgentLine({ inline, className }: { inline?: boolean; className?: string }) {
  const turn = useCompare().state.agent?.turn;
  // There before its words: a screen reader says what comes into a region it already knows — once, the time is not said.
  return (
    <div aria-live="polite" className={turn ? cn("min-w-0", className) : "sr-only"}>
      {turn && <Line turn={turn} inline={inline} />}
    </div>
  );
}

function Line({ turn, inline }: { turn: AgentTurn; inline?: boolean }) {
  const { state } = useCompare();
  const review = state.review?.review;
  const agents = useBranchOnce(state.view?.branch ?? "")?.agents ?? [];
  // Two agents of different kinds on the branch: which of them works is not known.
  const kinds = [...new Set(agents.map((a) => a.agent))];
  const kind = kinds.length === 1 ? kinds[0] : undefined;
  const agent = kind ? (AGENT_NAME[kind] ?? kind) : AGENT_WORK.someone;
  const chat = turn.asked === "chat";
  const words = chat
    ? AGENT_WORK.chat(agent)
    : AGENT_WORK.line(agent, review ? sentNow(review) : { sent: 0, answered: 0 });
  // Sent while a turn asked in the chat runs, comments wait: «nothing was sent» would be a lie.
  const note = chat && !(review && sentAndOwed(review)) ? AGENT_WORK.chatNote : null;
  return (
    <div data-testid="agent-line" data-asked={turn.asked}>
      <div
        className={cn(
          "flex items-center gap-2 rounded-md bg-side-branch/15 text-ui ring-1 ring-side-branch/40 ring-inset",
          inline ? "h-6 px-2" : "px-2.25 py-1.5",
        )}
        title={inline ? [words, note].filter(Boolean).join(". ") : undefined}
      >
        <StepMark state="now" size="sm" />
        <span className={cn("min-w-0 flex-1", inline && "truncate")}>
          <b className="font-semibold">{words}</b>
          <Elapsed since={turn.since} />
        </span>
      </div>
      {note && !inline && <p className="mt-1 px-0.5 text-meta text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Alone what is drawn anew each second. */
function Elapsed({ since }: { since: number }) {
  const now = useNow(true);
  return (
    <span
      aria-hidden
      className="whitespace-nowrap text-muted-foreground tabular-nums"
      data-testid="agent-time"
    >
      {` · ${clock(now - since)}`}
    </span>
  );
}
