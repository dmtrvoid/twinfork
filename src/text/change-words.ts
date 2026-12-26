// The words of a change of a branch told as reasons, where more than one place says them: its card, the buttons under the lens,
// the folded panel's rail and bar. A leaf.
import { MARK_WORD } from "./review-words.js";

const all = (parts: number) => (parts ? ` all ${parts}` : "");

export const CHANGE_WORDS = {
  /** «✓ Accept», of a change with parts — «✓ Accept all 3». */
  accept: (parts: number) => `✓ Accept${all(parts)}`,
  /** Nobody saw it. */
  acceptUnseen: (parts: number) => `Accept${all(parts)} without seeing`,
  code: "Code",
  /** The lens's head with the panel folded: the change, or the part of it the lens shows. */
  head: (n: number, name: string) => `${n} · ${name}`,
  /** The name of its tile on the rail: «2: New form · accepted». `said` — the word of its row in the panel. */
  tile: (n: number, name: string, accepted: boolean, said: string | undefined) =>
    `${n}: ${name} · ${accepted ? MARK_WORD.accepted : (said ?? MARK_WORD.unseen)}`,
  /** The folded bottom bar with no change open. */
  pick: "Pick a change — ‹ › or J / K",
} as const;
