// The person's word is taken only from the portal. A copy of the review that comes from the branch (`.twinfork/state.json`)
// is written by the agent whose work is reviewed: once the keeper has the review itself, such a copy brings the agent's
// answers and nothing said for the person — nothing accepted or read, nothing taken back. A keeper with no review of its own
// (another machine, a draft that was lost) reads the copy whole: the decisions travel with the branch. Pure.
import { isLive } from "./notes.js";
import { isTaskText } from "./start-over.js";
import type { AgentReply, BranchNote, Message, ReviewFile, ReviewItem } from "./types.js";

const isPersons = (m: Message): boolean => m.from === "person";

/** The person has said something in this review, or cleared what they said. A task's own words are not a word on the branch. */
const spoke = (r: ReviewFile): boolean =>
  r.startedOverAt !== undefined ||
  !!r.branchNotes?.length ||
  !!r.changes?.length ||
  !!r.reads?.length ||
  r.items.some((i) => i.thread.some((m) => isPersons(m) && !isTaskText(i, m)));

/** All the person said on the item is comments: they ask for work, none of them decides or takes anything back. */
const onlyAsks = (i: ReviewItem): boolean =>
  i.thread.every((m) => !isPersons(m) || m.type === "remark" || m.type === "objection");

/** A comment as the copy may bring it: settled or taken back it is by the person alone. */
function answersOnly({ accepted: _a, withdrawn: _w, ...note }: BranchNote): BranchNote {
  return note;
}

/**
 * `theirs`, the branch's copy, without what it says for the person: what they did say is in `mine`. Two words of theirs come
 * in all the same: a task's own, which the import writes into the branch (src/tasks/import.ts); and, while the person has said
 * nothing here, a comment left in another keeper — it can hold the branch, never free it.
 *
 * An answer of the agent's goes to the item where the word it answers stands in `mine`, whichever item the copy has it on;
 * an answer to a word nobody keeps goes with that word. So `joined` of the copy is not needed, and is not taken: it would make
 * an item nobody decided a part of an accepted one.
 */
export function agentsPart(mine: ReviewFile, theirs: ReviewFile): ReviewFile {
  const silent = !spoke(mine);
  const { branchNotes, changes: _c, reads: _r, startedOverAt: _s, joined: _j, ...rest } = theirs;

  const own = new Set(mine.branchNotes?.map((n) => n.id));
  const notes = (branchNotes ?? [])
    .filter((n) => own.has(n.id) || (silent && isLive(n)))
    .map(answersOnly);

  const brought = theirs.items.map((i) => {
    const asks = silent && onlyAsks(i);
    return { ...i, thread: i.thread.filter((m) => isPersons(m) && (asks || isTaskText(i, m))) };
  });
  // Where each of the person's words stands; `mine` last, its place is the one.
  const home = new Map<string, string>();
  for (const i of [...brought, ...mine.items])
    for (const m of i.thread) if (isPersons(m)) home.set(m.id, i.id);
  const answers = new Map<string, AgentReply[]>();
  for (const m of theirs.items.flatMap((i) => i.thread)) {
    const at = m.from === "agent" ? home.get(m.re) : undefined;
    if (m.from === "agent" && at !== undefined) answers.set(at, [...(answers.get(at) ?? []), m]);
  }
  const answered = (i: ReviewItem): ReviewItem => ({
    ...i,
    thread: [...i.thread, ...(answers.get(i.id) ?? [])],
  });
  const has = new Set(brought.map((i) => i.id));
  const elsewhere = mine.items
    .filter((i) => answers.has(i.id) && !has.has(i.id))
    .map((i) => ({ ...i, thread: [] }));

  return {
    ...rest,
    items: [...brought, ...elsewhere].map(answered),
    ...(notes.length ? { branchNotes: notes } : {}),
  };
}
