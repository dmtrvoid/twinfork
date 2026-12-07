// `twinfork reply <id> taken|done|answer [text] [--effect <effect>]`: the agent's side of the
// conversation. Appends one message to `.twinfork/state.json` of the checkout it runs in, and
// touches nothing else — the agent commits the file together with its work. `--effect` answers an
// objection to an Effect of a Root cause instead of the item's remark.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "../fs-atomic.js";
import { git } from "../git/index.js";
import { takeFlag } from "../shell.js";
import { REPLY_COMMAND } from "../text/reply-command.js";
import { STATE_PATH } from "../twinfork-files.js";
import { readBranchReview } from "./branch-review.js";
import { lastRemark, liveId, objectionsOf, openObjectionStates } from "./thread.js";
import type { AgentReply, ObjectionState, ReviewItem } from "./types.js";

const USAGE = [
  "Usage:",
  `  ${REPLY_COMMAND} '<id>' taken`,
  `  ${REPLY_COMMAND} '<id>' done "what changed"`,
  `  ${REPLY_COMMAND} '<id>' answer "the answer to the question, or a disagreement"`,
  `  ${REPLY_COMMAND} '<Root cause id>' done "what changed" --effect '<Effect or objection id>'`,
].join("\n");

const TYPES: Record<string, AgentReply["type"]> = {
  taken: "taken",
  done: "done",
  answer: "answered",
};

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
  const text = rest.join(" ").trim();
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
  if (!item) {
    out(
      `No item “${id}” in .twinfork/state.json: take the id from the item heading in feedback.md`,
    );
    return 1;
  }
  const target = effect === undefined ? toRemark(item) : toObjection(item, effect);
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
  };
  item.thread.push(message);

  writeAtomic(file, `${JSON.stringify(review, null, 2)}\n`);
  out(
    `Recorded: ${kind} for ${target.what} of item “${item.subject.label}” (${message.id}). Commit .twinfork/state.json with your changes.`,
  );
  return 0;
}

type Target = { re: string; what: string } | { error: string };

const effectLine = (o: ObjectionState) =>
  `  --effect '${o.objection.id}'  “${o.objection.effect.label}” on ${o.objection.effect.page}`;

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
