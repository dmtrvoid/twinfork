// What the rows of the two blocks under the cards say (PileBlocks.tsx): why the versions do not differ, why a change cannot be shown,
// what became of the ask to the agent. Pure.
import type { ReadRow, SameBy, SameRow } from "../../../../review/types.js";
import { whyLines } from "../../../../review/why-read.js";
import { READ, SAME } from "../../../../text/pile-words.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { ago } from "../../../../text/shell-words.js";

export interface BlockLine {
  text: string;
  /** `quiet` — as the lines of a card; `said` — the agent's own words. */
  tone?: "quiet" | "warn" | "said";
}

const fileName = (path: string): string => path.split("/").at(-1) ?? path;

function sameLine({ how, names }: SameBy): string {
  if (how === "tests") return SAME.tests(names.map(fileName));
  if (how === "check") return SAME.check(names);
  return how === "ran" ? SAME.ran(names) : SAME.noEffect;
}

/** What says a row of «Nothing differs» is the same in both versions, a line each. */
export const sameLines = (row: SameRow): BlockLine[] =>
  row.by.map((by) => ({ text: sameLine(by) }));

/** What became of the ask to the agent. */
export const askedLine = ({ at, sent }: NonNullable<ReadRow["asked"]>, now: number): string =>
  sent ? READ.askSent(ago(now - Date.parse(at))) : READ.askKept;

/** Why a row of «Cannot be shown» is there, and what became of the ask; `now` — ms. */
export const readLines = ({ why, asked }: ReadRow, now: number): BlockLine[] => [
  ...whyLines(why, fileName),
  // What the look for its uses cannot see.
  ...(why.is === "nowhere"
    ? [{ text: LADDER_WORDS.nowhereCaution(why.nowhere?.how ?? "code") }]
    : []),
  ...(asked ? [{ text: askedLine(asked, now) }] : []),
];

/** A row of «Nothing differs» as its block's one accept reads it: `waits` — the person's comment on it is the agent's to answer. */
export interface ToTake {
  accepted: boolean;
  waits: boolean;
}

/** The rows that accept takes: one with a comment at the agent is passed by, and counted by no button. */
export const taking = <R extends ToTake>(rows: readonly R[]): R[] =>
  rows.filter((r) => !r.accepted && !r.waits);

/** The one button that reads: the first unread row is taken in hand, then read, and the next is; null — all are read. */
export function readButton(
  rows: readonly Pick<ReadRow, "id" | "read">[],
  inHand: string | null,
): string | null {
  const left = rows.filter((r) => !r.read);
  if (!left.length) return null;
  if (!left.some((r) => r.id === inHand)) return READ.first;
  return left.length > 1 ? READ.next : READ.last;
}
