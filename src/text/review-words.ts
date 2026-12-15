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
} as const;

/** The glyph in front of a verdict in the callout. */
const GLYPH = { accepted: "✓", remark: "✎", question: "?" } as const;

/** Where the item panel is, seen from the site: beside it, under it, or — folded, on a narrow window — one bar under it. */
export type PanelPlace = "right" | "below" | "bar";

/**
 * The callout's last line for an item one decides: the decision is in the panel, the page has no buttons for it. The arrow
 * points where the panel is; the bar is right under the site with the item's buttons in it.
 */
export const DECIDE_IN_PANEL: Record<PanelPlace, string> = {
  right: "Decide in the panel →",
  below: "Decide in the panel ↓",
  bar: "Decide below ↓",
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
 * The merge dialog when the
 * merge cannot pass and the review already knows it — a conflict with main, or a review of uncommitted changes. No merge
 * button in it; «Send back to agent» is the main one. The head says «conflict with main» in place of «ready to merge».
 */
export const MERGE_BLOCK = {
  conflictTitle: (main: string) => `This merge would conflict with ${main}`,
  conflictBox: (n: number) => `Conflict in ${count(n, "file", "files")} — nothing would change:`,
  /** The dialog of a review of uncommitted changes — their own reason. */
  uncommittedTitle: "This merge would not go through",
  uncommittedBox: "The review looked at uncommitted changes — nothing would be merged.",
  uncommittedWay: "Commit them in the branch: the review comes up on the commit.",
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
    text: "Send them back: the agent picks them up and commits to this branch. When it does, a new round opens here by itself — only what it changed is looked at again.",
  },
  sent: {
    title: (k: number) => `Sent to agent · ${count(k, "comment", "comments")}`,
    text: (branch: string) =>
      `Waiting for a new commit on ${branch}. A new round opens here by itself — accepted items that did not change stay accepted.`,
  },
  merged: {
    title: DECISION.merged,
    text: (branch: string) =>
      `${branch} is in main and this review is closed — the list is its record. If the agent keeps working on this branch, its next commit opens a new round from the merge point; “Follow the branch” on the review's status page rebuilds it without a click.`,
    stopped: "Environments are stopped.",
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
    `Nobody has taken it yet — the head says how to bring the agent back. Waiting for a new commit on ${branch}; a new round opens here by itself.`,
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
  /**
   * The file by its name and what to do, not a number. `open` — the page that
   * would show it; null — a state of a page opened already.
   */
  filesUnseen: (name: string, open: string | null, more: number) =>
    `${name}${more ? ` +${more}` : ""} not seen — ${open ? `open ${open}` : "open the state that shows it"} to compare it`,
  /**
   * A file the map ties to no page has no state to open — its lines are what there is to read. Twinfork says what it
   * does not know, not that no page shows the file: a page that is open may draw it through a package it could not follow.
   */
  filesUnlinked: (name: string, more: number) =>
    `${name}${more ? ` +${more}` : ""} — page unknown: open it to read its lines`,
  /**
   * The files of a server's page
   * seen by its route — a view the handler renders, the route's own file, a module every route of which was open.
   */
  seenTitle: "Seen — its page is open",
  /**
   * «seen» stays «its page is open in both», the words say that is all — a changed condition a choice on the page runs
   * (a filter, a box, a form) may not have run at all.
   */
  seenHint:
    "Compared as the page opened — a filter, a box or a form on it may run the changed lines: try it.",
  /** The truth check of the recheck: what was compared, not more — the pages as they opened, not every state of them. */
  allOnPages:
    "Every file of the branch that a page can show was on a page open in both — compared as those pages opened: a filter or a form on them may run lines this did not.",
  /**
   * The branch changed no file a page could show — only tests, lockfiles or Twinfork's own: «Every branch file was on a
   * page» would be true of none.
   */
  noFiles:
    "The branch changed no file a page shows — only tests, lockfiles or the review's own files.",
  drawnBy: (route: string, call: string, name: string) =>
    `drawn by ${route} (${call} “${name}”) · open in both · no difference in what it showed`,
  routeOpen: (routes: readonly string[]) =>
    `${routes.length > 1 ? "routes" : "route"} ${routes.join(", ")} · open in both`,
  /** A module the handlers use: «used by every page» or «used by 3 pages». */
  usedBy: (every: boolean, pages: number) =>
    every ? "used by every page" : `used by ${count(pages, "page", "pages")}`,
  sharedSeen: (every: boolean, pages: number): string =>
    `${OFF_PAGE_NOTE.usedBy(every, pages)}: ${pages} of ${pages} pages open · no difference in what they showed`,
  /** «Not checked — used by every page: 4 of 9 pages open, no difference on them», then the way to the rest. */
  sharedOpen: (every: boolean, open: number, pages: number, found = false): string =>
    `Not checked — ${OFF_PAGE_NOTE.usedBy(every, pages)}: ${open} of ${pages} pages open${open && !found ? ", no difference on them" : ""}`,
  openRest: (open: number) => (open ? "open the rest" : "open them"),
  /** The next route of it has a param no page gave yet: the route to open, by hand. */
  nextRoute: (template: string) => `next: ${template}`,
  lookedAccept: "✓ Looked, accept",
  lookedNote: (open: number, pages: number) => `looked: ${open} of ${pages} pages open`,
  /**
   * Variant 3: an API file of a backend service — the endpoints its change is in that no page open in both versions
   * requested in both yet; `known` — a page did request one (then «open <page>» follows).
   */
  endpoints: (list: readonly string[], known: boolean) =>
    known
      ? `Answers ${list.join(", ")} — requested on a page, not yet in both versions:`
      : `Answers ${list.join(", ")} — no page opened in both versions requested it yet`,
  /** Requested in both, its answer not read in full: the rest of it was not compared. */
  endpointInPart: (endpoint: string, page: string, read: string) =>
    `Answers ${endpoint} — requested on ${page} in both versions · ${read}`,
  openPage: (page: string) => `open ${page}`,
  /** After the recheck: what to open for an API file no page is known to call — the page that would. */
  pageRequesting: (endpoint: string) => `a page that requests ${endpoint}`,
  /**
   * A server file changed in handlers of routes no page opens by address — the routes left,
   * and how many of them were heard in both versions.
   */
  requestsLeft: (left: readonly string[], done: number, all: number) =>
    `Not checked — the edit is in ${left.join(", ")}: send ${left.length > 1 ? "them" : "it"} from the pages · ${done} of ${all} done`,
  /**
   * …and when code outside the handlers changed too (code every route may use): the routes whose handlers changed, and
   * how many of all the routes of the file were exercised in both versions.
   */
  outsideHandlers: (changed: readonly string[], done: number, all: number) =>
    `Not checked — the edit is ${changed.length ? `in ${changed.join(", ")} and ` : ""}outside the handlers (code every route may use): open / send each route of this file · ${done} of ${all} done`,
  allRoutes: (n: number) => `every route of this file exercised in both versions (${n})`,
  pageSending: (endpoint: string) => `a page that sends ${endpoint}`,
  sentInBoth: (requests: readonly string[]) => `${requests.join(", ")} sent in both`,
  /** …and seen: each of its endpoints requested in both versions on these pages. */
  endpointSeen: (endpoints: readonly string[], pages: readonly string[]) =>
    `${endpoints.join(", ")} requested on ${pages.join(", ")} · open in both · no difference in those answers`,
} as const;

/**
 * The section of the edits that did not change the screen, and its panel of code. Not «Refactoring» — the edit
 * may run on input the pages did not get: «Code changed», «No difference as the pages opened · other input was not tried»,
 * one «✓ Looked, accept»; no setting accepts it by itself.
 */
export const REFACTORING = {
  section: "Code changed",
  title: "No difference as the pages opened",
  sub: (files: number, pages: number) =>
    `${count(files, "file", "files")}${pages ? ` · ${count(pages, "page", "pages")}` : ""} · other input was not tried`,
  /** Files whose lines touch comments, whitespace, the order of imports or types: in the section, they hold nothing. */
  quiet: "comments and types only",
  api: "API format",
  apiWarn:
    "The response changed: another client of this endpoint (an app, a script) would break. Twinfork sees only this site.",
  review: "Review code",
  accept: "✓ Looked, accept",
  accepted: "Accepted",
  /**
   * The head: the section's files and answers, and the files seen by their route whose edit
   * may not have run — «1 code change to look at».
   */
  head: (n: number) => `${count(n, "code change", "code changes")} to look at`,
  /** The panel of code. */
  sideBySide: "Side by side",
  unified: "Unified",
  nextChange: "J / K — next change",
  close: "esc",
  sendBack: "Send back to agent",
  /** `feedback.md`: a file of the section the person has not accepted yet. */
  feedback:
    "Code changed — no difference as the pages opened; other input was not tried. The person reads the code and accepts.",
  /**
   * `feedback.md`: a file seen by its route whose edit may not have run as the page opened — said honestly, and
   * what makes it shown.
   */
  mayNotRun:
    "Its page was open in both, but the edit stands where opening it may not have run it. The person looks at it; a scenario that runs it would show it.",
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
  /** One edit made in many files (a moved import path): one line, `editShape` of src/branchmap/edit-shape.ts. */
  sameEdit: (n: number) => `Same edit in ${n} files`,
  otherEdits: (n: number) => `Other edits · ${count(n, "file", "files")}`,
  /** A file's edit the comparison does not read holds the merge until a person looks. */
  cannotSee: {
    title: "Comparison cannot see this edit",
    /** By what its lines touch, each once (`cannotSeeWhy`). */
    why: {
      masked: "Moments a few seconds apart are taken as one.",
      style: "Styles and pictures are not compared.",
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
  looked: "✓ Looked, accept",
  /** Where the edit is: «line 7: 12:30 → 12:31», «line 18: “Pay within”», «lines 1–38». */
  where: (
    lines: string | null,
    change: { from: string; to: string } | null | undefined,
    words: string | null | undefined,
  ) => {
    const what = words ? `“${words}”` : change ? `${change.from} → ${change.to}` : null;
    return lines && what ? `${lines}: ${what}` : (lines ?? what);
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
  notCheckedTitle: (n: number) => `${count(n, "file", "files")} not checked yet`,
  notCheckedWhy: "No compared page loaded them.",
  /**
   * Files drawn only in passing
   * states (a hover). `page` — «this page» when it is the page in front.
   */
  notCheckedPassing: (page: string) => `Loaded on ${page}; what it draws is not on the screen.`,
  /** `blind` — some of them without viewing; else all by a look. */
  allAccepted: (blind: boolean) => `Not checked · accepted ${blind ? "without viewing" : "by eye"}`,
  showFiles: (n: number) => `Show the ${count(n, "file", "files")}`,
  hideFiles: "Hide the files",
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
   * The branch's files an item
   * already covers — one grey line under «Off the page», folded.
   */
  covered: (n: number) => `${n} ${n === 1 ? "file" : "files"} covered by items`,
  /**
   * A migration that changes existing rows
   * — «changes existing rows (2 UPDATE, 1 DELETE), no item shows how», and the way to its lines.
   */
  changesRows: (counts: ReadonlyArray<{ word: string; n: number; more?: true }>) =>
    `changes existing rows (${counts.map((c) => `${c.n} ${c.word}`).join(", ")}${counts.some((c) => c.more) ? " or more" : ""}), no item shows how`,
  readIt: "read it",
  /** Under the addresses taken from the links on the page in front. */
  fromLinks: "Addresses taken from links on this page",
  unknown: "Address unknown: open the page yourself, filling values into the URL pattern.",
  /**
   * A file with the Root cause of a value item: «Root cause of item 1». The word is
   * `ROLE_WORD.root` of src/text/data-words.ts, written out: this file imports nothing.
   */
  rootOf: (n: number | null) => (n ? `Root cause of item ${n}` : "Root cause of a value item"),
  /**
   * A component loaded on the page in
   * front, not drawn there, and the page's link to the state where it may be (a tab).
   */
  notOnScreen: "Not on screen yet",
  /** «The component is on project pages, on the **Summary** tab — not opened yet.»: the words around the tab. */
  onTab: (pages: string) => [`The component is on ${pages}, on the `, " tab — not opened yet."],
  /**
   * Several tabs not opened — a button each, the person picks;
   * Twinfork does not name the one.
   */
  onTabs: (pages: string) => `The component is on ${pages}, on one of these tabs — not opened yet:`,
  openState: (page: string, state: string) => `Open ${page} → ${state}`,
  alsoOn: "Also on:",
  /** A quiet link under the main button, not a button of its own. */
  acceptBlind: "Accept without viewing",
  /** The same, as a button of the card of a file nobody has seen. */
  acceptBlindButton: "✓ Accept without viewing",
  /**
   * A component drawn only in passing states — the bold
   * words, then what to do; its accept and the note the review keeps of it.
   */
  onHover: ["Shows on hover", " — hover it in the branch frame, then accept the file"],
  acceptFile: "✓ Accept file",
  hoverNote: "shows on hover",
  undoAccept: "Undo accept",
} as const;

/**
 * The pages of a route template in words: «/projects/:id» — «project pages», by the segment
 * before its first param; a template without a param is one page — «this page».
 */
export function pagesWord(template: string): string {
  const segs = template.split("/").filter(Boolean);
  const at = segs.findIndex((s) => s.startsWith(":") || s.includes("*"));
  const word = at > 0 ? segs[at - 1] : undefined;
  if (!word || word.startsWith(":")) return "this page";
  const one = /ies$/.test(word)
    ? word.replace(/ies$/, "y")
    : /[^s]s$/.test(word)
      ? word.slice(0, -1)
      : word;
  return `${one.replace(/[-_]+/g, " ")} pages`;
}

/** The external tool a task was set in, by its name (the keys are `TaskSource`). */
export const TASK_TOOL = { drawbridge: "Drawbridge", agentation: "Agentation" } as const;

/**
 * What the comparison found at a task's element, for the agent (`feedback.md`, `tasks.md`). The markup is compared, styles are not; a rewritten page is not
 * compared element by element at all.
 */
export const TASK_CHECK = {
  notFound: "the element was not found on base",
  rewritten: "the page is rewritten, not compared element by element",
  nothing: "no change in the markup at the element; styles are not compared",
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
  nothing: "No change in markup · styles not compared",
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
 * the base its review was done on — the agent took main in after the check; the keeper's next round is against it.
 */
export const BASE_MOVED = "The branch took in main after the check — wait for the new round";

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

/**
 * Every refusal of a merge says its reason and the next
 * step, the same in the CLI and the portal, and says «nothing changed» only where nothing did. Paths come quoted for a
 * shell from the caller. The codes they go with — `MERGE_REFUSALS`, src/review/types.ts.
 */
export const MERGE_REFUSAL = {
  merged: (branch: string, main: string) =>
    `${branch} is already fully in ${main}: nothing to merge`,
  /** The words of the review's end card, and its command (`quoted` — the branch for a shell). */
  reset: (branch: string, quoted: string, sha: string) =>
    `${END.reset.text(branch, sha)} ${END.reset.restore(quoted, sha)}`,
  notReviewed:
    "The branch was not checked yet: the review never came up on its commit — start the review (twinfork review), check it and merge",
  /** A live review: the keeper takes the new commit up by itself. */
  newCommit: (commit: string) =>
    `New commit ${commit} on the branch after the check — another round is needed. Nothing changed: the review comes up on the new commit by itself; check it and merge`,
  /** A stopped review: no round comes by itself. */
  stopped: (commit: string) =>
    `New commit ${commit} on the branch after the check, and the review is stopped — it does not follow the branch. Nothing changed: start the review (“Start environments” on its page, or twinfork review), check the new commit and merge`,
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
  noMain: (why: string) => `Main branch not found: ${why}. Nothing changed`,
  noLocalMain: (remote: string, local: string) =>
    `No local ${local} (only ${remote}): nowhere to merge. Nothing changed: create it — git branch ${local} ${remote} — and merge again`,
  mainNotOpen: (main: string, root: string) =>
    `${main} is not checked out anywhere: nowhere to merge. Nothing changed: check it out — git -C ${root} switch ${main} — and merge again`,
  /** An interrupted merge in main (the keeper stopped between the merge and its commit) or the person's own. */
  mainBusy: (dir: string, main: string, operation: string) =>
    `${dir} (branch ${main}) is in the middle of a ${operation}: nothing was merged. Finish it there, or abort it — git -C ${dir} ${operation} --abort — and merge again`,
  mainDirty: (dir: string, main: string, count: number) =>
    `${dir} (branch ${main}) has uncommitted changes: ${count}. Nothing changed: commit or stash them there and merge again`,
  /**
   * The keeper's own files in the main folder (its drafts, `.twinfork/state/`) at paths the branch commits: the merge would
   * overwrite them. The branch has no business with them.
   */
  keeperInTheWay: (files: string[]) =>
    `The branch commits Twinfork's own ${files.length === 1 ? "file" : "files"} ${files.join(", ")}, kept in the main folder: the merge would overwrite ${files.length === 1 ? "it" : "them"}. Nothing changed: take ${files.length === 1 ? "it" : "them"} out of the branch (git rm -r --cached) and merge again`,
  /** A file main's folder keeps ignored (a `.env`, say) that the branch commits: git would overwrite it without a word. */
  ignoredInTheWay: (files: string[]) =>
    `${files.join(", ")} in the main folder ${files.length === 1 ? "is" : "are"} ignored by git and the branch commits ${files.length === 1 ? "it" : "them"}: the merge would overwrite ${files.length === 1 ? "it" : "them"}. Nothing changed: move ${files.length === 1 ? "it" : "them"} aside, or take ${files.length === 1 ? "it" : "them"} out of the branch, and merge again`,
  /** The files go in the list under it (`conflicts`), not in the sentence: the CLI prints them once. */
  conflict: (count: number, main: string) =>
    `Merge conflicts with ${main} in ${count} ${count === 1 ? "file" : "files"}. Nothing changed: send the branch back to the agent (“Send back to agent” in the review) — it merges ${main} and resolves them`,
  failed: (why: string) => `Merge failed: ${why}. Nothing changed`,
  commitFailed: (why: string) => `Could not commit the merge: ${why}. Nothing changed`,
} as const;

/**
 * What `twinfork status`, its `--line` and the agents' status line say instead of «ready to merge» when a merge would be
 * refused anyway: the word of the refusal. A refusal not named here only takes «ready» away.
 */
export const MERGE_HOLD: Readonly<Record<string, string>> = {
  merged: "merged",
  uncommitted: "commit first",
  stopped: "stopped",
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
    quiet: "Only code changed",
    other: "Branch file",
  },
  /** «+ package-lock.json — 391 lines, not shown · open»: a lockfile is not reviewed, its size is said. */
  lockfile: (name: string, lines: number): string =>
    `+ ${name} — ${lines} ${lines === 1 ? "line" : "lines"}, not shown`,
  openLockfile: "open",
  /** Over the lines of a file no item stands for: code with no frame is read as a reason to send merged work back. */
  noItem: "No visible difference from this file — read it for intent, not to judge the screen",
} as const;

/**
 * The tests and docs the branch changed (`BranchMap.unshown`): not reviewed on a page, but said — «+ 4 more files not shown:
 * 3 tests, 1 doc · list», so a task that asks for a test or a doc is not read as «none in this PR».
 */
export const UNSHOWN_FILES = {
  /** «+ 4 more files not shown: 3 tests, 1 doc». */
  line: (tests: number, docs: number): string => {
    const parts = [
      ...(tests ? [`${tests} ${tests === 1 ? "test" : "tests"}`] : []),
      ...(docs ? [`${docs} ${docs === 1 ? "doc" : "docs"}`] : []),
    ];
    const n = tests + docs;
    return `+ ${n} more ${n === 1 ? "file" : "files"} not shown: ${parts.join(", ")}`;
  },
  list: "list",
  hide: "hide",
  size: (added: number, removed: number): string => `+${added} −${removed}`,
  open: "open",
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
   * on the whole branch — the head's count says it in place of «ready to merge».
   */
  held: (n: number): string => `${n} ${n === 1 ? "comment" : "comments"} to the branch`,
  /** A note taken back. */
  withdraw: "Withdraw",
  withdrawn: "withdrawn",
  withdrawnCount: "Withdrawn",
  /** The agent has had it: when it hears. */
  willTell: (n: number): string =>
    `${n === 1 ? "A withdrawn comment is" : `${n} withdrawn comments are`} with the agent: the next “Send back to agent” tells it.`,
} as const;
