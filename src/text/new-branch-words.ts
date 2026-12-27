// The words of a new request on a branch that already has work of its own: the question the agent puts to the person before
// the first edit (`twinfork branch` with no name), what `twinfork branch <name>` says, and what
// the review says of a branch that began on another one. A leaf: plain strings.
import { moment } from "./clock.js";
import { counted } from "./labels.js";

/** What a branch has that main does not. */
export interface EarlierWork {
  branch: string;
  main: string;
  /** Its commits of code, and when the first of them was made (ms); 0 — all of it is not committed. */
  commits: number;
  since?: number;
  /** What it was about: the subjects of the first commits. */
  subjects: string[];
  /** The review's count, when it has one. */
  accepted?: { accepted: number; total: number };
}

/** Subjects named in the question: enough to say what the work is. */
export const NAMED = 5;

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

/** «8 commits since 22 Dec, 5 of 9 accepted in the review». */
function amount({ commits, since, accepted }: EarlierWork): string {
  const from = since ? ` since ${new Date(since).toLocaleDateString("en-GB", DAY)}` : "";
  return [
    commits ? `${counted(commits, "commit", "commits")}${from}` : "work not committed yet",
    ...(accepted?.total
      ? [`${accepted.accepted} of ${accepted.total} accepted in the review`]
      : []),
  ].join(", ");
}

export const NEW_BRANCH = {
  /** For the agent: what is there, when to ask, and the question. */
  ask: (w: EarlierWork): string =>
    [
      `The branch ${w.branch} already has work that is not in ${w.main}: ${amount(w)}.`,
      ...(w.subjects.length ? [`It is about: ${w.subjects.map((s) => `“${s}”`).join(", ")}.`] : []),
      "If this chat did not do that work and the person asks for something new, ask them once, before the first edit, where to do",
      "it. Say in their words what the branch already has, then give two ways:",
      `- Separately, on a new branch (recommend it): it starts from what they see now, and its review shows only the new work, next`,
      "  to how it was before. Then run `npx --no-install twinfork branch <short-name-of-the-work>` and work there.",
      `- Here, in ${w.branch}: the new work joins the earlier in one list, accepted and merged together. Then just go on.`,
      "Do not ask when the request goes on with that work or answers review comments, when they already said where, or a second",
      "time in the same chat.",
    ].join("\n"),
  nothing: (branch: string, main: string) =>
    `${branch} has no work over ${main}: a new request can be done right here, nothing to ask.`,
  onMain: (main: string) =>
    `This folder is on ${main}: a new request needs a branch of its own — npx twinfork branch <short-name-of-the-work>.`,
  begun: (branch: string, from: string, sha: string) =>
    `On ${branch} now. It began on ${from} at ${sha.slice(0, 7)}, and its review compares with that point: only what you change from here is in it.`,
  /** The person hears it now, not at the merge. */
  order: (branch: string, from: string, main: string) =>
    `${from} is not in ${main} yet, and ${branch} stands on it: ${from} is accepted and merged first. Tell the person so in one line.`,
  begunOnMain: (branch: string, main: string) => `On ${branch} now, begun on ${main}.`,
  whole: (branch: string, main: string) =>
    `${branch} is compared with ${main} now: the work it began on is in its review too.`,
  notBegun: (branch: string, main: string) => `${branch} is compared with ${main} already.`,
  detached: "detached HEAD — a new branch begins on a branch: check one out first",
  exists: (branch: string) => `there is a branch ${branch} already — pick another name`,
  notSetUp: (name: string) => `${name} is not set up for Twinfork — run npx twinfork first`,
  /** Work not committed would go along and show as the new branch's own. */
  loose: (from: string, files: readonly string[]) =>
    `${listed(files)} not committed. If it is the work of ${from}, commit it there first — on the new branch it would show as new. If it is already the new work, take it along: add --carry`,
  /** The review's own files: its answers and reasons are this branch's, the new one starts without them. */
  looseReview: (from: string, files: readonly string[]) =>
    `${listed(files)} not committed. That is the review of ${from}: commit it there first, the new branch starts without it`,
  commit: (from: string) => `twinfork: a new branch on ${from}, its review starts empty`,
} as const;

const SHOWN = 3;
const listed = (files: readonly string[]): string => {
  const more = files.length - SHOWN;
  return `${files.slice(0, SHOWN).join(", ")}${more > 0 ? ` and ${more} more` : ""} ${files.length === 1 ? "is" : "are"}`;
};

/** The base version's name on the screen: «base», or the branch and the moment this one began on. */
export const baseWord = (start: { from: string; at: number } | undefined, now?: number): string =>
  start ? `${start.from} at ${moment(start.at, now)}, where this branch began` : "base";
