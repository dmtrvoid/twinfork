// A text as a regular expression's own characters. A leaf, no Node: the agent and the e2e stand read it too.

/** `s` with every character a regular expression reads as syntax escaped, so `new RegExp(escapeRe(s))` matches `s` itself. */
export const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` as whole words only: «Stats» is not said by `ProjectStatsPage` (the branch map's rule of a text in a line). */
export const wholeWordRe = (text: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}_-])${escapeRe(text)}(?![\\p{L}\\p{N}_-])`, "u");
