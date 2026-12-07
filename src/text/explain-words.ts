// The words of a reworked element's lines on the panel: the
// toggle that holds the per-change list, and what a group card says of its lines. A leaf: no imports.

export const EXPLAIN = {
  /** The toggle of the per-change rows under the lines of a reworked element's card. */
  inside: (n: number): string => `Changes inside · ${n}`,
  /** After a group's line that not every member says. */
  inOf: (n: number, of: number): string => ` · in ${n} of ${of}`,
  /** The group's lines past the last one shown. */
  more: (k: number): string => `+ ${k} more`,
};
