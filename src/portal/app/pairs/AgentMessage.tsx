// The message to the agent inside the red plaque of a review that did not come up as it should: the person sends it («Send
// back to agent» — a comment to the whole branch, then the return every review uses) or copies it into any agent.

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { WakeState } from "../../../adapters/types.js";
import { BRANCH_UID } from "../../../review/uid.js";
import { STATUS_WORD } from "../../../text/shell-words.js";
import { keeper } from "../../keeper.js";
import { WakeText } from "../WakeText";
import { ActionError, attempt, pairScope } from "./action-errors";

/** The first lines, shown before «Show the whole message»: what happened and to which commits. */
const HEAD_LINES = 4;
const words = STATUS_WORD.agent;

/** Say it to the whole branch once (a retry after a failed return must not say it twice), then send the round back. */
async function sendBack(hash: string, message: string) {
  const { review } = await keeper.review.get(hash);
  if (!review.branchNotes?.some((n) => n.text === message)) {
    await keeper.review.say(hash, BRANCH_UID, { type: "remark", text: message, fix: true });
  }
  await keeper.review.returnWork(hash);
}

export function AgentMessage({ hash, message }: { hash: string; message: string }) {
  const [wake, setWake] = useState<WakeState>();
  const [whole, setWhole] = useState(false);
  const [copied, setCopied] = useState(false);
  const [send, setSend] = useState<"no" | "going" | "sent">("no");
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
    setSend((await attempt(scope, words.failed, () => sendBack(hash, message))) ? "sent" : "no");
  };

  const lines = message.split("\n");
  const who = send === "sent" && wake === "waiting" ? "sent" : wake;
  return (
    <div data-testid="agent-message" data-send={send} className="mt-2.5 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="pri" size="24" disabled={send !== "no"} onClick={() => void onSend()}>
          {send === "sent" ? words.sent : send === "going" ? words.sending : words.send}
        </Button>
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
