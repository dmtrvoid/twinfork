// Who picks up the comments of «Send back to agent»: someone waits, or nobody. The line's box is the caller's.
import type { WakeState } from "../../adapters/types.js";
import { WAKE } from "../../text/review-words.js";

export function WakeText({ state }: { state: WakeState | "sent" }) {
  const w = WAKE[state];
  return (
    <>
      <span className="font-semibold">{w.lead}</span>
      {w.rest}
      {state === "none" && <span className="font-mono"> {WAKE.none.command}</span>}
      {state === "none" && "."}
    </>
  );
}
