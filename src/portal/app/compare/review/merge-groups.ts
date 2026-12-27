// What the merge dialog of a branch's changes names, by what the person can do about it: nobody saw it, it was seen and not decided,
// it does not differ and waits for the one accept, it cannot be shown and is not read. Its numbers are the head's
// (`Readiness.decisions`): the block «Nothing differs» is one decision, whatever rows it has. Pure.
import { pileOf } from "../../../../review/piles.js";
import { verdictOf } from "../../../../review/thread.js";
import type { Readiness, ReviewItem, ToldRow, ToldStanding } from "../../../../review/types.js";
import type { NotDone } from "../../../../text/pile-words.js";
import { TOLD_COUNT } from "../../../../text/review-words.js";
import { readLines, sameLines } from "../panel/pile-lines";
import type { MergeLine } from "./merge-lines";
import { waitsForAgent } from "./state";

export interface GroupRow {
  id: string;
  /** Its number among the changes of the telling. */
  n?: number;
  name: string;
  why?: string;
}

export interface MergeGroups {
  notShown: GroupRow[];
  /** Seen, and not decided. */
  shown: GroupRow[];
  same: GroupRow[];
  notRead: GroupRow[];
}

/** The dialog names, the panel says the whole: of the reasons of a row the first. */
const rowOf = (
  { id, n, name }: { id: string; n?: number; name: string },
  why: string | undefined,
): GroupRow => ({ id, ...(n === undefined ? {} : { n }), name, ...(why ? { why } : {}) });

const sameOf = ({ same }: Pick<Readiness, "same">): GroupRow[] =>
  same.filter((r) => !r.accepted).map((r) => rowOf(r, sameLines(r)[0]?.text));

const notReadOf = ({ reads }: Pick<Readiness, "reads">, now: number): GroupRow[] =>
  reads.filter((r) => !r.read).map((r) => rowOf(r, readLines(r, now)[0]?.text));

/**
 * Of a review of the branch's edits. `lines` — what is open, a decision each; `held` — the items the count holds; `said` — what was
 * said on an item, where something was. `rest` — the lines no accept is missing of: a comment that waits for the agent, an objection
 * to what is accepted or only read.
 */
export function groupsOfEdits(
  readiness: Pick<Readiness, "same" | "reads">,
  lines: readonly MergeLine[],
  byId: ReadonlyMap<string, ReviewItem>,
  held: { has(id: string): boolean },
  said: (item: ReviewItem) => string | undefined,
  now: number,
): MergeGroups & { rest: MergeLine[] } {
  const block = new Map(sameOf(readiness).map((r) => [r.id, r]));
  const reads = new Set(readiness.reads.map((r) => r.id));
  const out: MergeGroups & { rest: MergeLine[] } = {
    notShown: [],
    shown: [],
    same: [],
    notRead: notReadOf(readiness, now),
    rest: [],
  };
  /** Its accept is missing. */
  const toAccept = (id: string, item: ReviewItem | undefined): item is ReviewItem =>
    !!item &&
    held.has(id) &&
    !reads.has(id) &&
    !waitsForAgent(item) &&
    verdictOf(item) !== "accepted";
  for (const line of lines) {
    const [id] = line.ids;
    const item = byId.get(id);
    if (line.ids.some((x) => block.has(x)))
      for (const x of line.ids) {
        const row = block.get(x);
        if (row && toAccept(x, byId.get(x))) out.same.push(row);
        else out.rest.push({ ids: [x] });
      }
    else if (!toAccept(id, item)) out.rest.push(line);
    else {
      const at = "detail" in item.subject ? item.subject.detail : undefined;
      const pile = pileOf(item)?.pile === "to-show" ? out.notShown : out.shown;
      pile.push(rowOf({ id, name: item.subject.label }, said(item) ?? at));
    }
  }
  return out;
}

/** Of a branch told as reasons; `shown` — a change was shown whole: the keeper does not know it. */
export function groupsOfTold(
  readiness: Pick<Readiness, "same" | "reads">,
  told: Pick<ToldStanding, "open">,
  shown: (r: ToldRow) => boolean,
  now: number,
): MergeGroups {
  const open = new Set(told.open.map((r) => r.n));
  const cards = told.open.filter((r) => r.pile !== "same");
  const row = (r: ToldRow) =>
    rowOf({ id: `${r.n}`, ...r }, r.parts?.length ? TOLD_COUNT.partsTaken(r.parts) : undefined);
  return {
    notShown: cards.filter((r) => !shown(r)).map(row),
    shown: cards.filter(shown).map(row),
    same: sameOf(readiness).filter((r) => r.n !== undefined && open.has(r.n)),
    notRead: notReadOf(readiness, now),
  };
}

/** What the title counts: decisions, as the head does. */
export const notDoneOf = (g: MergeGroups): Required<NotDone> => ({
  notShown: g.notShown.length,
  notAccepted: g.shown.length + (g.same.length ? 1 : 0),
  notRead: g.notRead.length,
});
