// The message to the agent inside the red plaque of a review that did not come up as it should: the person sends it («Send
// back to agent» — a comment to the whole branch, then the return every review uses) or copies it into any agent.

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WakeState } from "../../../adapters/types.js";
import { BRANCH_UID } from "../../../review/uid.js";
import { WAKE } from "../../../text/review-words.js";
import { STATUS_WORD } from "../../../text/shell-words.js";
import { START_WORDS } from "../../../text/start-words.js";
import type { Returned } from "../../../types.js";
import { keeper } from "../../keeper.js";
import { WakeText } from "../WakeText";
import { ActionError, attempt, pairScope } from "./action-errors";

/** The first lines, shown before «Show the whole message»: what happened and to which commits. */
const HEAD_LINES = 4;
const words = STATUS_WORD.agent;

/** Say it to the whole branch once (a retry after a failed return must not say it twice), then send the round back. */
async function sendBack(hash: string, message: string): Promise<Returned> {
  const { review } = await keeper.review.get(hash);
  if (!review.branchNotes?.some((n) => n.text === message)) {
    await keeper.review.say(hash, BRANCH_UID, { type: "remark", text: message, fix: true });
  }
  return keeper.review.returnWork(hash);
}

/**
 * `setup` — how Twinfork starts the project failed: the message is a prompt shown whole, and with no agent to take it copying
 * is the way, not a comment nobody reads.
 */
export function AgentMessage({
  hash,
  message,
  setup = false,
}: {
  hash: string;
  message: string;
  setup?: boolean;
}) {
  const [wake, setWake] = useState<WakeState>();
  const [whole, setWhole] = useState(false);
  const [copied, setCopied] = useState(false);
  const [send, setSend] = useState<"no" | "going" | "sent">("no");
  /** The comments are saved, but the ended session they were for could not be continued: why. */
  const [notStarted, setNotStarted] = useState<string>();
  const scope = `${pairScope(hash)}:agent`;

  useEffect(() => {
    keeper.review
      .wakeState(hash)
      .then((r) => setWake(r.state))
      .catch(() => {});
  }, [hash]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      // No clipboard (an insecure page): the whole message is put on the screen to select.
      setWhole(true);
    }
  };
  const onSend = async () => {
    setSend("going");
    setNotStarted(undefined);
    let failed: string | undefined;
    const done = await attempt(scope, words.failed, async () => {
      const { agent } = await sendBack(hash, message);
      if (agent?.state === "failed") failed = agent.reason;
    });
    setNotStarted(failed);
    setSend(done && failed === undefined ? "sent" : "no");
  };

  const lines = message.split("\n");
  const who = send === "sent" && wake === "waiting" ? "sent" : wake;
  const linked = wake === "waiting" || wake === "start";
  const sending = (
    <Button variant="pri" size="24" disabled={send !== "no"} onClick={() => void onSend()}>
      {send === "sent"
        ? words.sent
        : send === "going"
          ? words.sending
          : setup
            ? START_WORDS.send
            : words.send}
    </Button>
  );
  const failure = notStarted !== undefined && (
    <p className="text-ui text-danger" data-testid="start-failed">
      <b className="font-medium">{WAKE.failed.lead}</b> {notStarted}
      <span className="block text-foreground">{WAKE.failed.rest}</span>
    </p>
  );
  if (setup) {
    return (
      <div data-testid="agent-message" data-send={send} className="mt-2 flex flex-col gap-2.5">
        <pre className="m-0 rounded-md bg-background px-3 py-2.5 font-mono text-meta leading-normal break-words whitespace-pre-wrap ring-1 ring-border ring-inset">
          {message}
        </pre>
        <div className="flex flex-wrap items-center gap-2">
          {linked && sending}
          <Button variant={linked ? "soft" : "pri"} size="24" onClick={() => void copy()}>
            {copied ? words.copied : START_WORDS.copy}
          </Button>
          {wake && (
            <span
              className="ml-1 inline-flex items-center gap-1.5 text-caption text-muted-foreground"
              data-wake={wake}
            >
              <span
                aria-hidden
                className={cn("size-1.5 rounded-full", linked ? "bg-agent" : "ring-1 ring-current")}
              />
              {linked ? START_WORDS.linked : START_WORDS.notLinked}
            </span>
          )}
        </div>
        <ActionError scope={scope} />
        {failure}
      </div>
    );
  }
  return (
    <div data-testid="agent-message" data-send={send} className="mt-2.5 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {sending}
        <Button variant="soft" size="24" onClick={() => void copy()}>
          {copied ? words.copied : words.copy}
        </Button>
        {who && (
          <span
            className="min-w-0 flex-[1_1_14rem] text-caption text-muted-foreground"
            data-wake={wake}
          >
            <WakeText state={who} />
          </span>
        )}
      </div>
      <ActionError scope={scope} />
      {failure}
      <pre className="m-0 border-l-2 pl-2.5 font-mono text-meta leading-normal break-words whitespace-pre-wrap text-muted-foreground">
        {whole || lines.length <= HEAD_LINES
          ? message
          : `${lines.slice(0, HEAD_LINES).join("\n")} …`}
      </pre>
      <button
        type="button"
        aria-expanded={whole}
        className="cursor-pointer self-start text-ui underline"
        onClick={() => setWhole(!whole)}
      >
        {whole ? words.less : words.whole}
      </button>
    </div>
  );
}
