// The setting «From now on accept such edits by themselves» is gone, and what it accepted (`BY_ITSELF` on the accept) goes back to
// the decisions as a review loads (`takeBackByItself`). The section «Code changed» it served is gone too: in a review made of the
// branch's edits an edit with nothing on the screen is an item of its own.
import { verdictOf } from "./thread.js";
import type { Message, ReviewFile, ReviewItem, SayInput } from "./types.js";

/** The note on an accept the repository's setting gave, not the person: taken back as a review loads. */
export const BY_ITSELF = "refactoring, accepted by itself";

/** The note on taking such an accept back: the setting that gave it is gone. */
export const BY_ITSELF_GONE = "accepted by a setting that is gone — to decide again";

const byItself = (m: Message) => m.from === "person" && "note" in m && m.note === BY_ITSELF;

/** An item whose standing accept the setting gave. */
export function acceptedByItself(item: ReviewItem): boolean {
  const last = item.thread.filter((m) => m.type === "accept" || m.type === "unaccept").at(-1);
  return verdictOf(item) === "accepted" && !!last && last.type === "accept" && byItself(last);
}

/**
 * Where the setting was on, what it accepted goes back to the decisions —
 * once, as the review loads (a review it took back has no such accept left). The person's own accepts stay. How many items
 * it took back.
 */
export function takeBackByItself(store: {
  get(): ReviewFile;
  say(id: string, input: SayInput): unknown;
}): number {
  const items = store.get().items.filter(acceptedByItself);
  for (const i of items) store.say(i.id, { type: "unaccept", note: BY_ITSELF_GONE });
  return items.length;
}
