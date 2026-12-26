// «The review of a branch as the agent has it»: `.twinfork/state.json` at the branch tip and the
// copy in the checkout that has the branch open (the agent's replies are there before the commit).
// One place reads it, so every reader — the store, the absorb of answers, the task import, the
// adapters' status, `twinfork reply` — asks the same question: whose review is the file? A file
// that came from where the branch was cut belongs to another branch (such a
// review is as if there was none); a file that does not read is an error to say, not a review.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileAtTip } from "../git/index.js";
import { STATE_PATH } from "../twinfork-files.js";
import { parseReview } from "./schema.js";
import type { ReviewFile, Unreadable } from "./types.js";

export type BranchReading =
  | { kind: "mine"; review: ReviewFile }
  | { kind: "foreign"; branch: string }
  | { kind: "broken"; error: string; why: Unreadable };

/** A review file's text as the review of `branch`; no branch (a detached checkout) — of any. */
export function readBranchReview(text: string, branch: string | undefined): BranchReading {
  const parsed = parseReview(text);
  if (!parsed.ok) return { kind: "broken", error: parsed.error, why: parsed.why };
  return branch === undefined || parsed.review.branch === branch
    ? { kind: "mine", review: parsed.review }
    : { kind: "foreign", branch: parsed.review.branch };
}

/** `.twinfork/state.json` at the tip of `branch`; null — there is none (or no such branch). */
export const stateAtTip = (root: string, branch: string): Promise<string | null> =>
  fileAtTip(root, branch, STATE_PATH);

export interface BranchReviewNow {
  /** The file at the branch tip, if it is of this branch. */
  tip: ReviewFile | null;
  /** The file in the checkout that has the branch open, if it is of this branch. */
  copy: ReviewFile | null;
  /** The files that did not read, each with where it is. */
  errors: string[];
  /**
   * Why the file at the tip does not read, when no copy in the checkout does either: the agent's answers in it are not taken.
   * Absent — nothing of the agent's is lost.
   */
  unreadable?: Unreadable;
}

/** Both copies of the branch's review as they are now; `checkout` — where the branch is open. */
export async function branchReviewNow(
  root: string,
  branch: string,
  checkout?: { path: string },
): Promise<BranchReviewNow> {
  const errors: string[] = [];
  const read = (text: string | null, where: string): BranchReading | null => {
    if (text === null) return null;
    const r = readBranchReview(text, branch);
    if (r.kind === "broken") errors.push(`${where}: ${r.error}`);
    return r;
  };
  const mine = (r: BranchReading | null) => (r?.kind === "mine" ? r.review : null);
  // The copy first: it is what the agent has now, so its error is the first one told.
  const file = checkout ? join(checkout.path, STATE_PATH) : null;
  const copy = mine(file && existsSync(file) ? read(readFileSync(file, "utf8"), file) : null);
  const tip = read(await stateAtTip(root, branch), `${STATE_PATH} at the tip of ${branch}`);
  const unreadable = tip?.kind === "broken" && !copy ? { unreadable: tip.why } : {};
  return { tip: mine(tip), copy, errors, ...unreadable };
}
