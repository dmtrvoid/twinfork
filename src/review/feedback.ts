// The file for the agent written from a review (`feedback.md`, plan 4.3): what the person sent the
// agent back for, as a file the agent reads in its own checkout. Pure — the same review and context
// give the same text. Remarks the agent has already answered (done / answered) are not repeated: on
// round 2 only what is still open. An objection to an Effect is open until the person
// withdraws it: it goes under its Root cause at every return, with the agent's answer if there is one
// (the agent sees the answer was not taken). How an item reads is `describeSubject` (subject.ts); what is
// particular to this file — its path, its title, the words of its sections — is `WriterSpec`, so
// another file made of the same review (the imported tasks' `tasks.md`, `TASKS`) is another spec, not another writer.
import { type EditIndex, editIndex, linesOf } from "../compare/edit-rows.js";
import type { Entry } from "../compare/list.js";
import { explainDetail } from "../compare/rework-words.js";
import { CANNOT_WHY } from "../reasons/cannot.js";
import { shellQuote } from "../shell.js";
import { EXPLAIN } from "../text/explain-words.js";
import { counted } from "../text/labels.js";
import { REPLY_COMMAND } from "../text/reply-command.js";
import { QUIET, RECHECK, REFACTORING } from "../text/review-words.js";
import { linesWord, UNSHOWN } from "../text/unshown-words.js";
import { FEEDBACK_PATH, TASKS_PATH } from "../twinfork-files.js";
import { CHECKED_NOTE } from "./by-eye.js";
import type { Told } from "./changes.js";
import { acceptedWords } from "./commit-words.js";
import { fileWaitOf, rootsOf } from "./counting.js";
import {
  cannotCommand,
  changeSection,
  noteCommands,
  takenBack,
  toldNow,
  workCommands,
} from "./feedback-notes.js";
import { acceptedLines, openSection, readSection, toldCount } from "./feedback-told.js";
import { historyLine } from "./history.js";
import { code, indent } from "./markdown.js";
import { isQuestion, owedNotes } from "./notes.js";
import { LINE } from "./package.js";
import { placeWords } from "./place-words.js";
import { readiness } from "./readiness.js";
import { partsOf } from "./signature.js";
import { describeSubject, fileWaits, isEntry, isTask } from "./subject.js";
import {
  acceptOf,
  conversationOf,
  effectArg,
  isTaskWords,
  owed,
  partMarks,
  roundOf,
  uncheckedIn,
  verdictOf,
  withdrawalsToSay,
} from "./thread.js";
import type {
  EditSubject,
  FileSubject,
  ObjectionState,
  PersonRemark,
  RemarkGroup,
  ReviewFile,
  ReviewItem,
} from "./types.js";

/** What differs between the files written from a review: where it lives and how it speaks. */
export interface WriterSpec {
  /** Repo-relative path of the file in the branch. */
  path: string;
  /** The first line: «# Feedback on branch `x` — round 2». */
  title: (branch: string, round: number) => string;
  /** The names of the sections; the count of items follows in brackets. */
  headings: { redo: string; questions: string; hidden: string; accepted: string };
  /** «How to work»: the lines of instructions under the title. */
  howTo: string[];
  /** The items the file is about; all — when missing. */
  items?: (item: ReviewItem) => boolean;
  /**
   * The file is written from the person's own words — the comments on the whole branch (`ReviewFile.branchNotes`)
   * and the line that ties the counts of the header to what is below.
   */
  fromPerson?: true;
}

/** `.twinfork/feedback.md`: the remarks of a round, for the agent that works the branch. */
export const FEEDBACK: WriterSpec = {
  path: FEEDBACK_PATH,
  title: (branch, round) => `# Feedback on branch ${code(branch)} — round ${round}`,
  headings: {
    redo: "To fix",
    questions: "Questions",
    hidden: "Changed but not visible on any page",
    accepted: "Accepted — do not touch",
  },
  fromPerson: true,
  howTo: [
    `- Work “To fix” and “Questions” one item at a time. Before: \`${REPLY_COMMAND} <id> taken\`;`,
    `  after: \`${REPLY_COMMAND} <id> done "…"\`. For a question — \`${REPLY_COMMAND} <id> answer "…"\`,`,
    "  do not touch code. Ready commands with shell-quoted ids are in each item's “Commands” line.",
    "- Leave “Accepted” alone.",
    "- At the end commit the code with `.twinfork/state.json` and run `npx --no-install twinfork review`:",
    "  it brings the comparison to your code.",
  ],
};

/**
 * `.twinfork/tasks.md`: the tasks the person set in an external tool and imported into the
 * branch (`twinfork tasks import`), for the agent to do — the same items, answered the same way.
 */
export const TASKS: WriterSpec = {
  path: TASKS_PATH,
  title: (branch) => `# Tasks for branch ${code(branch)}`,
  headings: {
    redo: "To do",
    questions: "Questions",
    hidden: "Changed but not visible on any page",
    accepted: "Accepted — do not touch",
  },
  howTo: [
    `- Do “To do” and “Questions” one task at a time. Before: \`${REPLY_COMMAND} <id> taken\`;`,
    `  after: \`${REPLY_COMMAND} <id> done "…"\`. For a question — \`${REPLY_COMMAND} <id> answer "…"\`,`,
    "  do not touch code. Ready commands with shell-quoted ids are in each task's “Commands” line.",
    "- “Element” is the selector the person's tool saw on the main branch, before your changes.",
    "- At the end commit the code with `.twinfork/state.json`. The person then reviews the branch",
    "  in Twinfork (`npx --no-install twinfork review`).",
  ],
  items: (item) => isTask(item.subject),
};

/** «How to work» for a review with an open objection: what it is and how to answer it. */
const OBJECTIONS_HOW_TO = [
  "- “Objections” under a Root cause: the person thinks this Effect should not have changed following",
  `  the Root cause. Answer each: \`${REPLY_COMMAND} <id> done "…" --effect <Effect>\`; do not touch`,
  "  an accepted Root cause. The person withdraws an objection, not your answer.",
];

/** «How to work» when the person asks to show a change: a scenario, or the agent's word why there can be none. */
const ASK_HOW_TO = [
  "- Asked to show a change: add a scenario that reaches it, then answer `done`. Only when no scenario can show it, say so:",
  `  \`${REPLY_COMMAND} <id> cannot <why> --before "…" --after "…" [--test "file › name"]\` — what the app did, what it does`,
  "  now, the test that tells the versions apart (it fails on base). `<why>` is one of:",
  `  ${CANNOT_WHY.map(code).join(", ")}.`,
];
/** The same of a change the agent told: its word stands where it told the change. */
const ASK_REASON_HOW_TO =
  "  Of a change of yours put `cannot` into this reason in .twinfork/reasons.json instead: `{ why, before, after, test }`.";

export interface FeedbackContext {
  /** `.twinfork/intent.md`; null — there is none. */
  intent: string | null;
  /** The merge-base sha and the branch tip the round compares. */
  base: string;
  /** The branch the base is a commit of, when this one began on it (`Pair.start`); missing — main's. */
  begunOn?: string;
  branch: string;
  /** The scenarios the agent may have written: a page's start tells how to reach it. */
  scenarios: Array<{ name: string; start: string }>;
  /** The scenario that leads to the item, when the caller knows (else one that starts at its page). */
  scenarioOf?: (item: ReviewItem) => string | undefined;
  /**
   * «Ask the agent to update from main»: main (`main`, its tip `sha`) moved on since the
   * review started — `count` commits of code the branch does not have, and the files a merge would
   * conflict in now (`conflicts`; missing — not known).
   */
  update?: { main: string; sha: string; count?: number; conflicts?: string[]; before?: true };
  /** «Ask the agent to commit»: the files of the reviewed work the branch does not have, and nothing else is asked of them. */
  commit?: readonly string[];
  /**
   * The person's saved review could not be read (a broken draft, or one of another branch): the
   * accepts in it are lost and the review started from the branch's file. The agent is told.
   */
  acceptsUnreadable?: boolean;
  /**
   * What main changed, by file, since the review's base — the commits under «Conflict with main»
   * (`mainChangesOf`, main-changes.ts). A file missing from it, or the whole field — not told.
   */
  mainChanges?: Record<string, Array<{ sha: string; subject: string }>>;
  /**
   * What the branch is told as now (reasons/telling.ts): its changes are what the person decides then, and a comment
   * written on an earlier commit names its lines where they are now. Missing or null — not told: such a comment says which
   * commit its lines are of.
   */
  told?: Told | null;
}

/** The header line of `feedback.md` when the person's accepts were not read. */
export const ACCEPTS_UNREADABLE =
  "The person's accepts could not be read — treat everything as not yet reviewed.";

/** The note under a file's heading, and in the hidden list, when the file has left the branch's diff. */
export const FILE_GONE = "file is no longer in the branch";

/** A file that left the diff but keeps the person's conversation (`ReviewItem.gone`). */
const isGoneFile = (item: ReviewItem): boolean =>
  item.subject.kind === "file" && item.gone !== undefined;

const short = (sha: string) => (/^[0-9a-f]{8,40}$/.test(sha) ? sha.slice(0, 7) : sha);

/** «AGENT_DID» of a reply in the agent's words: what it did. */
const DID = { taken: "taken", done: "done", answered: "answer" } as const;

/** One open objection: the Effect, its numbers, what the person wrote, the agent's last word, how to answer. */
function objectionLines(item: ReviewItem, o: ObjectionState, root: string): string[] {
  const { objection: m } = o;
  const e = m.effect;
  const value = e.value ? `: ${e.value.base} → ${e.value.branch}` : "";
  const out = [
    `- “${e.label}” on ${code(e.page)}${value} — the person thinks this element should not have changed following ${root} (round ${m.round})`,
  ];
  if (m.text) out.push(`  - How it should be: ${indent(m.text, "    ")}`);
  const answer = [...item.thread]
    .reverse()
    .find((r) => r.from === "agent" && r.re === m.id && r.type !== "taken");
  if (answer?.from === "agent") {
    const said = answer.text ? `${indent(answer.text, "    ")} — ` : "";
    out.push(
      `  - Your answer (round ${answer.round}, ${DID[answer.type]}): ${said}the person did not withdraw the objection: the answer did not convince them`,
    );
  }
  const effect = ` --effect ${shellQuote(effectArg(item, m))}`;
  out.push(`  - ${workCommands(item.id, "done", effect)}`);
  return out;
}

/** The heading of the section that says a group's rule once. */
export const GROUP_RULES = "Group rules";

/**
 * The rules the person said for whole groups of items (`PersonRemark.group`), once each, with the items that are
 * exceptions to them — the items themselves stay in “To fix” with their own comment and commands. The group is told by
 * its key; the rule is the last one said for it.
 */
function groupRules(items: readonly ReviewItem[]): string[] {
  const by = new Map<string, { group: RemarkGroup; round: number; exceptions: string[] }>();
  for (const item of items) {
    const remark = owed(item).remark;
    if (!remark?.group) continue;
    const title = describeSubject(item.subject, {}).title;
    const line = `- ${code(item.id)} — ${title}: ${indent(remark.text, "  ")}`;
    const had = by.get(remark.group.key);
    const latest = !had || remark.round >= had.round;
    by.set(remark.group.key, {
      group: latest ? remark.group : (had as NonNullable<typeof had>).group,
      round: latest ? remark.round : (had as NonNullable<typeof had>).round,
      exceptions: [...(had?.exceptions ?? []), line],
    });
  }
  if (!by.size) return [];
  return [
    `## ${GROUP_RULES} (${by.size})`,
    ...[...by.values()].flatMap(({ group, round, exceptions }) => [
      `### ${group.label} — ${counted(group.size, "item", "items")}`,
      `- Rule (round ${round}): ${indent(group.rule)}`,
      "- It holds for the whole group: change every item of it by the rule, except the exceptions below, and leave the accepted ones as they are.",
      `- Exceptions (${exceptions.length}) — each has its own item under “To fix”:`,
      ...exceptions.map((l) => `  ${l}`),
      "",
    ]),
  ];
}

/** A difference as the edit is told of it: of an element several edits made, its own lines, then what follows from several. */
function madeBy(e: Entry, edit: EditSubject, index: EditIndex | null): Entry {
  const made = linesOf(e, edit, index);
  if (!made?.own.length) return e;
  const shared = made.shared.length ? ` (${EXPLAIN.alsoShared(explainDetail(made.shared))})` : "";
  const detail = `${explainDetail(made.own)}${shared}`;
  // A page with another result keeps its own words: these lines are of this one's.
  const on =
    "on" in e ? e.on?.map((p) => (p.detail === e.detail ? { ...p, detail } : p)) : undefined;
  return { ...e, detail, ...(on ? { on } : {}) } as Entry;
}

/**
 * An item to work on: header, facts, where to look, the open remark (and what came before), and,
 * under a Root cause, the open objections to its Effects.
 */
function itemBlock(
  item: ReviewItem,
  ctx: FeedbackContext,
  changed: readonly string[],
  evidence: (edit: ReviewItem) => Entry[],
): string[] {
  const scenario = (page: string) =>
    ctx.scenarioOf?.(item) ?? ctx.scenarios.find((sc) => sc.start === page)?.name;
  const subject = describeSubject(item.subject, { scenario, evidence: evidence(item) });
  const { remark, objections: open } = owed(item);
  // The package's «Task» answers a remark; a Root cause sent back for objections only has its own.
  const lines = remark
    ? subject.lines.map((l) => (isDataTask(item, l) ? sayTask(remark, l) : l))
    : subject.lines.filter((l) => !l.startsWith(`- ${LINE.task}:`));
  const out = [`### ${code(item.id)} — ${subject.title}`, ...lines];
  if (isGoneFile(item)) out.push(`- Note: ${FILE_GONE}`);
  const places = whereToLook(item, remark?.text, changed);
  if (places.length) out.push(`- Where to look: ${places.join(", ")}`);
  // A remark the agent still owes: its commands.
  if (remark) {
    // The words of an imported task are its remark of round 0 — said as the task they are.
    const imported = isTaskWords(item, remark);
    const asked = isQuestion(remark);
    const said = asked ? "Question" : imported ? LINE.task : "Comment";
    out.push(
      `- ${workCommands(item.id, asked ? "answer" : "done")}${remark.ask ? cannotCommand(item.id) : ""}`,
      `- ${said}${imported ? "" : ` (round ${remark.round})`}: ${indent(remark.text)}`,
    );
    if (remark.group)
      out.push(`- Group: ${remark.group.label} — an exception to its rule, see “${GROUP_RULES}”`);
  }
  const accept = verdictOf(item) === "accepted";
  if (open.length && accept) {
    out.push(
      `- Accepted (round ${acceptOf(item)?.round ?? 1}): do not touch the Root cause itself — the objections below are only about its Effects`,
    );
  }
  // The changes inside the person accepted one by one — what not to touch while working on the rest.
  const inside = acceptedInside(item);
  if (!accept && inside) out.push(`- ${inside}`);
  // An open objection is told in its section, with its answers: the history keeps the rest — the item's conversation,
  // never a mark on a change inside read as «accepted» (`conversationOf`).
  const told = new Set(open.map((o) => o.objection.id));
  const earlier = conversationOf(item).filter(
    (m) => m.id !== remark?.id && !told.has(m.id) && !(m.from === "agent" && told.has(m.re)),
  );
  if (remark && earlier.length) {
    out.push("- History:", ...earlier.map((m) => `  - ${historyLine(m)}`));
  }
  if (open.length) {
    const keep = accept ? ", without touching the accepted Root cause" : "";
    out.push(
      `#### Objections (${open.length})`,
      `${LINE.task}: make these values not change following ${subject.title}${keep}; if you think this is how it should be, answer in words (${code('answer "…" --effect')}).`,
      ...open.flatMap((o) => objectionLines(item, o, subject.title)),
    );
  }
  out.push("");
  return out;
}

/** A «Task» line of a data item's package (`describeSubject`): «explain why the value changed …». */
const isDataTask = (item: ReviewItem, line: string): boolean =>
  item.subject.kind === "data" && line.startsWith(`- ${LINE.task}:`);

/**
 * The person's own comment is the task — the package's «explain …» does not argue with it. The Root
 * cause stays what it was: where the value changes.
 */
const sayTask = (remark: PersonRemark, line: string): string => {
  const own = isQuestion(remark)
    ? `- ${LINE.task}: answer the question in the comment`
    : `- ${LINE.task}: do what the comment says`;
  // What Twinfork could not see stays the agent's to know: an unknown Root cause still asks to check both sides.
  const blind =
    /Twinfork did not see what the server sent \([^)]*\) — check both frontend and server/.exec(
      line,
    );
  return blind ? `${own}; ${blind[0]}` : `${own}; the Root cause above is where the value changes`;
};

const NAMED_IN_COMMENT = "named in the comment";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The files an item's comment is about. A comment on a file — that file and no other. Else the files
 * its words name (a path, or a file name with its extension that only one changed file has) come first, marked, and then
 * the files the item's page loaded, as before.
 */
function whereToLook(
  item: ReviewItem,
  text: string | undefined,
  changed: readonly string[],
): string[] {
  if (item.subject.kind === "file") return [code(item.subject.path)];
  // An edit's lines are said above; only another file the comment names is news.
  const own = item.subject.kind === "edit" ? item.subject.parts.map((p) => p.file) : [];
  const named = text ? changed.filter((p) => !own.includes(p) && namesFile(text, p, changed)) : [];
  return [
    ...named.map((p) => `${code(p)} (${NAMED_IN_COMMENT})`),
    ...item.files.filter((p) => !named.includes(p)).map(code),
  ];
}

/** Whether `text` says the file `path` — by the whole path, or by its name when no other changed file has it. */
function namesFile(text: string, path: string, changed: readonly string[]): boolean {
  const said = (name: string) => new RegExp(`(?<![\\w.-])${escapeRe(name)}(?![\\w-])`).test(text);
  if (said(path)) return true;
  const name = path.split("/").pop() ?? path;
  if (!name.includes(".")) return false;
  const same = changed.filter((p) => (p.split("/").pop() ?? p) === name);
  return same.length === 1 && said(name);
}

/**
 * «Accepted inside (K of N): Status, avatar “B”» — the changes inside an element the person accepted one by
 * one; null — none (or nothing inside to accept one by one).
 */
function acceptedInside(item: ReviewItem): string | null {
  const parts = partsOf(item.subject);
  const marks = partMarks(item);
  const done = parts.filter((p) => marks.get(p.id) === "accepted");
  return done.length
    ? `Accepted inside (${done.length} of ${parts.length}): ${done.map((p) => p.label).join(", ")}`
    : null;
}

/**
 * How to make a file nobody saw visible: by what kind of file it is (`data-testid` is for pages). An
 * edit the comparison cannot see, or one behind an action, is told in the words of the screen, then what the agent can do.
 */
function makeVisible(s: FileSubject, same = true): string {
  // Refactoring only while nothing on the screen differs (`fileWaitOf`).
  const wait = fileWaitOf(s, s.path, undefined, same);
  if (wait === "in-part") {
    const pages = s.inPart ?? [];
    return `${QUIET.inPart.title(pages.length)} (${pages.join(", ")}). The person looks at it.`;
  }
  if (wait === "cannot-see") {
    const why =
      s.touches && s.touches !== "nothing" && s.touches !== "text"
        ? QUIET.cannotSee.why[s.touches]
        : "";
    return `${QUIET.cannotSee.title}. ${why} The person looks at it.`.replace(/\s+/g, " ");
  }
  if (wait === "after-action")
    return `${QUIET.afterAction.title}: add a scenario that opens that state.`;
  // Where the edit stands, as the screen says it.
  const where = s.place ? placeWords(s.place, null) : null;
  const at = where ? ` Where: ${where}.` : "";
  // The lines of the file no item shows, by number.
  if (wait === "unshown") {
    // Lines that took a field out of an answer the web code still reads — that, with the reader.
    const reads = s.unshown?.find((r) => r.reads)?.reads;
    if (reads) return UNSHOWN.stillRead(reads);
    return UNSHOWN.feedback((s.unshown ?? []).map((r) => linesWord(r.line, r.end)).join(", "));
  }
  if (wait === "refactoring") return `${REFACTORING.feedback}${at}`;
  if (wait === "may-not-run") return `${REFACTORING.mayNotRun}${at}`;
  if (s.layer === "backend" || s.layer === "schema") {
    return "no API request, schema item or value item points to it — add a scenario that calls this code.";
  }
  if (s.layer === "other") {
    return "if it changes behaviour, add a scenario that shows it.";
  }
  return "add a scenario or data-testid so the change becomes visible.";
}

/** A changed file no page shows and the person has not judged through an item (`fileWaits`). */
const isUnseenFile = (item: ReviewItem): item is ReviewItem & { subject: FileSubject } => {
  const s = item.subject;
  return s.kind === "file" && fileWaits(s);
};

/** Under «Questions»: what a question asks of the agent. */
const QUESTIONS_LEAD = "Answer in reply, do not change code.";

export function renderFeedback(
  review: ReviewFile,
  ctx: FeedbackContext,
  spec: WriterSpec = FEEDBACK,
): string {
  const round = review.rounds.at(-1)?.n ?? 1;
  const items = spec.items ? review.items.filter(spec.items) : review.items;
  const objected = (i: ReviewItem) => owed(i).objections.length > 0;
  const h = spec.headings;
  const asked = (i: ReviewItem) => {
    const remark = owed(i).remark;
    return !!remark && isQuestion(remark);
  };
  // A Root cause with an open objection goes back whatever its verdict: the objection is work.
  const redo = items.filter((i) => !asked(i) && (!!owed(i).remark || objected(i)));
  const questions = items.filter(asked);
  // The comments on the whole branch the agent has not answered, those written on an earlier commit and not sent yet too; a question among them is a question.
  const owedOf = spec.fromPerson ? owedNotes(review.branchNotes, review.rounds) : [];
  // One on a change is told under the change; the rest — of the branch as a whole, or said before a comment knew its change.
  const onChanges = owedOf.filter((n) => n.change);
  const notes = owedOf.filter((n) => !n.change);
  // A note the agent has had and the person took back is said withdrawn.
  const withdrawn = spec.fromPerson ? withdrawalsToSay(review) : [];
  const branchQuestions = notes.filter(isQuestion);
  const branchNotes = notes.filter((n) => !isQuestion(n));
  const changed = review.items.flatMap((i) => (i.subject.kind === "file" ? [i.subject.path] : []));

  const out: string[] = [spec.title(review.branch, round), ""];
  if (ctx.intent?.trim()) out.push(`Intent (.twinfork/intent.md): ${indent(ctx.intent)}`, "");
  out.push(
    `Base: ${short(ctx.base)} (${ctx.begunOn ? `where this branch began, on ${ctx.begunOn}` : "merge-base with main"}). Branch: ${short(ctx.branch)}.`,
    "",
  );
  const told = (spec.fromPerson && ctx.told) || null;
  const standing = readiness(review, told);
  if (spec.fromPerson) {
    // The head says how its numbers tie — the decisions are the screen's, the items below are the work.
    const { decisions } = standing;
    const { total } = decisions;
    const work = redo.length + questions.length + onChanges.length;
    if (total || work) {
      out.push(
        `${told ? `Twinfork counts your changes: ${toldCount(standing)}` : `Twinfork counts decisions: ${acceptedWords(decisions)}`}. Below: the ${counted(work, "item", "items")} that need${work === 1 ? "s" : ""} work.`,
        "",
      );
    }
  }
  if (ctx.acceptsUnreadable) out.push(ACCEPTS_UNREADABLE, "");
  if (branchNotes.length) {
    out.push(
      `## To the whole branch (${branchNotes.length})`,
      ...branchNotes.flatMap((n) => [`- ${indent(n.text)}`, `  - ${noteCommands(n)}`]),
      "",
    );
  }

  out.push(
    ...changeSection(
      onChanges.map((n) => toldNow(n, review.rounds, ctx.told ?? null)),
      review.branchNotes ?? [],
    ),
  );

  if (withdrawn.length) {
    out.push(
      `## Withdrawn (${withdrawn.length})`,
      "Comments the person took back: do nothing about them, and undo what was done only for them.",
      ...withdrawn.map(takenBack),
      "",
    );
  }

  const conflict = review.conflict;
  if (conflict) {
    out.push(
      `## Conflict with ${conflict.main} (${conflict.files.length})`,
      `The merge into ${conflict.main} stopped: the branch and ${conflict.main} (then ${code(short(conflict.sha))}) changed the same places —`,
      `${conflict.files.map(code).join(", ")}. Merge fresh ${conflict.main} into the branch (${code(`git merge ${conflict.main}`)}),`,
      "resolve the conflict and commit: Twinfork starts a new round.",
    );
    // What main changed in each file since the review's base — what the agent merges with.
    const changes = ctx.mainChanges;
    for (const f of conflict.files) {
      const commits = changes?.[f];
      if (!commits?.length) continue;
      out.push(
        `- Changed in ${conflict.main} since the branch's base, ${code(f)}:`,
        ...commits.map((c) => `  - ${short(c.sha)} ${c.subject}`),
      );
    }
    out.push("");
  }

  const update = ctx.update;
  if (update) {
    const n = update.count;
    const moved = n
      ? `got ${counted(n, "commit", "commits")} of code since this review started that the branch does not have`
      : update.before
        ? "has code the branch does not have"
        : "moved on since this review started";
    out.push(
      `## Update from ${update.main}`,
      `${code(update.main)} (now ${code(short(update.sha))}) ${moved}. The person asks you to take it in: merge fresh ${update.main}`,
      `into the branch (${code(`git merge ${update.main}`)}), resolve any conflict and commit — Twinfork starts a new round.`,
    );
    const files = update.conflicts;
    if (files?.length) {
      out.push(
        `A merge into ${update.main} now would conflict in ${counted(files.length, "file", "files")}: ${files.map(code).join(", ")}.`,
      );
    }
    out.push("");
  }

  const commit = ctx.commit;
  if (commit?.length) {
    out.push(
      `## Commit the work (${counted(commit.length, "file", "files")})`,
      "The person looked at this work before it was committed and wants to merge it. Commit it now, as it is, with a message",
      "that says what the branch changes for a person:",
      ...commit.map((f) => `- ${code(f)}`),
      `Commit your ${code(".twinfork/")} files (${code("reasons.json")}, ${code("intent.md")}, scenarios) with it. Change no code: any change is a new round to look at.`,
      "A file of the list that is not part of this work — leave it uncommitted and say so in your answer.",
      "",
    );
  }

  const askedChange = onChanges.some((n) => n.ask);
  const asksToShow = askedChange || redo.some((i) => owed(i).remark?.ask);
  out.push(
    "## How to work",
    ...spec.howTo,
    ...(asksToShow ? ASK_HOW_TO : []),
    ...(askedChange ? [ASK_REASON_HOW_TO] : []),
    ...(items.some(objected) ? OBJECTIONS_HOW_TO : []),
    "",
  );

  const roots = rootsOf(review.items, roundOf(review));
  const { same } = roots;
  const byId = new Map(review.items.map((i) => [i.id, i.subject]));
  const index = editIndex(review.items, roundOf(review));
  const evidence = ({ subject: edit }: ReviewItem): Entry[] =>
    edit.kind !== "edit"
      ? []
      : [...edit.shown, ...(edit.answered ?? []).filter((a) => !a.unsure)].flatMap(({ uid }) => {
          const s = byId.get(uid);
          return s && isEntry(s) ? [madeBy(s, edit, index)] : [];
        });
  // In a review made of edits a change nobody saw is an item like any other: the person decides on it.
  const hidden = items
    .filter((i) => !roots.byEdit && i.subject.kind === "file")
    .filter(isUnseenFile)
    .filter((i) => verdictOf(i) !== "accepted" && !owed(i).remark);
  const accepted = items.filter((i) => verdictOf(i) === "accepted" && !objected(i));

  out.push(...groupRules([...redo, ...questions]));
  if (redo.length) {
    out.push(
      `## ${h.redo} (${redo.length})`,
      ...redo.flatMap((i) => itemBlock(i, ctx, changed, evidence)),
    );
  }
  if (questions.length || branchQuestions.length) {
    out.push(
      `## ${h.questions} (${questions.length + branchQuestions.length})`,
      QUESTIONS_LEAD,
      "",
      ...questions.flatMap((i) => itemBlock(i, ctx, changed, evidence)),
      ...branchQuestions.flatMap((n) => [
        `- (the whole branch) Question (round ${n.round}): ${indent(n.text)}`,
        `- ${noteCommands(n)}`,
        "",
      ]),
    );
  }
  if (hidden.length) {
    out.push(
      `## ${h.hidden} (${hidden.length})`,
      ...hidden.map(
        (i) =>
          `- ${code(i.subject.path)} (+${i.subject.added} −${i.subject.removed}) — ${isGoneFile(i) ? FILE_GONE : makeVisible(i.subject, same)}`,
      ),
      "",
    );
  }
  const changes = told ? acceptedLines(standing, told) : [];
  if (accepted.length || changes.length) {
    // One the person has not looked at in this round is said so.
    const unchecked = (i: ReviewItem) =>
      uncheckedIn(i, round) ? ` — ${RECHECK.agent(round)}` : "";
    // Places the screen could not prove, which the person tried on their own («I checked these N myself»).
    const byPerson = (i: ReviewItem) =>
      acceptOf(i)?.note === CHECKED_NOTE ? ` — ${CHECKED_NOTE}` : "";
    out.push(
      `## ${h.accepted} (${changes.length + accepted.length})`,
      ...changes,
      ...accepted.map((i) => `${describeSubject(i.subject).accepted}${byPerson(i)}${unchecked(i)}`),
      "",
    );
  }
  if (spec.fromPerson) {
    // What the person spoke on, or asks to show, is work above.
    const work = new Set([...redo, ...questions, ...accepted].map((i) => i.id));
    const spoken = new Set(standing.told?.commented.map((c) => c.n));
    const quiet = standing.reads.filter(
      (r) => !r.asked && !work.has(r.id) && !(r.n !== undefined && spoken.has(r.n)),
    );
    out.push(...openSection(standing), ...readSection(quiet));
  }

  return `${out.join("\n").trimEnd()}\n`;
}
