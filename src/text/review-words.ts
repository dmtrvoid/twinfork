// The words of the review, in one place: what the agent's state at an item is called, what a mark
// is called, what the decisions about the branch are called, what the item sheet says. Plain
// strings, no imports at all — the portal (React), the overlay in the page (another build) and the
// tutorial (Node, which reads this file as it is) take them from here, so a renamed word is one
// edit and a copy that drifted cannot exist.

/** The word for an accepted item seen again as something else. */
export const CHANGED_WORD = "changed since accepted";

/** The word for an item the agent answered «done» after the person's comment: open again. */
export const FIXED_WORD = "fixed · decide again";

/**
 * The fix round: the agent's turn is over and its fixes wait for the
 * person — the line over «Decide», its first section, the tag over the frames, the card's round and button.
 */
export const FIX_ROUND = {
  /** The line's head: «Agent finished round 2 · 19:41». */
  finished: (round: number, time: string) =>
    `Agent finished round ${round}${time ? ` · ${time}` : ""}`,
  /** The line's body: what is the person's to do. */
  check: (n: number) =>
    n === 1
      ? "It answered 1 comment. Check the fix: accept it, or comment again — it goes back to the agent."
      : `It answered ${n} comments. Check the fixes: accept them, or comment again — it goes back to the agent.`,
  /** The line's button off «Decide»: opens it on the first fix. */
  open: (n: number) => (n === 1 ? "Check the fix" : "Check the fixes"),
  /** «Decide»'s first section. */
  section: "Agent's fixes to check",
  /** The tag over the frames. */
  tag: (round: number) => `Agent finished · round ${round}`,
  /** The card's comment button on a fixed item. */
  again: "✎ Comment again",
  /** The card's block: what the item was when the person spoke, what it is now. */
  rounds: (from: number, to: number) => `Round ${from} → round ${to}`,
  /** The item is as it was when the person spoke. */
  same: "looks as it did",
} as const;

/** Where the agent stands with a remark; the same union as `AgentState` of types.ts. */
export type AgentWordKey = "waiting" | "taken" | "done" | "answered";

/** The agent's state at an item: the pill, the callout and the tutorial. */
export const AGENT_WORD: Record<AgentWordKey, string> = {
  waiting: "waiting for agent",
  taken: "agent working",
  done: "agent done",
  answered: "agent answered",
};

/** What the agent did, for a line of the conversation: «Agent · done · 12:03». */
export const AGENT_DID = { taken: "took it", done: "done", answered: "answered" } as const;

/** The person's verdict on an item, as a mark is read aloud and as the overlay's callout says it. */
export const MARK_WORD = {
  unseen: "not reviewed",
  accepted: "accepted",
  remark: "comment",
  question: "question",
  changed: CHANGED_WORD,
  fixed: FIXED_WORD,
} as const;

/** What a press on an item's mark does — its hint. */
export const MARK_PRESS = {
  select: "Show this change",
  accept: "Accept",
  undo: "Undo accept",
  /** Nothing of the change was on screen: only what was shown is accepted. */
  unseen: "Not shown yet — look at it first",
} as const;

/** The glyph in front of a verdict in the callout. */
const GLYPH = { accepted: "✓", remark: "✎", question: "?" } as const;

/** Where the item panel is, seen from the site: beside it, under it, or — folded, on a narrow window — one bar under it; or the
 * change's own line under the site, which has the buttons but not the words of what changed. */
export type PanelPlace = "right" | "below" | "bar" | "line";

/**
 * The callout's last line for an item one decides: the decision is in the panel, the page has no buttons for it. The arrow
 * points where the panel is; the bar is right under the site with the item's buttons in it.
 */
export const DECIDE_IN_PANEL: Record<PanelPlace, string> = {
  right: "Decide in the panel →",
  below: "Decide in the panel ↓",
  bar: "Decide below ↓",
  line: "Decide below ↓",
};

/** The callout's word when something of the page (a dialog, a sheet) stands over the selected element. */
export const UNDER_WINDOW = "under a window of the page";

/** The item's state in the callout's words: «✓ accepted», «✎ comment · waiting for agent»… */
export function calloutWord(
  verdict: "accepted" | "remark" | "changed" | undefined,
  question: boolean | undefined,
  agent: AgentWordKey | undefined,
): string | null {
  if (verdict === "accepted") return `${GLYPH.accepted} ${MARK_WORD.accepted}`;
  if (verdict === "changed") return CHANGED_WORD;
  if (verdict !== "remark") return null;
  const word = question
    ? `${GLYPH.question} ${MARK_WORD.question}`
    : `${GLYPH.remark} ${MARK_WORD.remark}`;
  return agent ? `${word} · ${AGENT_WORD[agent]}` : word;
}

/** The decision about the branch: the panel, the bar's menu, the dialogs and what they say after. */
export const DECISION = {
  return: "Send back to agent",
  /** Why the button is off with nothing to send: a recorded scenario alone tells the agent nothing. */
  returnNothing:
    "Nothing to send back yet: write a comment, a question or an objection first — a recorded scenario alone tells the agent nothing",
  /** The button when the agent's session has ended and Twinfork continues it. */
  returnAndStart: "Send back and start agent",
  merge: "Merge into main…",
  discard: "Discard branch…",
  /** «↩ Chat»: the head's button and the card's. */
  chat: "Chat",
  chatCard: "Back to chat",
  chatHint: "Open the agent's chat to give it the next task — this review stays as it is",
  summary: "Summary",
  /** The menu item's hint: the request leaves the machine (README, «What leaves the machine»). */
  summaryHint:
    "Asks the Anthropic API for a summary: the sheet shows what goes, and sends nothing until you press its button",
  /** The confirming buttons of the dialogs and what they say after. */
  mergeNow: "Merge into main",
  mergeAnyway: "Merge anyway",
  discardNow: "Discard branch",
  merged: "Merged into main",
  /** Under it, only when a session of the branch was waiting as the merge was made. */
  agentTold: "The agent has been told about the merge.",
  discarded: "Branch discarded",
  nothingChanged: "Nothing changed",
  toList: "Back to reviews",
  /** The menu «⋯» of the panel's head and the review rail's cell. */
  menu: "Branch decision",
  status: "Environment status",
  /** The head's count once everything is accepted: «6 of 6 accepted · ready to merge» (ui.js `UI.reviewHead`). */
  readyToMerge: "ready to merge",
  /** The head's word instead of «ready to merge» when a merge would conflict with main. */
  conflictWithMain: "conflict with main",
} as const;

/**
 * The project's folder around a merge while main is open nowhere: the merge does not switch it. Before the press, after it,
 * and the quiet button that takes the folder to main. The branch's name goes between `stays` and the rest.
 */
export const FOLDER = {
  stays: "Your folder stays on",
  staysWhere: "Your folder stays where it is",
  /** After the merge, the folder on the reviewed branch: its agent works there. */
  goOn: ", the agent goes on there",
  switch: (main: string) => `Switch to ${main}`,
  switched: (main: string) => `Your folder is on ${main} now.`,
  notSwitched: (why: string) => `The folder was not switched. ${why}`,
  /** The command line, after «Merged …»; `quoted` — the path for a shell. */
  cli: (path: string, branch: string | null, main: string, quoted: string) =>
    `${path} is still ${branch ? `on ${branch}` : "where it was"}. To go to ${main} there: git -C ${quoted} switch ${main}`,
} as const;

/** Compare the branch with main again; `quoted` — its name for a shell. */
export const wholeCommand = (quoted: string): string => `npx twinfork branch ${quoted} --whole`;

/** The merge of a branch that stands on another one main does not have. */
export const STANDS_ON = {
  /** The head's word in place of «ready to merge», also of `twinfork status`. */
  hold: "another branch goes first",
  title: (from: string) => `${from} goes into main first`,
  text: (branch: string, from: string) =>
    `${branch} began on ${from}, and that work is not in main yet. A merge now would bring it along, looked at or not.`,
  way: (from: string) => `Accept and merge ${from}, then merge this one.`,
  open: (from: string) => `Open the review of ${from}`,
  both: "Or review both together:",
  /** The merge's own refusal; `left` — what it left behind, `both` — the command. */
  refused: (branch: string, from: string, main: string, left: string, both: string) =>
    `${branch} began on ${from}, and that work is not in ${main} yet: a merge would bring it along. ${left}: accept and merge ${from} first, or review both together — ${both}`,
} as const;

/**
 * The merge dialog when the
 * merge cannot pass and the review already knows it — a conflict with main, or a review of uncommitted changes. No merge
 * button in it; «Send back to agent» is the main one. The head says «conflict with main» in place of «ready to merge».
 */
export const MERGE_BLOCK = {
  conflictTitle: (main: string) => `This merge would conflict with ${main}`,
  conflictBox: (n: number) => `Conflict in ${count(n, "file", "files")} — nothing would change:`,
} as const;

/**
 * The merge dialog of a review of work not committed: the agent is asked to commit it, or the person has Twinfork do it.
 * `rest` — the branch has commits of its own and only these files are left out of them.
 */
export const COMMIT_WORK = {
  title: "One step before the merge: a commit",
  titleRest: (n: number) =>
    n === 1 ? "One file is not committed" : `${n} files are not committed`,
  accepted: "You accepted everything.",
  text: "This work is not committed yet, and only commits go into main.",
  textRest: (n: number) =>
    `The branch has its commits, but ${n === 1 ? "this file is" : "these files are"} not in them, and only commits go into main.`,
  textLeft: (n: number) =>
    `The agent committed its work and left ${n === 1 ? "this file" : "these files"} out.`,
  more: (n: number) => `and ${n} more`,
  without: (n: number) => `Merge without ${n === 1 ? "it" : "them"}`,
  withoutHint: (n: number) =>
    `Merged without ${n === 1 ? "it, the file stays" : "them, the files stay"} in your folder as ${n === 1 ? "it is" : "they are"}.`,
  ask: "Ask the agent to commit",
  self: "Commit it myself",
  noAgent: "No agent is connected to this branch, so Twinfork can make the commit.",
  selfTitle: (branch: string) => `Commit and merge ${branch}?`,
  selfTitleOnly: (branch: string) => `Commit the work of ${branch}?`,
  selfText:
    "Twinfork commits these files exactly as you saw them. The project's commit hooks do not run.",
  message: "Commit message",
  commitAndMerge: "Commit and merge",
  commit: "Commit",
  back: "Back",
  askedTitle: "The agent is asked to commit",
  asked: "The merge opens here when the commit comes. What you accepted stays accepted.",
  notMerged: "Committed, but not merged:",
  /** The keeper's refusals of a commit by Twinfork. */
  movedOn:
    "The work changed since this dialog opened — nothing was committed. Close it and look at the review again",
  notOpen: (branch: string) =>
    `${branch} is open in no folder any more — there is nothing to commit from`,
} as const;

/**
 * The card at the top of the list once nothing is left to decide:
 * what the review came to and what to do next. Four states — complete, finished with comments, sent, merged.
 */
export const END = {
  complete: {
    title: "Review complete",
    text: (n: number) =>
      `All ${count(n, "item", "items")} ${n === 1 ? "is" : "are"} accepted, nothing is waiting for a comment. The branch is ready to merge.`,
    /** The files behind the green that only a person saw; `inPart` — their page was compared, not all of it. */
    byEye: (n: number, inPart: boolean) =>
      `${n} only looked at, not compared${inPart ? " in full" : ""}:`,
  },
  comments: {
    title: (k: number) => `Review finished · ${count(k, "comment", "comments")}`,
    more: (n: number) => `and ${n} more`,
    text: "Send them back: the agent picks them up and commits to this branch. When it has, a line over the pages offers the new version — only what it changed is looked at again.",
  },
  sent: {
    title: (k: number) => `Sent to agent · ${count(k, "comment", "comments")}`,
    text: (branch: string) =>
      `Waiting for a new commit on ${branch}. A line over the pages will offer the new version — accepted items that did not change stay accepted.`,
  },
  /** The window of the merge and the card of the review opened again say the same: it is over, nothing is left to do. */
  merged: {
    title: DECISION.merged,
    text: (branch: string) => `${branch} is in main, this review is its record.`,
    /**
     * `round` — the agent's next code on this branch opens here by itself (the review is up, or marked «Follow the branch»);
     * else nothing is promised: the next review starts when the person asks for it.
     */
    over: (round: boolean) =>
      `That is all. Ask the agent for the next thing${round ? " — its work opens here as a new round" : ""}.`,
    stops: "Both versions stop by themselves.",
    stopped: "Both versions are stopped.",
    /** The status of the review whose versions stopped: the same, and the way back for whoever wants one. */
    record: (branch: string) =>
      `${branch} is in main, this review is its record. Both versions are stopped; “Start environments” brings them back.`,
    done: "Done",
  },
  /**
   * The branch was set back to a main that moved on — git
   * counts it merged, the commit the review looked at is not in main. The truth and the command that brings it back
   * (`branch` as the shell should get it), as Discard gives one.
   */
  reset: {
    title: "Branch reset to main",
    text: (branch: string, sha: string) =>
      `The ${branch} branch was reset to main — the reviewed commit ${sha.slice(0, 7)} is not in main. To bring it back:`,
    restore: (branch: string, sha: string) => `git branch -f ${branch} ${sha}`,
  },
} as const;

/** The line over the composer once a merge stopped on a conflict. */
export const conflictLine = (n: number): string =>
  `Conflict with main in ${count(n, "file", "files")} — the agent merges main and resolves it`;

/** Who picks up what «Send back to agent» sends: the line above the button. */
export const WAKE = {
  waiting: {
    lead: "An agent is waiting in its session",
    rest: " and will pick the comments up by itself. You can keep writing in that session meanwhile.",
  },
  sent: {
    lead: "Sent",
    rest: "The agent is woken and works through the comments. Its answers appear in the item list.",
  },
  start: {
    lead: "The agent's session has ended.",
    rest: " Twinfork will continue it for this branch, with the same permissions that session had; its output goes to a log next to the review.",
  },
  failed: {
    lead: "The comments are saved, but the agent could not be started:",
    rest: "Type /twinfork-feedback in its session, or start it yourself.",
  },
  started:
    "The agent is started and works through the comments. Its answers appear in the item list.",
  none: {
    lead: "No agent is listening for this branch.",
    rest: " The comments are saved in the branch; in the agent's session type",
    command: "/twinfork-feedback",
  },
} as const;

/** A piece of a sentence: plain words, or a command or path in mono. */
export type Piece = string | { code: string };

/**
 * The comments went out and
 * the agent has not said it has them — the plaque in the dialog, the four ways to bring the agent back, the head's row that
 * opens them again.
 */
export const NOT_TAKEN = {
  plaque: "Saved in the branch — nobody has taken it yet.",
  title: "To bring the agent back",
  /** The head's row: the round the comments are for (the one the agent's commit opens). */
  head: (round: number) => `round ${round} not taken yet`,
  headHint: "Open the ways to bring the agent back",
  /** The four steps; `folder` — where the branch is checked out when the portal knows it. */
  steps: (folder?: string): Piece[][] => [
    ["Its session is open — type ", { code: "/twinfork-feedback" }, " there."],
    [
      "It is closed — in ",
      ...(folder ? [{ code: folder }, " "] : ["the branch's folder "]),
      "run ",
      { code: "claude --resume" },
      ", pick the session, then ",
      { code: "/twinfork-feedback" },
      ".",
    ],
    [
      "No such command — the plugin is not installed: ",
      { code: "npx twinfork plugin" },
      " prints how.",
    ],
    ["Another agent — point it at ", { code: ".twinfork/feedback.md" }, "."],
  ],
  /** The end card, in place of «Sent to agent» while nobody has taken it. */
  cardTitle: (k: number) => `Saved in the branch · ${count(k, "comment", "comments")}`,
  cardText: (branch: string) =>
    `Nobody has taken it yet — the head says how to bring the agent back. Waiting for a new commit on ${branch}; a line over the pages will offer the new version.`,
} as const;

/**
 * Why «Discard branch…» is off, under the menu of the decision: git will not delete
 * a branch that is checked out — where it is, and what frees it.
 */
export const DISCARD_BLOCKED = {
  main: "The branch is checked out in the main checkout — switch it to another branch to discard",
  worktree: (path: string) =>
    `The branch is checked out in worktree ${path} — discard after git worktree remove`,
} as const;

/**
 * The composer at the foot of the review panel: a line by default, C opens it on the selected item, Esc folds it, ⌘↵ saves.
 */
export const COMPOSER = {
  /** The folded line's words. */
  line: "Comment on the selected item…",
  /** The box's own name for a screen reader. */
  name: "Comment box",
  placeholder: {
    comment: "What is wrong and what to do",
    question: "What do you want to know",
  },
  /** The text box's accessible name by mode (an objection's is its placeholder's head, «How it should be»). */
  label: { comment: "Comment", question: "Question", objection: "How it should be" },
  /** The word after the chip when the box is not a plain comment. */
  mode: { question: "question", objection: "objection" },
  /** Nothing is selected: the box has no item to speak about. */
  none: "Select an item to comment on",
  /**
   * The box always has an addressee — «Comment on <b>package.json</b>»,
   * «Comment on <b>the whole branch</b>»; with an item or a file in front, the switch «This item | Whole branch».
   */
  on: "Comment on",
  wholeBranch: "the whole branch",
  scope: { item: "This item", file: "This file", branch: "Whole branch" },
  /** The folded line when nothing is selected (the box speaks to the whole branch). */
  lineBranch: "Comment on the whole branch…",
  /** Under a note to the whole branch: what the agent gets (no item, nothing to accept). */
  branchSends: "The agent gets: a note on the whole branch, in its own section of the feedback.",
  saveKey: "↵",
  /** Over the box on an accepted item: the comment takes the accept back. */
  accepted: "You accepted this item. Sending a comment takes the accept back.",
  /** Under the box, always, as in Claude: ↵ saves, ⇧↵ is a new line. */
  keys: "↵ save · ⇧↵ new line",
} as const;

/**
 * The words of the button that writes to an item, by where the agent is: it said «done» — comment again (the fix is the
 * person's to check); it answered — reply.
 */
export function writeLabel(agent: AgentWordKey | null | undefined): string {
  if (agent === "done") return FIX_ROUND.again;
  if (agent === "answered") return "✎ Reply";
  return "✎ Comment";
}

/**
 * The list of what goes back the comments, each opens to
 * its whole text; a lens element stays one item and shows only the changes inside that were commented.
 */
export const RETURN_LIST = {
  only: "Only comments",
  all: "All items",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  /** «16 changes inside · comment» (a question says «question»). */
  inside: (changes: number, word: string) =>
    `${count(changes, "change", "changes")} inside · ${word}`,
  /** The fold of the changes with no comment of a lens element. */
  others: (n: number) => `${n} other ${n === 1 ? "change" : "changes"} inside, no comments — show`,
  hideOthers: "hide",
} as const;

/** The item sheet's words: a question says so, and saves as one. */
export const SHEET = {
  questionNote: "Question: the agent answers in words and leaves the code alone",
  saveRemark: "Save comment",
  saveQuestion: "Save question",
} as const;

/**
 * A comment that ends in «?» goes to the agent as a question (`isQuestion`): the words under the box and in the «Send back» sheet say so
 * before it is sent, and one press makes it a fix.
 */
export const ASKED = {
  sentAs: "Sent as a question — the agent will answer, not change code",
  makeFix: "Make it a fix",
  /** In the box, after «Make it a fix»: what it is now, and the way back. */
  sentAsFix: "Sent as a fix — the agent will change the code",
  makeQuestion: "Make it a question",
} as const;

/** The «Comments» tab: files with a comment and no element on the page (they count in the tab, so they are listed). */
export const COMMENTED_FILES = {
  title: "Files",
  open: "Open",
} as const;

/** The count of a branch told as changes, and the words of its boxes in the dialogs. */
export const TOLD_COUNT = {
  commented: (n: number) => `${n} commented`,
  /** Under the list, over the merge: nothing is left to decide. */
  allAccepted: (n: number) => (n === 1 ? "The change is accepted" : `All ${n} changes accepted`),
  /** «Send back to agent» there: what goes, by number. */
  sendComments: (n: number) => `Send ${count(n, "comment", "comments")} to agent`,
  /** They went: the button opens who takes them. */
  sentToAgent: "✓ Sent to agent",
  acceptedBox: "Accepted — the agent leaves them as they are",
  openBox: "Not decided — you decide on them in the next round",
  partsTaken: (names: readonly string[]) => `accepted in part: ${names.join(", ")}`,
  waits: "comment waiting for agent",
  more: (n: number) => `${n} more`,
  mergeTitle: (n: number) => `Merge with ${count(n, "change", "changes")} not accepted?`,
  mergeComments: "Merge with comments not answered?",
} as const;

/** The line in the review's head while a turn of the branch's agent runs (review/AgentLine.tsx). */
export const AGENT_WORK = {
  /** Its name is not known. */
  someone: "The agent",
  /** `sent` — the comments it has of this round, `answered` — of them; none sent — a turn of something else the review gave it. */
  line: (agent: string, { sent, answered }: { sent: number; answered: number }) =>
    sent === 0
      ? `${agent} is working`
      : sent === 1 && answered === 0
        ? `${agent} is working on your comment`
        : `${agent} is working · ${answered} of ${count(sent, "comment", "comments")} done`,
  chat: (agent: string) => `${agent} is working · asked in its chat`,
  chatNote: "Nothing was sent from here. The version you see stays until you press “Show latest”.",
} as const;

/** Twinfork's own list of a branch told as changes: a check under them, it holds the merge only where the person spoke. */
export const OWN_LIST = {
  held: (n: number) =>
    `${n} ${n === 1 ? "item" : "items"} of Twinfork's own list with your comment`,
} as const;

/**
 * An objection to an Effect of a Root cause (with the button «Object»): the row, the sheet, the callout on the page, the foot.
 */
export const OBJECTION = {
  button: "Shouldn't change",
  /** The button's hint: what pressing it claims. */
  hint: (root: string) => `This element should not have changed following ${root}`,
  tag: "objection",
  claim: "should not have changed",
  claimHead: "You claim",
  claimText: (effect: string, root: string) =>
    `Element “${effect}” should not have changed following ${root}`,
  placeholder: "How it should be — optional",
  save: "Save objection",
  keep: "Keep open",
  withdraw: "Withdraw objection",
  /** «You · round 1 · objection on VAT». */
  said: (effect: string) => `objection on ${effect}`,
  gone: (effect: string) => `${effect} no longer differs`,
  still: "still differs",
  /** «1 objection — not ready»: the foot and the merge refusal say the same. */
  count: (n: number) => count(n, "objection", "objections"),
  notReady: "not ready",
  /**
   * The accepted Root cause's line: «accepted · Effects go with it, except one».
   */
  rootAccepted: (n: number) => `accepted · Effects go with it, except ${n === 1 ? "one" : n}`,
} as const;

/** «1 item», «5 items»: the English count, here so this file still imports nothing. */
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The note at the right of «Off the page»: the pages of the branch
 * nobody has opened — or, when every such page was opened, the files that showed nothing there.
 */
export const OFF_PAGE_NOTE = {
  pagesUnseen: (n: number) => `${count(n, "branch page", "branch pages")} not viewed yet`,
  /**
   * The block of the pages of the config's `routes` nobody opened: its title is `pagesUnseen` of them,
   * then why they are there; the rows — each page and «Open».
   */
  routesWhy: "Listed in routes: of .twinfork/config.yml — the change may be on any of them.",
  routesAll: (n: number) => `Show all ${n}`,
  routesFewer: "Show fewer",
} as const;

/** Code that changed while the screen stays the same: what the head and `feedback.md` say of it. The section «Code changed» is gone. */
export const REFACTORING = {
  apiWarn:
    "The response changed: another client of this endpoint (an app, a script) would break. Twinfork sees only this site.",
  /** The head: the files seen by their route whose edit may not have run — «1 code change to look at». */
  head: (n: number) => `${count(n, "code change", "code changes")} to look at`,
  /** `feedback.md`: a component's file whose code changed while the pages compared draw the same, not accepted yet. */
  feedback:
    "Code changed — no difference as the pages opened; other input was not tried. The person reads the code and accepts.",
  /**
   * `feedback.md`: a file seen by its route whose edit may not have run as the page opened — said honestly, and
   * what makes it shown.
   */
  mayNotRun:
    "Its page was open in both, but the edit stands where opening it may not have run it. The person looks at it; a scenario that runs it would show it.",
} as const;

/** How the way to a difference in an answer ends: by what the server answered, not by an element (`Replay.answered`). */
export const ASKED_AGAIN = {
  differs: "✓ Asked again — the answers still differ",
  same: "Asked again — this time the answers are the same",
  unasked: "Steps done, but the page did not send the request",
  /** Of `AskedAgain` (src/compare/steps.ts). */
  detail: ({
    how,
    request,
    what,
    alike,
  }: {
    how: "differs" | "same" | "unasked";
    request: string;
    what?: string;
    alike?: true;
  }): string =>
    how === "differs"
      ? `${request}${what ? ` · ${what}` : ""}.${alike ? " The page itself looks the same in both." : ""}`
      : how === "same"
        ? `${request} · base and branch`
        : `${request} — not sent in both versions`,
} as const;

/** A version nobody signed in: the config names a test user, and the auto login did not get through. */
/** Beside the login mark while a change only a guest sees is shown. */
export const AS_GUEST = {
  title: "Shown logged out",
  body: "Only a guest sees this change. The next one opens signed in again.",
  /** Where the databases go back too. */
  goes: "What you enter here is not kept.",
  dismiss: "Dismiss",
} as const;

export const NOT_LOGGED_IN = {
  chip: "Not logged in",
  title: "Not logged in: auto-login failed",
  body: (sides: readonly string[]): string =>
    sides.length > 1
      ? "Both versions are open as a guest, and the list compares what a guest sees."
      : `${sides[0]} is open as a guest, the other version is logged in: the list compares the two.`,
  noFormTitle: "Auto-login failed",
  noForm: (sides: readonly string[], path: string): string =>
    `${sides.join(" and ")}: no sign-in form at ${path}. Check login.path in .twinfork/config.yml.`,
  /** The form was sent, and the site still stands on its sign-in page: the rest is the person's. */
  asksTitle: "Auto-login needs you",
  asks: (sides: readonly string[]): string =>
    `${sides.join(" and ")}: the sign-in form was sent, and the site still asks for something — a code, it seems. Finish signing in in ${sides.length > 1 ? "both versions" : "that version"}; the review goes on by itself.`,
  retry: "Retry login",
} as const;

/**
 * The files loaded on a
 * compared page with nothing differing there — one quiet block, no item; the files no compared page loaded — a block of
 * their own, not quiet; the head when only files are left.
 */
export const QUIET = {
  /**
   * What the comparison found, not «the screen is the
   * same»: it claimed more than the tool knows. The line of a list with nothing differing; with a file whose edit shows
   * after an action, of what was opened.
   */
  noDifference: "No difference found by the comparison.",
  noDifferenceOpened: "No difference found on what was opened.",
  /**
   * The versions diverged — the two frames show different states, so nothing found or not found on them is a
   * comparison; the page is not seen until it is opened again.
   */
  diverged: "The versions diverged — not compared.",
  /**
   * The same line with items of other pages under it: it speaks of this page only. «No difference found on this page» over a
   * list was read as «the branch has no changes» — the second sentence says whose the list under it is.
   */
  noDifferenceHere: "Nothing differs on this page. The items below are on other pages.",
  /**
   * Nothing differs here, and pages of the branch's files are not opened yet: «No difference found by the comparison.» read
   * as the verdict of the whole branch, the pages left grey under it (seen on a real project). The line names this
   * page and what is left.
   */
  noDifferenceYet: (path: string, unviewed: number) =>
    `Nothing differs on this page (${path}) — ${count(unviewed, "branch page", "branch pages")} not viewed yet.`,
  /**
   * Both documents answer the same 5xx and the browser drew the page anyway (a dev server's error document the client
   * replaces — a Next.js route): it is compared; the code is said beside the list.
   */
  drewDespite: (status: number) =>
    `Both versions answer HTTP ${status} for this page, but the browser drew it — compared as drawn.`,
  /**
   * Both versions answer the same
   * error for the page — the code is the real one, the line stands where «No difference found» would, and says there is
   * nothing to compare.
   */
  bothError: (status: number) =>
    `Both versions answer ${status} here — there is nothing to compare.`,
  /** The block of the files whose lines touch nothing (`FileGroup.touches`): they hold nothing. */
  title: "Only code changed — no difference found by the comparison",
  sub: (files: number, pages: number) =>
    `${count(files, "file", "files")}${pages ? ` · ${count(pages, "page", "pages")} compared` : ""} · comments, whitespace, import order or types only`,
  /** A file's edit the comparison does not read holds the merge until a person looks. */
  cannotSee: {
    title: "Comparison cannot see this edit",
    /** By what its lines touch, each once (`cannotSeeWhy`). */
    why: {
      masked: "Moments a few seconds apart are taken as one.",
      style: "Shadows, gradients, opacity and pictures are not compared.",
      code: "It reads what a page draws, not the code behind it.",
    },
    /** The file's page has a value base says differently on every open. */
    noise: "This value differs on every open.",
    todo: "Switch the versions and look.",
  },
  /** The edit is in a state the walk did not open; opening it compares it. */
  afterAction: {
    title: "Not checked — the edit shows after an action",
    todo: "Open that state, it will be compared. Or look yourself and accept.",
  },
  /**
   * A file of the branch on a page compared in
   * part. What the comparison did not take, nothing opens: only a person.
   */
  inPart: {
    title: (pages: number) =>
      `Comparison did not see all of ${pages > 1 ? "these pages" : "this page"}`,
    todo: "Look at the rest yourself and accept.",
  },
  /** Beside «ready to merge» — files accepted by looking, not compared. */
  byEye: (n: number) => `${n} by eye`,
  nothing: "Nothing to accept",
  notChecked: (n: number) => `${count(n, "file", "files")} not checked`,
  /** The collapsed bar's: «Nothing to accept · 12 not checked». */
  notCheckedShort: (n: number) => `${n} not checked`,
  toLook: (n: number) => `${count(n, "file", "files")} to look at`,
  toLookShort: (n: number) => `${n} to look at`,
  pagesToLook: (n: number) => `${count(n, "page", "pages")} to look at`,
} as const;

/**
 * An item accepted in an earlier round whose page
 * the going round has not opened — the row's line, the head and the foot, the chip on «Merge into main…», the merge's
 * list and refusal, and the line for the agent in `feedback.md`.
 */
export const RECHECK = {
  /** «not checked in round 2» — then « · open <page> to check» on the row. */
  notChecked: (round: number) => `not checked in round ${round}`,
  open: "open",
  toCheck: "to check",
  /** «2 to recheck»: the head, the foot and the chip. */
  count: (n: number) => `${n} to recheck`,
  /**
   * The merge dialog's title when nothing else holds the branch: decisions, as its lines are and as the number has
   * been (`Readiness.decisions.recheck`).
   */
  title: (n: number, round: number) =>
    `Merge with ${count(n, "decision", "decisions")} not checked in round ${round}?`,
  /** The merge refusal (`twinfork merge` without --force): «2 not checked in round 2». */
  refusal: (n: number, round: number) => `${n} not checked in round ${round}`,
  /** `feedback.md`, after the item's line under «Accepted». */
  agent: (round: number) => `not checked by the person in round ${round}`,
  /** The merge dialog's lines of accepted decisions to recheck, under those not made: «Accepted, not checked in round 2 · 3». */
  head: (n: number, round: number) => `Accepted, not checked in round ${round} · ${n}`,
} as const;

/** A line of the merge dialog stands for one decision — a group's members, or an element with the steps under it. */
export const MERGE_LINE = {
  /** After a group's name: «Day rows Mon…Hol · 7 changes», «· 5 of 7 changes» when some are decided. */
  changes: (open: number, held: number) =>
    open < held
      ? `${open} of ${count(held, "change", "changes")}`
      : count(open, "change", "changes"),
  /** After an element's name: the steps that go with it. */
  under: (n: number) => `and ${count(n, "step", "steps")} under it`,
} as const;

/** What a line of state says after what it is: it is told, not asked. */
export const STATE_LINE_TAIL = "not an item, does not hold the merge";

/** The tasks of an app the screen is not on — counted, not shown. */
export const TASK_ELSEWHERE = {
  line: (n: number, app: string) =>
    `${n === 1 ? "1 task is" : `${n} tasks are`} on the ${app} app — not shown here`,
  switch: (app: string) => `Switch to ${app}`,
} as const;

/** The card of a branch file under «Off the page»: where to open it, whose Root cause it is. */
export const FILE_CARD = {
  open: "Open",
  /**
   * A migration that changes existing rows
   * — «changes existing rows (2 UPDATE, 1 DELETE), no item shows how», and the way to its lines.
   */
  changesRows: (counts: ReadonlyArray<{ word: string; n: number; more?: true }>) =>
    `changes existing rows (${counts.map((c) => `${c.n} ${c.word}`).join(", ")}${counts.some((c) => c.more) ? " or more" : ""}), no item shows how`,
} as const;

/** What an element looks like that the comparison does not read: its colours, its font, its size and place it does. */
const UNREAD_LOOK = "shadows, gradients, opacity and pictures";

/** The external tool a task was set in, by its name (the keys are `TaskSource`). */
export const TASK_TOOL = { drawbridge: "Drawbridge", agentation: "Agentation" } as const;

/**
 * What the comparison found at a task's element, for the agent (`feedback.md`, `tasks.md`). What it does not read is named: «no change» says nothing of it; a rewritten page is not
 * compared element by element at all.
 */
export const TASK_CHECK = {
  notFound: "the element was not found on base",
  rewritten: "the page is rewritten, not compared element by element",
  nothing: `no change found at the element; ${UNREAD_LOOK} are not compared`,
  changed: (items: string) => `changed at the element — ${items}`,
} as const;

/**
 * A task on the comparison screen — its row in the list
 * and its frame and card on the site.
 */
export const TASK_WORD = {
  row: (n: number, label: string, tool: string) => `Task ${n} · ${label} · ${tool}`,
  /** What Twinfork compared, not «nothing changed». */
  rewritten: "Page rewritten — compare by eye",
  nothing: `No change found — ${UNREAD_LOOK} are not compared`,
  agentDone: "the agent says done",
  notFound: "Element not found",
  unchecked: "Not checked yet",
  open: (path: string) => `Open ${path}`,
  accept: "Accept",
  acceptAnyway: "Accept anyway",
  comment: "Comment",
  /** A task's cell in the collapsed strip (its name for the screen reader and the tooltip). */
  cell: (n: number, text: string) => `Task ${n}: ${text}`,
  /** The task's card on the page (src/agent/overlay.ts). */
  card: (n: number, tool: string) => `✎ Task ${n} · ${tool}`,
} as const;

/** Why the agent's copy of the review in the branch does not read. */
const UNREADABLE = {
  "not-json": "is cut off or is not JSON",
  shape: "is not in the form Twinfork reads",
} as const;

/**
 * The agent's copy of the review in the branch (`STATE_PATH`) does not read: a banner over the sites, a line of `status`.
 * `kept` — the keeper has the person's decisions itself; false — they came in that file alone.
 */
export const AGENT_FILE = {
  title: "The agent's review file cannot be read",
  text: ({ why, kept }: { why: keyof typeof UNREADABLE; kept: boolean }): string =>
    `.twinfork/state.json in the branch ${UNREADABLE[why]}: the agent's answers in it are not taken. ${
      kept ? "Your decisions are kept." : "The decisions it carried could not be read either."
    } Ask the agent to write the file again.`,
  status: (why: keyof typeof UNREADABLE): string =>
    `The agent's review file (.twinfork/state.json) cannot be read, it ${UNREADABLE[why]}: its answers are not taken — ask the agent to write it again`,
} as const;

/**
 * The keeper could not read the saved review (the draft) and
 * started from the branch's file. The reason, with the name of the copy that was kept, is the
 * keeper's own text (`ReviewStore.loadError`).
 */
export const LOAD_ERROR = {
  title: "The saved review could not be read",
  tail: "The review starts from the branch file; what was accepted in the unreadable one is not shown.",
} as const;

/**
 * A scenario file of the branch (the agent's, or the person's
 * once sent back) is the branch's — it is only run. The mark in the panel and the refusal say so
 * without naming who wrote it.
 */
export const SCENARIO_IN_BRANCH = {
  mark: "in branch",
  onlyRun: (name: string) => `“${name}” is in the branch — it can only be run`,
} as const;

/** «Summary» sends only the text the person was shown. */
export const SUMMARY_WORD = {
  changed: "The review changed since you looked — check the text before sending",
} as const;

/**
 * The items of states the person left without a
 * word — one block under the list, out of the count; a row per state with the way back and «Drop».
 */
export const EARLIER = {
  title: "Earlier states",
  /** Why the merge is held: the head, the merge's refusal. */
  count: (items: number) => `${count(items, "item", "items")} left without a verdict`,
  more: (states: number, items: number) =>
    `+ ${count(states, "more state", "more states")} · ${count(items, "item", "items")}`,
  round: (n: number) => `round ${n}`,
  goThere: "Go there",
  accept: "✓ Accept",
  drop: "Drop",
  dropAll: "Drop all",
  /** What the block is… */
  what: (thisPage: boolean) =>
    `${thisPage ? "This page" : "Pages"} after your earlier clicks. Not decided, so they hold the merge.`,
  /** …and what «Drop» does. */
  dropNote: "Drop takes them out of the review, not the branch.",
  /** A step done in one version only (`done`): what the person is asked about. */
  step: (done: "base" | "branch") =>
    `Should only ${done === "base" ? "base" : "the branch"} have it? Yes — Accept. Not about this branch — Drop.`,
  /** Under a route that stopped at such an item. */
  stopped:
    "The page did not come to the same state again — it may depend on chance (a random code, another player). If you cannot tell what changed, drop it.",
  showSteps: (n: number) => `Show the ${n} steps`,
  /** The items that are the edit of an item of the list once more (compare/earlier-alike.ts), as one line. */
  times: (n: number) => `× ${n}`,
  alike: (n: number, accepted: boolean) =>
    `the same column and kind of edit as item ${n}${accepted ? ", accepted" : ""}`,
  acceptWith: (n: number) => `✓ Accept with ${n}`,
  acceptAll: (n: number) => `✓ Accept ${n}`,
  show: (n: number) => `Show ${n}`,
  hide: "Hide",
} as const;

/**
 * The elements whose only change is their testid — no items; one line under
 * the list, out of the count, opening into what they used to be.
 */
export const HIDDEN = {
  testOnly: (n: number) => `Hidden · test attributes only · ${n}`,
} as const;

/**
 * The merge refuses a branch whose merge-base with main is not
 * the base its review was done on — the agent took main in after the check; the next round is against it.
 */
export const BASE_MOVED =
  "The branch took in main after the check — bring the review to it with “Show latest” and check it";

/**
 * The merge without --force refuses a round that is not checked — the
 * comparison has not computed it, or nobody opened its compare screen. «0 of 0 accepted» of a round nobody compared is
 * no review.
 */
export const NOT_COMPARED = {
  /** The command line's refusal: the next step is where the review opens (`where`: its compare screen's address). */
  refusal: (where: string) => `Not compared yet — open the review: ${where}`,
  /**
   * The refusal on the review's own page, which is the screen to open: the way past it is the dialog's «Merge anyway»
   */
  here: "Not compared yet — this round's page has not been compared on screen. “Merge anyway” merges it unchecked.",
} as const;

const movedAfterCheck = (commit: string, back: boolean) =>
  back
    ? `The branch went back to ${commit} after the check`
    : `New commit ${commit} on the branch after the check`;

/**
 * Every refusal of a merge says its reason and the next
 * step, the same in the CLI and the portal, and says «nothing changed» only where nothing did. Paths come quoted for a
 * shell from the caller. The codes they go with — `MERGE_REFUSALS`, src/review/types.ts.
 * `left` — what the refused merge left behind: nothing (`MERGE_REFUSAL`), or the review's commit (`resultCommitted`).
 */
export const mergeRefusals = (left: string) => ({
  merged: (branch: string, main: string) =>
    `${branch} is already fully in ${main}: nothing to merge`,
  /** The words of the review's end card, and its command (`quoted` — the branch for a shell). */
  reset: (branch: string, quoted: string, sha: string) =>
    `${END.reset.text(branch, sha)} ${END.reset.restore(quoted, sha)}`,
  notReviewed:
    "The branch was not checked yet: the review never came up on its commit — start the review (twinfork review), check it and merge",
  /** A live review: the version on screen stays until the person moves to the new commit; `back` — to the one the branch was reset to. */
  newCommit: (commit: string, back = false) =>
    `${movedAfterCheck(commit, back)} — another round is needed. ${left}: press “Show latest” over the pages, check it and merge`,
  /** A stopped review. */
  stopped: (commit: string, back = false) =>
    `${movedAfterCheck(commit, back)}, and the review is stopped — it does not follow the branch. ${left}: start the review (“Start environments” on its page, or twinfork review), check the new commit and merge`,
  /** The review looked at a snapshot; Twinfork does not merge a snapshot. */
  uncommitted:
    "The review looked at uncommitted changes — commit them, the review comes up on the commit",
  /** Items not accepted: the command line's next step names the review and --force; the page has «Merge anyway». */
  notReady: (why: string, where: string | null) =>
    where === null
      ? `${why}. “Merge anyway” merges it as it is.`
      : `${why} — decide them in the review: ${where}, or merge as it is: twinfork merge --force`,
  /** The branch's checkout is in the middle of git's own operation. */
  agentBusy: (path: string, operation: string, branch: string) =>
    `${path} is in the middle of a ${operation} of ${branch}: nothing was written into the branch. Finish it there (git ${operation} --continue) or abort it (git ${operation} --abort), then try again`,
  noMain: (why: string) => `Main branch not found: ${why}. ${left}`,
  noLocalMain: (remote: string, local: string) =>
    `No local ${local} (only ${remote}): nowhere to merge. ${left}: create it — git branch ${local} ${remote} — and merge again`,
  mainNotOpen: (main: string, root: string) =>
    `${main} is not checked out anywhere: nowhere to merge. ${left}: check it out — git -C ${root} switch ${main} — and merge again`,
  /** An interrupted merge in main (the keeper stopped between the merge and its commit) or the person's own. */
  mainBusy: (dir: string, main: string, operation: string) =>
    `${dir} (branch ${main}) is in the middle of a ${operation}: nothing was merged. Finish it there, or abort it — git -C ${dir} ${operation} --abort — and merge again`,
  mainDirty: (dir: string, main: string, count: number) =>
    `${dir} (branch ${main}) has uncommitted changes: ${count}. ${left}: commit or stash them there and merge again`,
  /**
   * The keeper's own files in the main folder (its drafts, `.twinfork/state/`) at paths the branch commits: the merge would
   * overwrite them. The branch has no business with them.
   */
  keeperInTheWay: (files: string[]) =>
    `The branch commits Twinfork's own ${files.length === 1 ? "file" : "files"} ${files.join(", ")}, kept in the main folder: the merge would overwrite ${files.length === 1 ? "it" : "them"}. ${left}: take ${files.length === 1 ? "it" : "them"} out of the branch (git rm -r --cached) and merge again`,
  /** A file main's folder keeps ignored (a `.env`, say) that the branch commits: git would overwrite it without a word. */
  ignoredInTheWay: (files: string[]) =>
    `${files.join(", ")} in the main folder ${files.length === 1 ? "is" : "are"} ignored by git and the branch commits ${files.length === 1 ? "it" : "them"}: the merge would overwrite ${files.length === 1 ? "it" : "them"}. ${left}: move ${files.length === 1 ? "it" : "them"} aside, or take ${files.length === 1 ? "it" : "them"} out of the branch, and merge again`,
  /** The branch stands on `from`, not in main; `quoted` — the branch for a shell. */
  earlier: (branch: string, quoted: string, from: string, main: string) =>
    STANDS_ON.refused(branch, from, main, left, wholeCommand(quoted)),
  /** The files go in the list under it (`conflicts`), not in the sentence: the CLI prints them once. */
  conflict: (count: number, main: string) =>
    `Merge conflicts with ${main} in ${count} ${count === 1 ? "file" : "files"}. ${left}: send the branch back to the agent (“Send back to agent” in the review) — it merges ${main} and resolves them`,
  failed: (why: string) => `Merge failed: ${why}. ${left}`,
  commitFailed: (why: string) => `Could not commit the merge: ${why}. ${left}`,
});

export type MergeRefusalWords = ReturnType<typeof mergeRefusals>;

/** The refusals known before anything is written. */
export const MERGE_REFUSAL: MergeRefusalWords = mergeRefusals(DECISION.nothingChanged);

/** What a refused merge left once the final review was committed into the branch: main as it was, the branch with the commit. */
export const resultCommitted = (branch: string, commit: string): string =>
  `Main did not change; ${branch} got a commit with the review result (${commit.slice(0, 7)})`;

/**
 * What `twinfork status`, its `--line` and the agents' status line say instead of «ready to merge» when a merge would be
 * refused anyway: the word of the refusal. A refusal not named here only takes «ready» away.
 */
export const MERGE_HOLD: Readonly<Record<string, string>> = {
  merged: "merged",
  uncommitted: "commit first",
  stopped: "stopped",
  earlier: STANDS_ON.hold,
  // A merge that would conflict with main.
  conflict: "merge conflict",
};

/**
 * «Start over…» beside the head's count, and its dialog: every accept and comment of the person is taken back, the
 * changes are counted as new. Nothing of the branch is touched.
 */
export const START_OVER = {
  button: "Start over…",
  hint: "Begin the review again: no accepts, no comments, nothing left of your clicks",
  title: "Start the review over?",
  /** What goes: «Taken back: 3 accepted items and 2 comments.» */
  taken: (accepted: number, comments: number): string => {
    const parts = [
      ...(accepted > 0 ? [count(accepted, "accepted item", "accepted items")] : []),
      ...(comments > 0 ? [count(comments, "comment", "comments")] : []),
    ];
    return `Taken back: ${parts.length ? parts.join(" and ") : "your marks"}.`;
  },
  /** …and what else begins again (`dbs` — the project has databases). */
  rest: (dbs: boolean): string =>
    `Everything your clicks found goes. Both versions open again as on a first visit: what the app saved in the browser (a name, a sign-in)${dbs ? " and in both databases" : ""} is cleared. The branch and its code stay as they are.`,
  now: "Start over",
  busy: "Starting over…",
  failed: (why: string): string => `Could not start over: ${why}`,
} as const;

/** Discard: the dialog and the CLI name one command that brings the branch back. */
export const DISCARD_WORD = {
  restore: (branch: string, sha: string) => `git branch ${branch} ${sha}`,
  /** The dialog before the press: what goes, and the way back. */
  ask: "The branch is deleted; nothing goes into main. To get it back:",
  /** After: the branch's last commit, in the dialog and the CLI. */
  deleted: (branch: string, quoted: string, sha: string) =>
    `Deleted branch ${branch} (was ${sha}) — to get it back: git branch ${quoted} ${sha}`,
  pairBusy: (why: string) =>
    `${why}. Nothing was deleted: the branch and its review are as they were`,
  failed: (why: string) => `Could not delete the branch: ${why}`,
} as const;

/**
 * A branch file opened in the strip over the canvas — the head's words
 * («package.json · Unlinked · +2 −2 · 1 change · lines 12–17 · Esc — close · J/K — next file»), and the lockfile's quiet line.
 */
export const FILE_STRIP = {
  /** The strip's name for a screen reader. */
  name: "File lines",
  close: "Esc — close",
  next: "J/K — next file",
  reading: "Reading the lines…",
  /** The file has no line the comparison keeps (a binary, a mode change, an empty edit). */
  noLines: "No lines to show",
  changes: (n: number): string => `${n} ${n === 1 ? "change" : "changes"}`,
  lines: (from: number, to: number): string =>
    from === to ? `line ${from}` : `lines ${from}–${to}`,
  /** The block's name by where the file sits in «Off the page». */
  group: {
    unlinked: "Unlinked",
    unseen: "Not checked",
    "cannot-see": "Looked, accept",
    "after-action": "After an action",
    "in-part": "Page seen in part",
    other: "Branch file",
  },
  /** Over the lines of a file no item stands for: code with no frame is read as a reason to send merged work back. */
  noItem: "No visible difference from this file — read it for intent, not to judge the screen",
} as const;

/** The «Send back» sheet when words are typed in the comment box and not saved: they would not go to the agent. */
export const UNSAVED_SEND = {
  /** «1 comment is typed but not saved — it will not go to the agent.» */
  plaque: (n: number): string =>
    `${count(n, "comment is", "comments are")} typed but not saved — ${n === 1 ? "it" : "they"} will not go to the agent.`,
  /** The primary button: save what is typed, then send. */
  saveAndSend: "Save and send",
  /** The same when the agent's session ended and Twinfork continues it. */
  saveAndStart: "Save, send and start agent",
  /** The other: send what is saved, leave the typed words in the box. */
  without: "Send without it",
  /** When something typed is an objection (saved only from its own box): what to do. */
  objection: "Close this and press «Save objection» in the box first.",
} as const;

/** The block «To the whole branch» of the panel and the «Send back» sheet's count. */
export const BRANCH_NOTES = {
  title: "To the whole branch",
  /** One folded line for the notes of rounds that already went back. */
  earlier: (n: number): string => `earlier rounds · ${n}`,
  question: "question",
  /**
   * What holds the merge when every item is accepted and this round has comments
   * on the whole branch, or on its changes (`onChanges` of the `n`) — the head's count says it in place of «ready to merge».
   */
  held: (n: number, onChanges = 0): string =>
    [
      n > onChanges &&
        `${n - onChanges} ${n - onChanges === 1 ? "comment" : "comments"} to the branch`,
      onChanges > 0 &&
        `${onChanges} ${onChanges === 1 ? "comment on a change" : "comments on changes"}`,
    ]
      .filter(Boolean)
      .join(" · "),
  /** A note taken back. */
  withdraw: "Withdraw",
  withdrawn: "withdrawn",
  withdrawnCount: "Withdrawn",
  /** The agent has had it: when it hears. */
  willTell: (n: number): string =>
    `${n === 1 ? "A withdrawn comment is" : `${n} withdrawn comments are`} with the agent: the next “Send back to agent” tells it.`,
} as const;
