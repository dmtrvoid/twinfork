// `twinfork reply <id> taken|done|answer|cannot [text] [--effect <effect>]`: the agent's side of the
// conversation. Appends one message to `.twinfork/state.json` of the checkout it runs in, and
// touches nothing else — the agent commits the file together with its work. `--effect` answers an
// objection to an Effect of a Root cause instead of the item's remark. `<id>` is an item's, or that of a comment on a change of
// the branch or on the branch as a whole (`ReviewFile.branchNotes`). `cannot <why> --before … --after … [--test …]` answers the ask
// to show an edit: no scenario can (reasons/cannot.ts). Of a change told in reasons.json that is said there, not here.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "../fs-atomic.js";
import { git } from "../git/index.js";
import { CANNOT_WHY, type Cannot, readCannot } from "../reasons/cannot.js";
import { shellQuote, takeFlag } from "../shell.js";
import { READ } from "../text/pile-words.js";
import { REPLY_COMMAND } from "../text/reply-command.js";
import { STATE_PATH } from "../twinfork-files.js";
import { readBranchReview } from "./branch-review.js";
import { lastRemark, liveId, objectionsOf, openObjectionStates } from "./thread.js";
import type { AgentReply, BranchNote, ObjectionState, ReviewItem } from "./types.js";

const USAGE = [
  "Usage:",
  `  ${REPLY_COMMAND} '<id>' taken`,
  `  ${REPLY_COMMAND} '<id>' done "what changed"`,
  `  ${REPLY_COMMAND} '<id>' answer "the answer to the question, or a disagreement"`,
  `  ${REPLY_COMMAND} '<id>' cannot <why> --before "what the app did" --after "what it does now" [--test "file › case"]`,
  `    <why>: ${CANNOT_WHY.join(", ")}`,
  `  ${REPLY_COMMAND} '<Root cause id>' done "what changed" --effect '<Effect or objection id>'`,
].join("\n");

const TYPES: Record<string, AgentReply["type"]> = {
  taken: "taken",
  done: "done",
  answer: "answered",
  cannot: "answered",
};

/** The words after `cannot`: one of the list, the rest by flags; `text` — the same in words, for whoever reads only those. */
function cannotFrom(args: string[]): { cannot: Cannot; text: string } | { error: string } {
  const before = takeFlag(args, "--before");
  const after = takeFlag(before.rest, "--after");
  const test = takeFlag(after.rest, "--test");
  const [why, ...more] = test.rest;
  if (more.length)
    return { error: `“${more.join(" ")}” after “cannot ${why}”: say it in --before and --after` };
  const read = readCannot({
    why,
    before: before.value,
    after: after.value,
    ...(test.value === undefined ? {} : { test: test.value }),
  });
  if (!read.ok) return { error: read.error };
  const { cannot } = read;
  return {
    cannot,
    text: `${READ.cannot(cannot.why)} ${READ.beforeAfter(cannot.before, cannot.after)}`,
  };
}

export async function replyCommand(
  cwd: string,
  args: string[],
  out: (line: string) => void,
): Promise<number> {
  const { rest: positional, value: effect } = takeFlag(args, "--effect");
  const [id, kind, ...rest] = positional;
  const type = kind ? TYPES[kind] : undefined;
  if (!id || !type || effect === "") {
    out(USAGE);
    return 1;
  }
  const said = kind === "cannot" ? cannotFrom(rest) : { text: rest.join(" ").trim() };
  if ("error" in said) {
    out(`${said.error}\n${USAGE}`);
    return 1;
  }
  const { text } = said;
  const cannot = "cannot" in said ? said.cannot : undefined;
  if (type !== "taken" && !text) {
    out(`“${kind}” needs text.\n${USAGE}`);
    return 1;
  }

  let top: string;
  try {
    top = await git(cwd, ["rev-parse", "--show-toplevel"]);
  } catch {
    out(`${cwd} is not a git repository`);
    return 1;
  }
  const file = join(top, STATE_PATH);
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    out("no .twinfork/state.json — the branch has no comments");
    return 1;
  }
  // The branch of this checkout; detached (a rebase, say) — none, and nothing to check the file by.
  const branch = await git(top, ["branch", "--show-current"]).catch(() => "");
  const read = readBranchReview(raw, branch || undefined);
  if (read.kind === "broken") {
    out(read.error);
    return 1;
  }
  if (read.kind === "foreign") {
    out(
      `.twinfork/state.json is the review of branch “${read.branch}”, not of “${branch}” (it came from where this branch was cut). Nothing was written`,
    );
    return 1;
  }
  const review = read.review;
  // An id of an item joined into another (one change in the code; feedback.md of an earlier round) is that one.
  const live = liveId(review, id);
  const item = review.items.find((i) => i.id === live);
  // A comment on a change of the branch, or on the branch as a whole, is of no item: it is answered by its own id.
  const note = item ? undefined : review.branchNotes?.find((n) => n.id === id);
  if (!item && !note) {
    out(
      `No item and no comment “${id}” in .twinfork/state.json: take the id from the “Commands” line in feedback.md`,
    );
    return 1;
  }
  const target =
    (cannot && noCannot(item, note, effect)) ??
    (note
      ? toNote(note, effect)
      : effect === undefined
        ? toRemark(item as ReviewItem)
        : toObjection(item as ReviewItem, effect));
  if ("error" in target) {
    out(target.error);
    return 1;
  }

  const round = review.rounds.at(-1)?.n ?? 0;
  const message: AgentReply = {
    id: `a-${round}-${randomBytes(4).toString("hex")}`,
    at: new Date().toISOString(),
    round,
    from: "agent",
    type,
    re: target.re,
    ...(text ? { text } : {}),
    ...(cannot ? { cannot } : {}),
  };
  if (note) note.answers = [...(note.answers ?? []), message];
  else item?.thread.push(message);

  writeAtomic(file, `${JSON.stringify(review, null, 2)}\n`);
  out(
    `Recorded: ${kind} for ${target.what}${item ? ` of item “${item.subject.label}”` : ""} (${message.id}). Commit .twinfork/state.json with your changes.`,
  );
  return 0;
}

type Target = { re: string; what: string } | { error: string };

/** Why «cannot be shown» is no answer here; undefined — it is one: the item is an edit of the branch. */
function noCannot(
  item: ReviewItem | undefined,
  note: BranchNote | undefined,
  effect: string | undefined,
): { error: string } | undefined {
  if (effect !== undefined)
    return {
      error: "`cannot` answers the ask to show a change, not an objection: leave out --effect",
    };
  if (note?.change)
    return {
      error: `“${note.change.name}” is a change you told: put \`cannot\` into this reason in .twinfork/reasons.json, then answer: ${REPLY_COMMAND} ${shellQuote(note.id)} done "…"`,
    };
  if (note)
    return {
      error: `“${note.id}” is a comment on the whole branch, and \`cannot\` is said of one change: use “answer”`,
    };
  if (item && item.subject.kind !== "edit")
    return {
      error: `“${item.subject.label}” is not a change of the code but what Twinfork found by it: use “done” or “answer”`,
    };
  return undefined;
}

const effectLine = (o: ObjectionState) =>
  `  --effect '${o.objection.id}'  “${o.objection.effect.label}” on ${o.objection.effect.page}`;

/** The comment itself; one the person took back waits for nothing. */
function toNote(note: BranchNote, effect: string | undefined): Target {
  if (effect !== undefined)
    return { error: `“${note.id}” is a comment, not a Root cause: it has no Effect to answer` };
  if (note.withdrawn)
    return { error: `The comment “${note.id}” was withdrawn by the person: nothing to answer` };
  if (note.accepted)
    return {
      error: `The change of the comment “${note.id}” was accepted as it is: nothing to answer`,
    };
  const { change } = note;
  const on = change
    ? `the change “${change.name}”${change.part ? `, part “${change.part}”` : ""}`
    : "the whole branch";
  return { re: note.id, what: `the comment on ${on}` };
}

/** The item's last remark; a root with only objections asks for `--effect`. */
function toRemark(item: ReviewItem): Target {
  const remark = lastRemark(item);
  if (remark) return { re: remark.id, what: "the comment" };
  const open = openObjectionStates(item);
  if (!open.length) return { error: `Item “${item.id}” has no comment: nothing to answer` };
  return {
    error: [
      `Item “${item.id}” has no comment, but there are objections on Effects — pass --effect:`,
      ...open.map(effectLine),
    ].join("\n"),
  };
}

/** The open objection named by its id, its effect's label or its folded item's id. */
function toObjection(item: ReviewItem, name: string): Target {
  const all = objectionsOf(item);
  const named = all.filter(
    (o) =>
      o.objection.id === name ||
      o.objection.effect.label === name ||
      o.objection.effect.item === name,
  );
  const open = named.filter((o) => o.open);
  const [one, ...more] = open;
  if (one && !more.length) {
    return { re: one.objection.id, what: `the objection on “${one.objection.effect.label}”` };
  }
  if (one) {
    return {
      error: [`“${name}” — several objections, pass the id:`, ...open.map(effectLine)].join("\n"),
    };
  }
  if (named.length)
    return { error: `The objection on “${name}” was already withdrawn: nothing to answer` };
  const left = all.filter((o) => o.open);
  return {
    error: [
      `Item “${item.id}” has no objection on “${name}”${left.length ? ". There are:" : ""}`,
      ...left.map(effectLine),
    ].join("\n"),
  };
}
