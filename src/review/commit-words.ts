// The subjects of the commits Twinfork makes in a branch: the feedback it sends back, the final review it commits before a merge,
// and the merge itself. Each says how much of the review is accepted — in decisions, the unit of the head of the panel
// (review/decisions.ts).
import { withoutSeeing } from "../text/hold-words.js";
import { clip } from "../text/labels.js";
import type { Told } from "./changes.js";
import type { DecisionCount } from "./types.js";

/**
 * `3 of 9 accepted`, `3 of 9 accepted, 1 without seeing it`: also the panel's merge dialog (merge-words.ts), `feedback.md` and
 * `twinfork status` (adapters/status-text.ts).
 */
export const acceptedWords = (d: Pick<DecisionCount, "accepted" | "total" | "unseen">): string =>
  `${d.accepted} of ${d.total} accepted${d.unseen ? `, ${withoutSeeing(d.unseen)}` : ""}`;

/** What the subjects of Twinfork's own commits in a branch begin with. */
const OWN = "twinfork: ";

/** A commit Twinfork made itself (the feedback, the final review): not the agent's word. */
export const isOwnSubject = (subject: string): boolean => subject.startsWith(OWN);

export const feedbackSubject = (round: number, d: DecisionCount): string =>
  `${OWN}feedback, round ${round} (${acceptedWords(d)})`;

export const resultSubject = (d: DecisionCount): string =>
  `${OWN}review result (${acceptedWords(d)})`;

export const mergeSubject = (branch: string, d: DecisionCount): string =>
  `Merge branch '${branch}' (Twinfork: ${acceptedWords(d)})`;

/** A commit's first line, by git's own custom. */
const SUBJECT = 72;

/**
 * The message a commit of the branch's work starts from, for the person to change: the changes as the agent named them, else
 * the first line of its intent's «What changes», else the branch's name in words.
 */
export function workMessage(branch: string, told: Told | null, intent: string | null): string {
  const names = (told?.reasons ?? []).map((r) => r.name);
  const [first, ...more] = names;
  if (first) {
    const all = names.join("; ");
    return all.length <= SUBJECT
      ? all
      : `${clip(first, 58)}${more.length ? ` and ${more.length} more` : ""}`;
  }
  const said = intent
    ?.split(/^## /m)
    .find((part) => /^What changes\s*$/im.test(part.split("\n")[0] ?? ""))
    ?.split("\n")
    .slice(1)
    .map((l) => l.replace(/^\s*[-*]\s+/, "").trim())
    .find((l) => l && !l.startsWith("<!--"));
  if (said) return clip(said, SUBJECT);
  const words = branch
    .slice(branch.lastIndexOf("/") + 1)
    .replace(/[-_]+/g, " ")
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
