// The package of a data item in words: which sections `feedback.md` writes for the agent,
// and the one sentence that tells the person what will go. The item sheet, the chain under the
// item and `describeData` take the sections from here, so the promise and the file cannot differ
// (the test lists the file's sections against the sentence).
import { IF_FRONT, ROLE_WORD } from "../text/data-words.js";

/** The labels of the lines `describeData` writes. */
export const LINE = {
  cause: ROLE_WORD.root,
  leg: "Stage",
  value: "Value",
  code: "Code",
  request: "Request",
  chain: "Chain",
  effect: ROLE_WORD.echo,
  task: "Task",
} as const;

/**
 * What the sentence names, in the order of the file: the section of feedback.md (its line's
 * label) and how the sentence says it. The rest of the lines — the value, the request, the three
 * stretches, the task — belong to one of these (`LINE`, `PARTS_OF`).
 */
export const DATA_SECTIONS = [
  { label: LINE.cause, said: ROLE_WORD.root },
  { label: LINE.leg, said: "stage" },
  { label: LINE.code, said: "code location" },
  { label: LINE.chain, said: "chain with both versions' numbers" },
  { label: LINE.effect, said: ROLE_WORD.echo },
] as const;

/** «Root cause, stage, code location, chain with both versions' numbers, Effect». */
export const DATA_SENDS = DATA_SECTIONS.map((s) => s.said).join(", ");

/** What goes to the agent with a remark on a data item: the sheet's hint and the chain's footnote, one text. */
export const DATA_PACKAGE_NOTE = `Goes to the agent in feedback.md with the comment: ${DATA_SENDS}.`;

/** An unknown root's place in the code is only where the front changed (`IF_FRONT`). */
export const codeLabel = (unknown: boolean): string =>
  unknown ? `${LINE.code} (${IF_FRONT})` : LINE.code;
