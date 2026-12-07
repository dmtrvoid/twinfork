// The two small pieces of Markdown the files written for the agent are made of. Pure.

/** A value as inline code, with a fence longer than any backtick run inside. */
export function code(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(longest + 1);
  return longest ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

/** Continuation lines of a multi-line text, indented under its bullet. */
export const indent = (text: string, by = "  "): string => text.trim().split("\n").join(`\n${by}`);
