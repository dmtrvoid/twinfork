// What the portal needs of the pair keeper's manager: the narrow door `createPortal` and the round
// follow it through, so a test's fake manager is checked against it (`satisfies ManagerPort`) and
// not forced through `as unknown as PairManager`. A method the portal starts to call is added to
// `PairManager`'s list here, and every fake that lacks it stops compiling instead of failing at run time.
import type { PairManager } from "../pairs/manager.js";
import type { Pair } from "../types.js";

/** The manager's events the portal listens to; the typed emitter of `PairManager` is wider. */
interface ManagerEvents {
  on(event: "change", listener: (pair: Pair) => void): unknown;
  on(event: "removed", listener: (hash: string) => void): unknown;
  /** The branch got a new commit: the tip seen before it and the new one. */
  on(event: "tip", listener: (pair: Pair, tips: { from: string; to: string }) => void): unknown;
}

export type ManagerPort = Pick<
  PairManager,
  | "list"
  | "get"
  | "runningCount"
  | "create"
  | "start"
  | "stop"
  | "remove"
  | "retry"
  | "setAutoFollow"
  | "waiting"
  | "lookAtTip"
  | "lookAtMain"
  | "stopMerged"
  | "savePoint"
  | "resetTo"
  | "putRows"
  | "runCommandStep"
> &
  ManagerEvents;
