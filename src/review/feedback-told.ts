// The part of `feedback.md` that says where the person stands on a branch told as changes: the count in the head, the changes
// accepted — with their places, so that the agent knows what to leave —, and those the person has not decided on yet. The
// comments on them are feedback-notes.ts. Pure.
import { EDIT_WORDS } from "../text/edit-words.js";
import type { Told } from "./changes.js";
import { acceptedWords } from "./commit-words.js";
import { code } from "./markdown.js";
import { aboutOf } from "./note-about.js";
import type { Readiness, ToldRow } from "./types.js";

/** At most so many files are named of one change. */
const FILES = 6;

function placesOf({ n }: ToldRow, told: Told, part?: string): string {
  const reason = told.reasons[n - 1];
  if (!reason) return "";
  const of = part === undefined ? undefined : reason.parts?.find((p) => p.name === part);
  const all = aboutOf(n, reason, told, of ? { part: of } : {}).code;
  const more = all.length - FILES;
  return all.length
    ? ` — ${all.slice(0, FILES).map(code).join(", ")}${more > 0 ? ` and ${more} more` : ""}`
    : "";
}

/** «7 of 9 accepted, 1 commented, 1 not decided yet». */
export function toldCount(r: Readiness): string {
  const { commented = [], open = [] } = r.told ?? {};
  return [
    acceptedWords(r.decisions),
    ...(commented.length ? [`${commented.length} commented`] : []),
    ...(open.length ? [`${open.length} not decided yet`] : []),
  ].join(", ");
}

/** A line for each accepted change, then for each part accepted of a change that is not accepted whole. */
export function acceptedLines(r: Readiness, told: Told): string[] {
  if (!r.told) return [];
  const { accepted, commented, open } = r.told;
  return [
    ...accepted.map(
      (row) =>
        `- ${row.n}. ${row.name}${placesOf(row, told)}${row.unseen ? ` — ${EDIT_WORDS.acceptedUnseen}` : ""}`,
    ),
    ...[...commented, ...open]
      .sort((a, b) => a.n - b.n)
      .flatMap((row) =>
        (row.parts ?? []).map(
          (part) => `- ${row.n}. ${row.name} — part «${part}»${placesOf(row, told, part)}`,
        ),
      ),
  ];
}

/** The changes with no word of the person's yet. None — no section. */
export function openSection(r: Readiness): string[] {
  const open = r.told?.open ?? [];
  if (!open.length) return [];
  return [
    `## Not decided yet (${open.length})`,
    "The person has not decided on these changes: do nothing about them, they are looked at in the next round.",
    ...open.map((row) => `- ${row.n}. ${row.name}`),
    "",
  ];
}
