// The agent's window until the review is ready: the steps of getting it ready, and the one button that opens it
// (portal/app/compare/PreparePanel.tsx).
import { counted } from "./labels.js";

export const PREPARE = {
  title: "Getting the review ready",
  readyTitle: "The review is ready",
  up: {
    name: "Both versions of the app are up",
    note: "base and branch",
  },
  told: {
    now: "The agent is explaining its changes",
    nowNote: "what it changed, as changes you accept one by one",
    byAgent: "The agent explained its changes",
    byModel: "The changes are explained",
    nobody: "No agent explained this branch — Twinfork's own list is shown",
    /** One was on the way and did not come within the wait (`TELLING_WAIT_MS`). */
    late: "The agent has not explained its changes — Twinfork's own list is shown",
    /** It is known to have stopped, and the branch is not told. */
    stopped: "The agent stopped before it explained its changes",
    stoppedNote: "ask it in its chat to go on, or open the review without its explanation",
    /** The agent's file is there and cannot be taken: the reason is the keeper's. */
    broken: (why: string) => `The agent's reasons could not be read — ${why}`,
    /** «1 change of 3 parts», «2 changes · 5 parts», «3 changes». */
    count: (changes: number, parts: number): string => {
      const of = counted(changes, "change", "changes");
      if (!parts) return of;
      return `${of}${changes === 1 ? " of " : " · "}${counted(parts, "part", "parts")}`;
    },
  },
  checked: {
    name: "The explanation is checked against the code",
    all: (n: number) =>
      n === 1
        ? "the one piece of the diff is in a change"
        : `all ${n} pieces of the diff are in a change`,
    untold: (n: number) =>
      n === 1 ? "1 piece of the code is in no change" : `${n} pieces of the code are in no change`,
  },
  opens: {
    name: "Every change opens by itself",
    now: "Twinfork tries the way to each of them",
    all: (n: number) => (n === 1 ? "it reached its place" : `${n} of ${n} reached their place`),
    /** Not all of them: the row is no word of success then. */
    some: (n: number, of: number) => `${n} of ${of} open by themselves`,
    missed: (n: number) =>
      n === 1 ? "1 did not reach its place" : `${n} did not reach their place`,
    /** The agent named no steps to them. */
    unwayed: (n: number) => (n === 1 ? "1 has no steps to it" : `${n} have no steps to them`),
    unchecked: (n: number) => `${n} not checked`,
    /** For a screen reader, in place of the state's own word: some were checked, and none of them is wrong. */
    partly: "Partly checked:",
  },
  /** Beside the words of a step that goes on: how long it has. */
  soFar: (time: string) => `${time} so far`,
  /** The state of a step, for a screen reader: the mark beside it is a drawing. */
  said: {
    done: "Done:",
    now: "In progress:",
    wait: "Waiting:",
    warn: "Needs a look:",
    none: "Skipped:",
  },
  open: "Open review",
  /** Opens outside this window. */
  openOut: "Open review ↗",
  opensOut: "Opens in your browser, on the whole screen: two versions side by side.",
  opened: "Opened in your browser.",
  notYet: "Opens when the steps are done.",
  openNow: "Open now, without waiting",
  notOpened: (why: string, address: string) =>
    `Could not open your browser: ${why}. Open this address in it: ${address}`,
  details: "Environment details",
} as const;
