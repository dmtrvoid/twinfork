// J and K pressed together ask for every change of the page. Two fingers never land at once: the first key alone would already have
// gone on to the next change, so it waits this long for the second. A leaf: the portal and the agent bundle it alike.
import type { KeyId } from "./keytable.js";

export type ChordKey = Extract<KeyId, "next" | "prev">;

/** The longest between the two keys of a chord going down; a key alone is carried out after it. */
export const CHORD_MS = 80;

/** The key waits for a second one. */
export const startsChord = (key: KeyId): key is ChordKey => key === "next" || key === "prev";

/** `key` pressed at `now` makes a chord with the one still held since `first.at`. */
export const isChord = (first: { key: KeyId; at: number }, key: KeyId, now: number): boolean =>
  startsChord(first.key) && startsChord(key) && first.key !== key && now - first.at <= CHORD_MS;
