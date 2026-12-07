// Items under «Earlier states» that are the edit
// of an item of the list once more — «Date changed in 24 rows» of a table paged thirteen times — are one line there, «× 13 · ✓ Accept
// with 4». A view: each keeps its uid, its accept and its place in the count. Pure.
//
// «The same» is strict, or a difference in one row would be accepted unseen: rows of one column of one page that changed each
// its own way (`repeat.values`), drawn by the same code, every change of every row being a change some row of the list's item
// shows (`editOf`: «Dec → 12/»; a sum is its pair). Anything else stays a card of its own, as before.
import { pathname } from "../text/address.js";
import { editOf } from "./fold-edit.js";
import { type ElementEntry, type Entry, isElement } from "./list.js";
import type { RowValues } from "./types.js";

export interface Alike {
  /**
   * The item of the list that shows the edit: the one on screen, else the first. Not the last: an item accepted here goes back
   * to the list at once, and the line would change its item under the press that accepts them one by one.
   */
  as: ElementEntry;
  /** Two or more items of left states, in list order. */
  left: ElementEntry[];
}

/**
 * The column a fold of rows is of; null — not rows that changed each its own way, or rows whose values do not say all that
 * changed: a second field beside the one shown (its values are the first row's only), a text cut before the change.
 */
function columnOf(e: ElementEntry): string | null {
  const values = e.item.repeat?.values;
  if (!values || values.some((v) => v.before === v.after)) return null;
  const code = e.code ? `${e.code.file}#${e.code.name}` : "";
  const fields = e.item.changes
    .filter((c) => c.field !== "size" && c.field !== "place")
    .map((c) => `${c.field}:${c.name ?? ""}`);
  if (fields.length !== 1) return null;
  return JSON.stringify([
    e.app ?? "",
    pathname(e.page),
    e.kind,
    e.item.area,
    e.item.key,
    e.item.detail,
    code,
    fields,
  ]);
}

const decimals = (s: string): number => /\.(\d+)/.exec(s)?.[1]?.length ?? 0;

/** `editOf`, a rounding by what it rounded: cents dropped to whole units are no «2 decimals for 3». */
const editIn = ({ before, after }: RowValues): string => {
  const edit = editOf(before, after);
  return edit === "rounded" ? `rounded:${decimals(before)}→${decimals(after)}` : edit;
};

const editsOf = (e: ElementEntry): Set<string> =>
  new Set((e.item.repeat?.values ?? []).map(editIn));

/** `earlier` — the items under «Earlier states», `listed` — the rows of the list, both in list order. */
export function alikeEarlier(earlier: readonly Entry[], listed: readonly Entry[]): Alike[] {
  const heads = listed.flatMap((e) => {
    const column = isElement(e) && !e.gone ? columnOf(e) : null;
    return column !== null && isElement(e) ? [{ e, column, edits: editsOf(e) }] : [];
  });
  const found = new Map<string, Alike>();
  for (const e of earlier) {
    const column = isElement(e) ? columnOf(e) : null;
    if (column === null || !isElement(e)) continue;
    const edits = [...editsOf(e)];
    const fits = heads.filter((h) => h.column === column && edits.every((x) => h.edits.has(x)));
    const head = fits.find((h) => h.e.live) ?? fits[0];
    if (!head) continue;
    const group = found.get(head.e.uid) ?? { as: head.e, left: [] };
    group.left.push(e);
    found.set(head.e.uid, group);
  }
  // One item alone is its card: a line of one would hide it behind a press.
  return [...found.values()].filter((g) => g.left.length >= 2);
}
