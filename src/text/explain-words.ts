// The words of a reworked element's lines on the panel: the
// toggle that holds the per-change list, and what a group card says of its lines. A leaf: no imports.

export const EXPLAIN = {
  /** The toggle of the per-change rows under the lines of a reworked element's card. */
  inside: (n: number): string => `Changes inside · ${n}`,
  /** After a group's line that not every member says. */
  inOf: (n: number, of: number): string => ` · in ${n} of ${of}`,
  /** Lines of a reworked element that follow from several changes of the branch: folded in the card of each. */
  shared: (n: number): string => `Shared with other changes · ${n}`,
  /** Where none of an element's lines is of the change, not even maybe. */
  noneOwn: "What differs in this element is from other changes.",
  /** The same for the agent, after the change's own lines. */
  alsoShared: (lines: string): string => `also there, shared with other changes: ${lines}`,
  /** The group's lines past the last one shown. */
  more: (k: number): string => `+ ${k} more`,
};
