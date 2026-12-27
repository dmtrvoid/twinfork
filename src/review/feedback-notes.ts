// The part of `feedback.md` that is no item's: the person's comments on the changes the agent told (`BranchNote.change`) and on
// the branch as a whole, each with the command that answers it by its own id. «Take it out» is a precise order: which lines go
// back as in base, and what stays. Pure.
import { shellQuote } from "../shell.js";
import { addedTo, noteAbout } from "../text/comment-words.js";
import { counted } from "../text/labels.js";
import { REPLY_COMMAND } from "../text/reply-command.js";
import { changeOf, changesOf, type Told } from "./changes.js";
import { historyLine } from "./history.js";
import { code, indent } from "./markdown.js";
import { aboutOf, decisionOf, ownLines, piecesOf, range } from "./note-about.js";
import { linesNow } from "./note-lines.js";
import { isQuestion, onSameChange } from "./notes.js";
import type { AgentReply, BranchNote, NoteChange, Round } from "./types.js";

/** The section of the comments on the changes the agent told (`.twinfork/reasons.json`). */
const ON_CHANGES = "Comments on your changes";

/** At most so many files are named for a comment on a whole change; «Take it out» names them all. */
const FILES = 6;

/** One command that answers by an id, quoted for the shell: an apostrophe in an id would break a hand-made '<id>'. */
const command = (id: string, says: string): string =>
  code(`${REPLY_COMMAND} ${shellQuote(id)} ${says}`);

/** The two of a piece of work: taken before it, `end` after; `more` — what both carry. */
export const workCommands = (id: string, end: "done" | "answer" = "done", more = ""): string =>
  `Commands: ${command(id, `taken${more}`)}, then ${command(id, `${end} "…"${more}`)}`;

/** After the commands of an ask to show an edit: the other answer to it. */
export const cannotCommand = (id: string): string =>
  `; if no scenario can show it — ${command(id, 'cannot <why> --before "…" --after "…"')}`;

/** The commands that answer a comment by its own id. */
export function noteCommands(n: BranchNote): string {
  if (isQuestion(n)) return `Commands: ${command(n.id, 'answer "…"')}`;
  const work = workCommands(n.id);
  // Of a change the agent told: its word stands where it told the change.
  if (n.ask && n.change)
    return `${work}; if no scenario can show it — put ${code("cannot")} into this reason in .twinfork/reasons.json, then ${code("done")}`;
  const left = n.change?.decision ? "it" : "the lines";
  return n.take ? `${work}; if you leave ${left} — ${command(n.id, 'answer "…"')}` : work;
}

/** The places a comment on no lines is about: of the decision it is on, when the agent named any; else of the whole change. */
const placesOf = (c: NoteChange): string[] => (c.decision?.code.length ? c.decision.code : c.code);

/** Where the comment points: its own lines, the places of the decision it is on, else every place of the change. */
function placed(n: BranchNote, c: NoteChange): string {
  const at = c.lines;
  if (at) {
    const gone = at.side === "base" ? " in base, removed by the branch" : "";
    return `- Lines: ${code(`${at.file}:${range(at.from, at.to)}`)}${gone}`;
  }
  const places = placesOf(c);
  const named = n.take ? places : places.slice(0, FILES);
  const more = places.length - named.length;
  const head =
    c.decision?.code.length === 0 ? "No lines were named for it; those of the change" : "Lines";
  return `- ${head}: ${named.map(code).join(", ")}${more ? ` and ${counted(more, "more file", "more files")}` : ""}`;
}

/** What stays, so that only what was asked goes back. */
function stays(c: NoteChange): string[] {
  const files = c.lines || placesOf(c).length === 1 ? "this file" : "these files";
  const one = c.others === 1;
  const places = counted(c.others, "other place", "other places");
  return [
    ...(c.lines ? ["- Only these lines: the rest of this change stays."] : []),
    ...(c.decision ? ["- Only this decision: the rest of this change stays."] : []),
    ...(c.others
      ? [
          `- ${places} in ${files} ${one ? "belongs" : "belong"} to other changes: leave ${one ? "it" : "them"}.`,
        ]
      : []),
    ...(c.also?.length
      ? [`- Some of these lines are also in ${c.also.map((x) => `«${x}»`).join(", ")}.`]
      : []),
    "- If another change needs these lines, do not touch them: say which.",
  ];
}

/** A comment as the file says it; `of` — its lines are of this commit, and where they are now is not known. */
export type Owed = BranchNote & { of?: string };

/**
 * The comment with its change as the branch tells it now, when it was written on an earlier commit and waited to be sent: its
 * places and its lines where the new code has them. What it was on is told no more, or its lines are changed — as it was, `of`
 * that commit: another place is never named for it. The key of the change stays: its history is found by it.
 */
export function toldNow(
  n: BranchNote,
  rounds: readonly Pick<Round, "n" | "branch">[],
  told: Told | null,
): Owed {
  const going = rounds.at(-1);
  if (!n.change || !going || n.round === going.n) return n;
  const change = told && changeNow(n, n.change, told);
  if (change) return { ...n, change };
  const at = rounds.find((r) => r.n === n.round)?.branch ?? "";
  return { ...n, of: at.slice(0, 7) };
}

function changeNow(n: BranchNote, was: NoteChange, told: Told): NoteChange | null {
  const on = changeOf(n, changesOf(told));
  if (!on || on.part?.name !== was.part) return null;
  const of = on.part ?? on.reason;
  const at = was.lines && linesNow(was.lines, piecesOf(of, told));
  const lines = at && was.lines && ownLines({ ...was.lines, ...at }, of, told);
  const decision = decisionOf(of, was.decision?.what);
  if ((was.lines && !lines) || (was.decision && !decision)) return null;
  return aboutOf(on.n, on.reason, told, { part: on.part, lines, decision });
}

/** One comment on a change: what is asked, where, what stays, how to answer. */
function said(n: Owed, c: NoteChange): string[] {
  const round = `(round ${n.round})`;
  const answer = `- ${noteCommands(n)}`;
  const decision = c.decision ? [`- Your decision: «${indent(c.decision.what)}»`] : [];
  const place = [
    placed(n, c),
    ...(n.of === undefined
      ? []
      : [`- Said of commit ${n.of}, the code is another since: find the place by the words.`]),
  ];
  if (n.take) {
    const own = addedTo("take", n.text);
    const order = c.decision
      ? "make this one thing as it is in base"
      : "put these lines back as in base";
    return [
      `- Take it out ${round}: ${order}.`,
      ...decision,
      ...place,
      ...stays(c),
      ...(own ? [`- Person: ${indent(own)}`] : []),
      answer,
    ];
  }
  return isQuestion(n)
    ? [
        `- Question ${round}: ${indent(n.text)}`,
        "- Do not change code.",
        ...decision,
        ...place,
        answer,
      ]
    : [`- Comment ${round}: ${indent(n.text)}`, ...decision, ...place, answer];
}

/** A comment said before was on a decision of the change: which. */
const onDecision = (m: BranchNote | AgentReply): string =>
  m.from === "person" && m.change?.decision ? ` (on «${m.change.decision.what}»)` : "";

/** What was said on the same change before, and answered: the new comment is read after it. */
function history(
  of: BranchNote,
  all: readonly BranchNote[],
  owed: readonly BranchNote[],
): string[] {
  const before = all.filter(
    (n) =>
      !owed.some((o) => o.id === n.id) && !n.withdrawn && n.answers?.length && onSameChange(n, of),
  );
  return before.length
    ? [
        "- History:",
        ...before
          .flatMap((n) => [n, ...(n.answers ?? [])])
          .map((m) => `  - ${historyLine(m)}${onDecision(m)}`),
        "",
      ]
    : [];
}

/**
 * The comments on the changes the agent owes (`owed`, each with its `change`), change by change in the order of the list; a
 * part of a change apart. `all` — every comment of the review, for what was said before. None — no section.
 */
export function changeSection(owed: readonly Owed[], all: readonly BranchNote[]): string[] {
  const by = new Map<string, { change: NoteChange; notes: Array<[Owed, NoteChange]> }>();
  for (const n of owed) {
    const { change, reason = "" } = n;
    if (!change) continue;
    // A comment on a part that is no more is the whole change's now: it still says what it was on, under a head of its own.
    const key = `${reason}\n${change.part ?? ""}`;
    const at = by.get(key) ?? { change, notes: [] };
    at.notes.push([n, change]);
    by.set(key, at);
  }
  if (!by.size) return [];
  const blocks = [...by.values()].sort((a, b) => a.change.n - b.change.n);
  return [
    `## ${ON_CHANGES} (${owed.length})`,
    "The changes as the review lists them; work the comments one at a time, as the items below. When you change the code, bring `.twinfork/reasons.json` to it: a change taken out leaves the file, a decision taken out leaves its `decisions`, the lines of the others move.",
    "",
    ...blocks.flatMap(({ change, notes }) => [
      `### ${change.n}. ${change.name}${change.part ? ` — part «${change.part}»` : ""}`,
      ...notes.flatMap(([n, c]) => [...said(n, c), ""]),
      ...(notes[0] ? history(notes[0][0], all, owed) : []),
    ]),
  ];
}

/** A comment taken back, by what it was on; one whose change was accepted since says so. */
export const takenBack = (n: BranchNote): string =>
  `- ${n.change ? `${noteAbout(n.change)}: ` : ""}${indent(n.text)}${n.accepted ? " — the person accepted the change as it is" : ""}`;
