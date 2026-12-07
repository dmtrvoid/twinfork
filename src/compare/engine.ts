// The step engine's side in the portal: what a command to a version is, how a step is sent to
// be performed there, and how long a version may take. Mirrored actions, routes and scenarios
// all send steps this way — one engine; the agents perform them (src/agent/mirror.ts).
import type { Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { PortalMessage } from "./protocol.js";
import type { Step } from "./steps.js";

/** A message for one version's agent. */
export interface Command {
  side: Side;
  msg: PortalMessage;
}

/** A step for one version: its own target swapped in; `fresh` reloads a goto's page even if current. */
export function performIn(
  side: Side,
  act: number,
  step: Step,
  target: Anchor | null,
  timeoutMs: number,
  fresh = false,
): Command {
  const own: Step =
    target && "target" in step && step.target ? ({ ...step, target } as Step) : step;
  return { side, msg: { type: "perform", act, step: own, timeoutMs, fresh } };
}

/** «Go where the leader went»: versions compared side by side stay on one page. */
export const navigate = (side: Side, path: string): Command => ({
  side,
  msg: { type: "navigate", path },
});
