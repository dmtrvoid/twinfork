// The two ready words under an empty comment box, and what «Take it out» asks of the agent — said by the box, the card and
// `feedback.md` alike. A leaf: plain strings.

export const READY_WORDS = {
  /** Asks the agent to put the change back as in base: known by the press, never guessed from what was typed. */
  take: "Take it out",
  /** A question: answered in words, the code stays. */
  why: "Why this way?",
} as const;
export type ReadyWord = keyof typeof READY_WORDS;

/** The words are still there: edited away, the comment is the person's own like any other. */
export const keepsReady = (word: ReadyWord, text: string): boolean => {
  const said = text.trimStart();
  const words = READY_WORDS[word];
  return said.startsWith(words) && !/^[\p{L}\p{N}]/u.test(said.slice(words.length));
};

/** What the person added to the ready words; "" — nothing. */
export const addedTo = (word: ReadyWord, text: string): string =>
  keepsReady(word, text)
    ? text
        .trimStart()
        .slice(READY_WORDS[word].length)
        .replace(/^[\s.,;:—–-]+/, "")
        .trim()
    : text.trim();

/** The box, and the comment in the card with the agent's answer. */
export const COMMENT_WORDS = {
  placeholder: "What is wrong?",
  /** Enter keeps it in the review; the agent gets it with the round («Send back to agent»). */
  hint: "↵ save · Esc close",
  dropLines: "Comment on the whole change",
  /** A line's number in the code. */
  pick: "Comment on this line; drag for several",
  you: "You",
  agent: "Agent",
  /** The agent took it and has not said it is done. */
  taken: "working on it",
  /** Its last word had no text. */
  done: "Done",
  answered: "Answered",
  /** The branch got a commit and nothing was said on the comment. */
  silent: "No answer; the branch has a new commit since",
  /** The lines a comment was on are not in the branch as they were. */
  moved: "changed since",
  onChanges: "On the changes",
  /** The row of a change whose comment is with the agent while its turn runs: it took it; it has it to take. */
  inWork: "in work",
  next: "next",
  /** Over what the agent settled without the person, before the buttons. It promises no full list. */
  decided: "The agent decided",
  onDecision: "Comment on this decision",
  /** Those past the first few. */
  moreDecided: (n: number) => `${n} more`,
  /** Refusals: the branch no longer tells the change the comment is on; its lines are not that change's. */
  toldAnew: "The agent has told its changes anew since: reload the page, then comment",
  otherLines: "These lines are not of this change",
} as const;

/** The steps of a comment that was sent, in its change's card: as each waits, goes on, is done (panel/agent-work.ts). */
export const COMMENT_STEPS = {
  label: "What became of the comment",
  sent: { wait: "Sent to the agent", now: "Sent to the agent", done: "Sent to the agent" },
  taken: { wait: "The agent takes it", now: "The agent takes it", done: "The agent took it" },
  changing: {
    wait: "The agent changes the code",
    now: "The agent is changing the code",
    done: "The agent changed the code",
  },
  answer: { wait: "The agent's answer", now: "The agent's answer", done: "The agent's answer" },
  version: {
    wait: "The new version comes up",
    now: "The new version is coming up",
    done: "The new version came up",
  },
  /** In place of the step it did not come to. */
  stopped: "The agent stopped without an answer",
} as const;

/** Lines of a file by its name: «structure.ts 147–152», «structure.ts 154 in base». */
export const linesName = (
  file: string,
  { side, from, to }: { side: "base" | "branch"; from: number; to: number },
): string =>
  `${file.split("/").pop() ?? file} ${from}${to > from ? `–${to}` : ""}${side === "base" ? " in base" : ""}`;

/**
 * The change a comment is on, before its words where they stand apart from its card: «Due date» · Label · structure.ts 147–152, or
 * the agent's decision in place of the lines.
 */
export const noteAbout = (c: {
  name: string;
  part?: string;
  lines?: { file: string; side: "base" | "branch"; from: number; to: number };
  decision?: { what: string };
}): string =>
  [
    `«${c.name}»`,
    c.part,
    c.lines && linesName(c.lines.file, c.lines),
    c.decision && `«${c.decision.what}»`,
  ]
    .filter((x) => !!x)
    .join(" · ");
