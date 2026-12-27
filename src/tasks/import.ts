// `twinfork tasks import [--branch <b>] [<file>|-]` (the bridge): the tasks the person set
// in an external tool on their own dev server — Drawbridge's `.moat/moat-tasks-detail.json`,
// Agentation's copied markdown — become items of the branch's review. Each is a `task` item whose
// person's remark (round 0) is the task's words, so `twinfork reply`, the keeper's absorb, the next
// return and `feedback.md` take it like any item. The review goes into the branch with
// `.twinfork/tasks.md` for the agent, as one commit (`commitToBranch`). Reads `.moat/`, writes only
// `.twinfork/` (rule 1).
// Two steps: reading a text into tasks (the parsers of parse.ts), and applying tasks to a review —
// pure, never dropping an item; the tests of the loop feed it tasks directly.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { baseOf } from "../branch-start.js";
import { loadConfig } from "../config/load.js";
import { serviceOfUserUrl, userPortMap } from "../env.js";
import { branchExists, localName, mainRef, repoInfo, resolveSha, worktrees } from "../git/index.js";
import { readStdin } from "../proc.js";
import { branchReviewNow } from "../review/branch-review.js";
import { type Committed, commitToBranch } from "../review/commit.js";
import { renderFeedback, TASKS } from "../review/feedback.js";
import { isTask } from "../review/subject.js";
import { importedWords } from "../review/thread.js";
import {
  type PersonRemark,
  REVIEW_VERSION,
  type ReviewFile,
  type TaskSubject,
} from "../review/types.js";
import { takeFlag } from "../shell.js";
import { clip, counted } from "../text/labels.js";
import { TASK_TOOL } from "../text/review-words.js";
import { STATE_PATH } from "../twinfork-files.js";
import { fromAgentation, fromDrawbridge, sniff } from "./parse.js";
import type { ImportedTask, TaskSource } from "./types.js";
import { taskUid } from "./uid.js";

/** Where Drawbridge keeps its tasks, in the main checkout: the source when none is given. */
export const MOAT_TASKS = ".moat/moat-tasks-detail.json";

/** The task's words on the list row and in `tasks.md`'s accepted line: one line, cut. */
const DETAIL_MAX = 80;

/** The tasks of a text in one of the formats; null — it is in none of them. */
export function readTasks(
  text: string,
  ctx: { serviceOf: (url: string) => string | null; apps: string[] },
): { source: TaskSource; tasks: ImportedTask[] } | null {
  const source = sniff(text);
  if (!source) return null;
  const tasks =
    source === "drawbridge" ? fromDrawbridge(text, ctx.serviceOf) : fromAgentation(text, ctx.apps);
  return { source, tasks };
}

/** A task as the review keeps it. */
export function subjectOf(t: ImportedTask): TaskSubject {
  return {
    kind: "task",
    uid: taskUid(t),
    label: t.target.label || t.target.css || "Area",
    detail: clip(t.text.replace(/\s+/g, " ").trim(), DETAIL_MAX),
    source: t.source,
    sourceId: t.sourceId,
    page: t.page,
    target: t.target,
    ...(t.screenshot ? { screenshot: t.screenshot } : {}),
  };
}

export interface Applied {
  review: ReviewFile;
  /** Item ids, in the order of the source. */
  added: string[];
  updated: string[];
  unchanged: string[];
}

/**
 * The tasks joined into a review. A new task is a new item with the task's words as its remark; the
 * same task again (same uid) with the same words and subject is left as it is; with a new subject only, the
 * subject is updated and no remark added; with other words the new words are one more remark too. The link the
 * comparison screen made (phase 2) stays; no item is ever dropped. The review written here is the branch's: the
 * keeper takes a task's subject from it always, keeping its own link (`mergeReviews`).
 */
export function applyTasks(review: ReviewFile, tasks: ImportedTask[], now = new Date()): Applied {
  const items = new Map(review.items.map((i) => [i.id, i]));
  const added: string[] = [];
  const updated: string[] = [];
  const unchanged: string[] = [];
  const seen = new Set<string>();
  const remark = (text: string): PersonRemark => ({
    id: `p-0-${randomBytes(4).toString("hex")}`,
    at: now.toISOString(),
    round: 0,
    from: "person",
    type: "remark",
    text,
  });
  for (const t of tasks) {
    const fresh = subjectOf(t);
    const id = fresh.uid;
    if (seen.has(id)) continue;
    seen.add(id);
    const have = items.get(id);
    if (!have) {
      items.set(id, { id, subject: fresh, files: [], seenIn: 0, thread: [remark(t.text)] });
      added.push(id);
      continue;
    }
    const link = isTask(have.subject) ? have.subject.link : undefined;
    const subject = link ? { ...fresh, link } : fresh;
    const sameText = importedWords(have) === t.text;
    if (sameText && JSON.stringify(have.subject) === JSON.stringify(subject)) {
      unchanged.push(id);
      continue;
    }
    const thread = sameText ? have.thread : [...have.thread, remark(t.text)];
    items.set(id, { ...have, subject, thread });
    updated.push(id);
  }
  return { review: { ...review, items: [...items.values()] }, added, updated, unchanged };
}

/**
 * The review of a branch as the agent has it: the copy in the worktree that has the branch checked
 * out (it may hold replies not committed yet), else the one at the branch tip, else a new one. A
 * review of another branch (inherited from where the branch was cut) is not this branch's.
 */
async function branchReview(
  root: string,
  branch: string,
  checkout: Checkout | undefined,
): Promise<ReviewFile> {
  const { tip, copy, errors } = await branchReviewNow(root, branch, checkout);
  if (errors[0]) throw new Error(`${errors[0]}. Nothing was imported`);
  return copy ?? tip ?? { version: REVIEW_VERSION, branch, rounds: [], items: [] };
}

/** A worktree of the repository, as `worktrees` lists it. */
type Checkout = Awaited<ReturnType<typeof worktrees>>[number];

export interface Imported extends Applied {
  /** The commit into the branch; null — nothing new, nothing committed. */
  committed: Committed | null;
  /** The worktree that has the branch checked out, if any. */
  checkout: Checkout | undefined;
}

/** The tasks into the branch's review, committed with `tasks.md`; nothing new — no commit. */
export async function importIntoBranch(
  root: string,
  branch: string,
  tasks: ImportedTask[],
  source: TaskSource,
  now = new Date(),
): Promise<Imported> {
  const checkout = (await worktrees(root)).find((w) => w.branch === branch);
  const applied = applyTasks(await branchReview(root, branch, checkout), tasks, now);
  if (!applied.added.length && !applied.updated.length) {
    return { ...applied, committed: null, checkout };
  }
  const tip = await resolveSha(root, `refs/heads/${branch}`);
  const base = await baseOf(root, branch, tip);
  const review = applied.review;
  const files = {
    [STATE_PATH]: `${JSON.stringify(review, null, 2)}\n`,
    [TASKS.path]: renderFeedback(review, { intent: null, base, branch: tip, scenarios: [] }, TASKS),
  };
  const what = [
    applied.added.length ? `${applied.added.length} new` : "",
    applied.updated.length ? `${applied.updated.length} updated` : "",
  ].filter(Boolean);
  const message = `twinfork: tasks from ${TASK_TOOL[source]} (${what.join(", ")})`;
  return { ...applied, committed: await commitToBranch(root, branch, files, message), checkout };
}

const USAGE = [
  "Usage:",
  "  npx twinfork tasks import [--branch <branch>] [<file>]",
  "  pbpaste | npx twinfork tasks import [--branch <branch>] -",
  "",
  `Without a file: ${MOAT_TASKS} of the main checkout (Drawbridge). “-” reads stdin`,
  "(Agentation's copied markdown, or Drawbridge's JSON). Without --branch: the branch of the",
  "current checkout — the agent's worktree.",
].join("\n");

/** The tasks' text: the file, stdin (`-`), or Drawbridge's file of the main checkout. */
async function readSource(
  cwd: string,
  root: string,
  file: string | undefined,
  stdin: () => Promise<string | null>,
): Promise<{ where: string; text: string } | { error: string }> {
  if (file === "-") {
    const text = await stdin();
    return text === null
      ? { error: `“-” reads the tasks from stdin, and nothing is piped in.\n${USAGE}` }
      : { where: "stdin", text };
  }
  const where = file ? resolve(cwd, file) : join(root, MOAT_TASKS);
  if (existsSync(where)) return { where, text: readFileSync(where, "utf8") };
  return {
    error: file
      ? `No file ${where}`
      : `No ${MOAT_TASKS} in ${root}: Drawbridge has not written tasks here. Pass a file, or “-” for stdin.\n${USAGE}`,
  };
}

export async function tasksCommand(
  cwd: string,
  args: string[],
  out: (line: string) => void,
  stdin: () => Promise<string | null> = readStdin,
): Promise<number> {
  const [sub, ...more] = args;
  const { rest, value: asked } = takeFlag(more, "--branch");
  if (sub !== "import" || rest.length > 1 || asked === "" || rest[0]?.startsWith("--")) {
    out(USAGE);
    return 1;
  }
  const info = await repoInfo(cwd);
  const root = info.mainRoot;
  const branch = asked ?? info.currentBranch;
  if (!branch) {
    out("Detached HEAD: pass --branch <branch> — the branch of the agent that is to do the tasks");
    return 1;
  }
  const main = localName(await mainRef(root));
  if (branch === main) {
    out(
      `${branch} is the main branch: tasks go into the branch of the agent that does them — run this in its worktree or pass --branch <branch>`,
    );
    return 1;
  }
  if (!(await branchExists(root, branch))) {
    out(`No branch ${branch} in ${root}`);
    return 1;
  }
  const config = loadConfig(root);

  const source = await readSource(cwd, root, rest[0], stdin);
  if ("error" in source) {
    out(source.error);
    return 1;
  }
  const { where, text } = source;

  // The config cannot tell which services serve pages (only a running pair can): Agentation's path
  // stands for any of them unless there is one.
  const ports = userPortMap(root, config);
  const read = readTasks(text, {
    serviceOf: (url) => serviceOfUserUrl(root, config, url, ports),
    apps: Object.keys(config.services),
  });
  if (!read) {
    out(
      `${where}: neither Drawbridge's tasks (JSON) nor Agentation's markdown (“## Page Feedback: …”)`,
    );
    return 1;
  }
  if (!read.tasks.length) {
    out(`${where}: no tasks in it`);
    return 1;
  }

  const r = await importIntoBranch(root, branch, read.tasks, read.source);
  const tool = TASK_TOOL[read.source];
  const tasks = counted(read.tasks.length, "task", "tasks");
  if (!r.committed) {
    out(`${tasks} from ${tool} for ${branch}: nothing new, nothing committed.`);
    return 0;
  }
  const head = `${counted(r.added.length, "new task", "new tasks")}, ${r.updated.length} updated, ${r.unchanged.length} unchanged`;
  const into =
    r.committed.via === "worktree" && r.checkout
      ? `committed in ${r.checkout.path}`
      : "committed on the branch (it is checked out nowhere: no folder was touched)";
  out(
    [
      `${tool} → ${branch}: ${head}.`,
      `${STATE_PATH} and ${TASKS.path} ${into} (${r.committed.sha.slice(0, 7)}).`,
      `Next: the agent on ${branch} works ${TASKS.path}.`,
    ].join("\n"),
  );
  return 0;
}
