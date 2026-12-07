// The words of a step's card and its tree of consequences. A leaf: plain strings, no imports.

/** The two versions, as the words name them. */
type Version = "base" | "branch";

export const STEP_WORDS = {
  /** The decision of the step: what the branch does is meant. */
  intended: "✓ Intended",
  /**
   * The decision of the step: what the branch does is wrong — the form opens with the step's words. It writes a comment and
   * sends nothing: the comment goes to the agent with «Send back to agent»), so no word here says «send».
   */
  wrong: "✗ Wrong — comment",
  comment: "✎ Comment",
  /** The form's button: it saves the comment. */
  save: "Save",
  cancel: "Cancel",
  /** The step decided intended: its chip. */
  intendedChip: "✓ intended",
  /** «11 consequences», the head of the tree. */
  consequences: (n: number): string => `${n} ${n === 1 ? "consequence" : "consequences"}`,
  /** Before the decision, beside the count: the children are grey. */
  decideFirst: "decide the step first",
  /** The children not shown, under the first few: «+ 8 more». */
  more: (n: number): string => `+ ${n} more`,
  /** After «Intended»: the open children, one click. */
  acceptAll: (n: number): string => `✓ Accept ${n}`,
  /** After «Wrong»: the step's line — saved, and not with the agent yet. */
  saved: "comment saved · not sent yet",
  /** After «Wrong»: what became of the children. */
  notCounted: (n: number): string =>
    `${STEP_WORDS.consequences(n)} — not counted until the next round`,
  /**
   * The ready words of «Wrong»: «Click “Mon” in branch does nothing; in base it does something. Expected as
   * in base.»; `step` — the step as `describeStep` says it, `idle` — the version it did nothing in.
   */
  wrongText: (step: string, idle: Version): string => {
    const s = step.replace(/^./, (c) => c.toUpperCase());
    return idle === "branch"
      ? `${s} in branch does nothing; in base it does something. Expected as in base.`
      : `${s} in branch does something base does not. Expected as in base: nothing.`;
  },
};
