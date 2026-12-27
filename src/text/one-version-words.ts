// The words of «a step done in one version only»: the list's item, the panel's card under it and
// what goes to `feedback.md` — one place for them. A leaf: plain strings, no imports.

/** The two versions, as the words name them. */
type Version = "base" | "branch";

/**
 * Why the other version did not do the step: it has no such element, or it did not repeat it; or
 * it did the step on the same element and nothing came of it.
 */
export type OneVersionWhy = "no-element" | "not-repeated" | "no-effect";

/** What the step is, as a noun: «the click was not repeated». */
const NOUN: Record<string, string> = { click: "click", input: "typing", key: "key press" };
/** What was done, as the card's legend: «Clicked». */
const DONE: Record<string, string> = { click: "Clicked", input: "Typed", key: "Pressed" };

/**
 * The agent's words for a step whose element it cannot use (`performer.ts`, `PerformFailure.detail`): the element
 * is not there at all, or it is there but not visible. Only the first is «new in the branch».
 */
export const ELEMENT_GONE = "element not found";
export const ELEMENT_HIDDEN = "element exists but is hidden";
/** The start of the reason of a step Twinfork did not repeat: alike elements it cannot tell apart — its own limit. */
export const ALIKE = "several identical";
/** A list that has no such value to pick: it was left as it is. */
export const NO_OPTION = "no such option to choose";
/** A typing step on what is no field: an editable block (CodeMirror, ProseMirror) takes a `keys` step, not `input`. */
export const NOT_A_FIELD = "the target is not an input — an editor takes a «keys» step";
/** A request step (`request`) whose version's server did not answer it in the step's time. */
export const NO_ANSWER = "the server gave no answer in time";

export const ONE_VERSION = {
  /** The chip beside the item's name: the item has no verdict of where it broke. */
  chip: "no verdict",
  /** «Click “Archive project” — done in branch only»; `step` — the step as `describeStep` says it. */
  title: (step: string, done: Version): string =>
    ONE_VERSION.line(step, done).replace(/^./, (c) => c.toUpperCase()),
  /**
   * The same words inside a sentence: «click “Archive project” — done in branch only».
   * Why a data item whose answer reads a table the step wrote to has no verdict (`DataRoot.noEvidence`).
   */
  line: (step: string, done: Version): string => `${step} — done in ${done} only`,
  /**
   * The step done
   * in both on the same element, nothing came of it in `idle` — in the branch: «Action removed in branch · click “Mon”»; in
   * base (the branch's click does what base's did not): «New action in branch · click “Open”». What the handler meant is not
   * in a snapshot: the words say the step only.
   */
  nothing: (step: string, idle: Version): string =>
    `${idle === "branch" ? "Action removed" : "New action"} in branch · ${step}`,
  /** Why, as the reason of the item: what each version's agent saw in the step's window. */
  idle: (idle: Version): string =>
    idle === "branch"
      ? "base: the click did something · branch: the same click — nothing happens"
      : "base: the same click — nothing happens · branch: the click did something",
  /** A scenario that stopped on base for want of the step's element: the step is new in the branch. */
  stopped: (step: string): string => `only in branch: ${step} — not on base`,
  /**
   * A scenario that reached the branch's change: the branch did the step, base has no such element (or no such option
   * in its list) — what the scenario was written to show, not a stop.
   */
  reached: (step: string, option: boolean): string =>
    `${step} — base has no such ${option ? "option to choose" : "element"}: the branch's change`,
  /** A reason's scenario that went on in the branch alone after the change: the rest is the branch's only. */
  beyond: (reached: string, rest: number): string =>
    rest > 0
      ? `${reached}; ${rest} more ${rest === 1 ? "step" : "steps"} in the branch alone`
      : reached,
  /** The title of a scenario that reached the branch's change: «Reached the change at step 2 of 3». */
  reachedTitle: (at: number, of: number): string => `Reached the change at step ${at} of ${of}`,
  /** The likely cause of an element that is there but hidden when a scenario reaches it: the frame's narrow layout. */
  hiddenHint:
    "the frame may be too narrow for it (a menu folded at this width) — widen the window, or write the step for the narrow layout",
  /** The line under the name: «base has no such element». */
  detail: (other: Version, why: OneVersionWhy, reason: string): string =>
    why === "no-element"
      ? `${other} has no such element`
      : why === "no-effect"
        ? reason
        : `${other} did not repeat it: ${reason}`,
  /** Why a version is not at the address the other is: «it stands at /a after click “B”». */
  stands: (at: string, after: string): string => `it stands at ${at} after ${after}`,
  /** The card's legend of what was done: «Clicked». */
  done: (stepType: string): string => DONE[stepType] ?? "Done",
  /** In which version the card says it was done: the other one, or both for a step of no effect in one. */
  doneIn: (why: OneVersionWhy, done: Version): string => (why === "no-effect" ? "both" : done),
  /** The card's line of the other version: «no such element — the click was not repeated». */
  other: (stepType: string, why: OneVersionWhy, reason: string): string => {
    const noun = NOUN[stepType] ?? "step";
    if (why === "no-effect") return `the ${noun} was repeated in both — ${reason}`;
    return why === "no-element"
      ? `no such element — the ${noun} was not repeated`
      : `the ${noun} was not repeated: ${reason}`;
  },
  /**
   * The steps done in one version only that stand under
   * the element they are missing for — «2 clicks done in one version only — they follow from this change».
   */
  under: (n: number, stepType: string): string =>
    `${n} ${n === 1 ? (NOUN[stepType] ?? "step") : `${NOUN[stepType] ?? "step"}s`} done in one version only — they follow from this change`,
  /** The card's warning: the data window ends at the step. */
  notCompared: (stepType: string): string =>
    `Data items after this ${stepType === "click" ? "click" : "step"} are not compared.`,
};
