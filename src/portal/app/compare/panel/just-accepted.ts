// «Just accepted» over «Decide»: an accept takes an item out of «Decide» at once, and the three newest accepts stay on top of the list, the
// newest first, each with «↶ Undo»; U takes back the top one. Read from the review itself — each accept is the person's
// word in the thread, with its time — so a reload keeps them, and the rows are the accepts still standing.

import type { EditIndex } from "../../../../compare/edit-rows.js";
import { type Group, unacceptCalls } from "../../../../compare/groups.js";
import type { Entry } from "../../../../compare/list.js";
import { isEdit } from "../../../../review/subject.js";
import { acceptOf, verdictOf } from "../../../../review/thread.js";
import type { EditSubject } from "../../../../review/types.js";
import type { CompareActions } from "../model";
import type { ReviewView } from "../review/state";

/** Rows the block shows. */
export const TAKEN_SHOWN = 3;

/**
 * An accept on offer: one item, or a group its members' accepts took out of «Decide» (one row, one undo for all) — as «Nothing
 * differs» is accepted, and taken back, whole.
 */
export type Taken = { key: string; ids: string[]; at: string } & (
  | { kind: "item"; entry: Entry }
  | { kind: "edit"; edit: EditSubject }
  | { kind: "same" }
  | { kind: "group"; group: Group }
);

/**
 * The newest accepts standing, newest first, at most `n`; `ids` — what «↶ Undo» takes back. `byUid` — the items the list
 * has (an accept of something the screen cannot name is no row); `groupOf` — a member's accept is its group's row, as
 * «Decide» shows a group as one card.
 */
export function lastTaken(
  view: ReviewView | null,
  byUid: ReadonlyMap<string, Entry>,
  groupOf: ReadonlyMap<string, Group>,
  n = TAKEN_SHOWN,
  /** The review is made of edits: its rows are the edits, and no difference inside one has an accept of its own. */
  index?: EditIndex,
): Taken[] {
  if (!view) return [];
  const rows = new Map<string, Taken>();
  const block = new Set(view.readiness.same.map((r) => r.id));
  const take = (key: string, uid: string, at: string, of: () => Taken) => {
    const row = rows.get(key) ?? of();
    rows.set(key, { ...row, ids: [...row.ids, uid], at: at > row.at ? at : row.at });
  };
  for (const [uid, item] of view.byId) {
    const at = verdictOf(item) === "accepted" ? acceptOf(item)?.at : undefined;
    if (!at) continue;
    if (index) {
      const s = item.subject;
      const key = `item:${uid}`;
      const entry = byUid.get(uid);
      if (block.has(uid)) take("same", uid, at, () => ({ key: "same", kind: "same", ids: [], at }));
      else if (isEdit(s)) {
        if (item.gone === undefined && s.tier !== "basket")
          rows.set(key, { key, kind: "edit", edit: s, ids: [uid], at });
      } else if (entry && !index.of.has(uid))
        rows.set(key, { key, kind: "item", entry, ids: [uid], at });
      continue;
    }
    const group = groupOf.get(uid);
    const entry = byUid.get(uid);
    const key = group ? `group:${group.key}` : `item:${uid}`;
    if (group) take(key, uid, at, () => ({ key, kind: "group", group, ids: [], at }));
    else if (entry) rows.set(key, { key, kind: "item", entry, ids: [uid], at });
  }
  return [...rows.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, n);
}

/** Take a row's accepts back; an item is selected again — it is in «Decide» once more. U and the row's «↶ Undo» do this. */
export async function takeBack(
  row: Taken,
  actions: { say: (...a: Parameters<CompareActions["say"]>) => Promise<unknown> } & Pick<
    CompareActions,
    "select" | "acceptSame"
  >,
): Promise<void> {
  if (row.kind === "same") {
    await actions.acceptSame(row.ids, false);
    const [first] = row.ids;
    if (first) actions.select(first);
    return;
  }
  // A `say` that answers false (a refusal the button shows) stops the rest.
  for (const c of unacceptCalls(row.ids)) if ((await actions.say(c.uid, c.input)) === false) return;
  if (row.kind === "item") actions.select(row.entry.uid);
  if (row.kind === "edit") actions.select(row.edit.uid);
}
