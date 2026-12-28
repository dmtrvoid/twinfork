// The words of the piles the changes of a branch stand in (src/review/piles.ts): the block «Nothing differs», the block «Cannot be
// shown», what is left of each, the keeper's refusal of an accept that is not theirs, the merge dialog. A leaf: no imports.

const changes = (n: number): string => `${n} ${n === 1 ? "change" : "changes"}`;

/** «both», «all 3». */
const every = (n: number): string => (n === 2 ? "both" : `all ${n}`);

/** The agent's own words, ended as a sentence: others follow them. */
const sentence = (said: string): string => {
  const words = said.trim();
  return /[.!?…]["”»')\]]*$/.test(words) ? words : `${words}.`;
};

/** «a», «a and b», «a, b and c». */
const listed = (words: readonly string[]): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** The block of what changed in the code and not in the app. */
export const SAME = {
  title: (n: number): string => `Nothing differs · ${n}`,
  note: (n: number): string =>
    `The code changed, the versions do not differ.${n > 1 ? ` One accept for ${every(n)}.` : ""}`,
  tests: (files: readonly string[]): string =>
    `The tests of both versions say the same: ${files.join(", ")}`,
  /** No page named — it is not known which of those opened. */
  ran: (pages: readonly string[]): string =>
    `Its code ran on ${pages.length ? listed(pages) : "the pages opened"} in both versions: they look the same`,
  check: (names: readonly string[]): string =>
    `The agent's ${names.length > 1 ? "checks" : "check"} ${listed(names.map((n) => `“${n}”`))} ran its code in both versions: nothing differs at ${names.length > 1 ? "their" : "its"} end`,
  noEffect: "Only tests, comments or types: nothing the app runs",
  accept: (n: number): string => (n > 1 ? `✓ Accept ${every(n)}` : "✓ Accept"),
  /** On the card of a change that left the block after it was accepted there. */
  reopened: "Accepted as the same; a difference was found since",
} as const;

/** Why the agent says a change cannot be shown (src/reasons/cannot.ts `CANNOT_WHY`): after «Cannot be shown here: ». */
export const WHY = {
  clock: "it depends on the date or the time",
  "outside-answer": "it needs an answer of an outside service",
  "not-a-person": "it runs on a schedule or from a command, not by a person",
  "two-people": "it takes two people at the same moment",
  "goes-out": "its result leaves the app: an email, a call to a service",
  log: "its only result is a line in a log",
  device: "it needs another device or browser",
  production: "it runs only in production",
  load: "it shows only under load",
} as const;

/** The block of what changes the app and cannot be shown: read, never accepted. */
export const READ = {
  title: (n: number): string =>
    n === 1 ? "Cannot be shown — read it" : `Cannot be shown — read these · ${n}`,
  note: (n: number): string =>
    `Twinfork could not show what ${n === 1 ? "this changes. Read it" : "these change. Read them"}; send back what is wrong.`,
  cannot: (why: keyof typeof WHY): string => `Cannot be shown here: ${WHY[why]}.`,
  beforeAfter: (before: string, after: string): string =>
    `Before: ${sentence(before)} After: ${sentence(after)}`,
  testHolds: (test: string): string =>
    `Its test tells the versions apart: ${test} — fails on base, passes on the branch.`,
  testSaid: (test: string): string =>
    `The agent names a test: ${test}. Twinfork has not seen it tell the versions apart.`,
  /** The check was played; whether the code ran in it is not known. */
  unknown: (name: string): string =>
    `The agent's scenario “${name}” was played and nothing differs at its end. Whether it ran this code is not known.`,
  noWay: "Twinfork opened its pages and pressed their buttons: nothing of it showed.",
  testsSilent:
    "Its tests are to prove it. Twinfork has no result of them from both versions yet: they were not run, or could not run on base.",
  testsRed: (files: string[]): string =>
    `Its tests are to prove it. The test command failed on base for ${files.join(", ")} and named no test: it may not have started there. Set \`test.command\` and \`test.report\` in .twinfork/config.yml and Twinfork will tell which.`,
  noSteps: "The agent gave no steps to show it, and no word why.",
  ask: (n: number): string => `Ask the agent to show or explain${n > 1 ? ` · ${n}` : ""}`,
  /** Asked, and not gone yet. */
  askKept: "Goes to the agent with “Send back to agent”.",
  askSent: (ago: string): string =>
    `Asked the agent ${ago}. A scenario plays by itself with its next commit; what cannot be shown, it explains here.`,
  first: "Read the first one",
  next: "✓ Read, next",
  last: "✓ Read",
  /** In the refusal of a merge: read, and a comment of the person's on it is not answered. */
  waits: (n: number): string =>
    `${n} that cannot be shown ${n === 1 ? "waits" : "wait"} for the agent's answer`,
  /** In the thread of a change: an accept an earlier Twinfork took without a look. */
  marked: "you marked it read",
  /** For a screen reader: the mark of a row. */
  mark: (name: string, read: boolean): string => `${name}: ${read ? "read" : "not read"}`,
} as const;

/** What is left, after «2 of 4 accepted · ». */
export const LEFT = {
  toShow: (n: number): string => `${n} to show`,
  toAccept: (n: number): string => `${n} to accept`,
  toRead: (n: number): string => `${n} to read`,
  /** Once it is merged or sent back: the subjects of the commits, `feedback.md`, `twinfork status`, the refusal of a merge. */
  notRead: (n: number): string => `${n} not read`,
} as const;

/** The keeper refuses an accept: only what was shown is accepted by itself. */
export const GATE = {
  notShown: "Not shown yet: look at it first",
  same: "Nothing differs: accepted with its block",
  read: "Cannot be shown: read it, there is nothing to accept",
} as const;

/** What the merge dialog counts: not shown; shown, or the same, and not accepted; not read. */
export interface NotDone {
  notShown?: number;
  notAccepted?: number;
  notRead?: number;
}

export const MERGE = {
  /** The first part names what is counted: «Merge with 2 changes not shown yet and 1 not read?». */
  title: ({ notShown = 0, notAccepted = 0, notRead = 0 }: NotDone): string => {
    const left = (
      [
        [notShown, "not shown yet"],
        [notAccepted, "not accepted"],
        [notRead, "not read"],
      ] as const
    ).filter(([n]) => n > 0);
    return `Merge with ${listed(left.map(([n, how], i) => `${i ? n : changes(n)} ${how}`))}?`;
  },
  notShown: (n: number): string => `Not shown yet · ${n}`,
  notDecided: (n: number): string => `Shown, not decided · ${n}`,
  same: SAME.title,
  notRead: (n: number): string => `Not read · ${n}`,
  showNext: "Show the next one",
  readNext: "Read the next one",
} as const;
