// A data root whose change shows in several rows of one list (the cards
// Website and Mobile app) is read as a group — an exemplar row with its own cause and what follows in it, a chip per other
// row, the rows the answer kept the same, and what follows in no row (the total). A view only: the root stays one item,
// one decision. Pure: the root as the analysis gave it and its echo on the page shown.
import type { DataRoot, EchoRef, ValuePair } from "./types.js";

/** What follows from the root in one row: the row's own label for it («Spent», «Bar and percent»; "" — the row itself). */
export interface RowEffect {
  field: string;
  echo: EchoRef;
}

/** One row of the list the root changed. */
export interface DataRow {
  /** The row's name («Website»). */
  entity: string;
  /** The cause in this row: the answer's value (a backend root) or the row's own number (a root of the screen). */
  cause: ValuePair | null;
  effects: RowEffect[];
}

export interface DataRows {
  /** Two or more rows: a group; the first is the exemplar. */
  rows: DataRow[];
  /** Rows of the answer that kept the same value («Infrastructure»): chips «same». */
  same: string[];
  /** What follows in no row of its own (the total of the list): a card of its own, accepted with the root. */
  rest: EchoRef[];
}

const SEP = " · ";

/** The rows a root's values name: the answer's rows (backend), the prefix of its own numbers (a root of the screen). */
function entitiesOf(root: DataRoot): string[] {
  if (root.verdict === "backend") return root.values.map((v) => v.what);
  if (root.verdict === "front" || root.verdict === "unknown")
    return root.values
      .filter((v) => v.what.includes(SEP))
      .map((v) => v.what.split(SEP)[0] as string);
  return [];
}

/** The row an echo stands in and its label there; null — in no row. */
function rowOfLabel(
  label: string,
  entities: readonly string[],
): { entity: string; field: string } | null {
  for (const entity of entities) {
    if (label === entity) return { entity, field: "" };
    if (label.startsWith(`${entity}${SEP}`))
      return { entity, field: label.slice(entity.length + SEP.length) };
  }
  return null;
}

/**
 * The root read row by row on a page: null when its change is not in two rows of a list there (one row, a field drawn
 * nowhere, an input root whose rows came or went) — the tree as it was.
 */
export function rowsOf(root: DataRoot, echo: readonly EchoRef[]): DataRows | null {
  const entities = [...new Set(entitiesOf(root))];
  if (entities.length < 2) return null;
  const rows: DataRow[] = entities.map((entity) => {
    const own = root.values.find((v) => rowOfLabel(v.what, [entity]) !== null);
    const raw = root.table?.rows.find((r) => r.what === entity);
    return { entity, cause: raw ?? own ?? null, effects: [] };
  });
  const rest: EchoRef[] = [];
  for (const e of echo) {
    const at = rowOfLabel(e.label, entities);
    const row = at && rows.find((r) => r.entity === at.entity);
    if (row && at) row.effects.push({ field: at.field, echo: e });
    else rest.push(e);
  }
  // A row is a row of the group when the screen shows something of it: its own number, or what follows in it.
  const shown = rows.filter((r) => r.effects.length > 0 || root.verdict !== "backend");
  if (shown.length < 2) return null;
  const same = (root.table?.rows ?? [])
    .filter((r) => r.base === r.branch && !entities.includes(r.what))
    .map((r) => r.what);
  return { rows: shown, same, rest };
}

/** The fields of what follows in a row, in order: «Spent», «Bar and percent». */
export const effectFields = (row: DataRow): string[] =>
  row.effects.map((e) => e.field).filter(Boolean);

/** Whether a row follows the exemplar's scheme: the same fields follow in it. */
export const likeExemplar = (row: DataRow, exemplar: DataRow): boolean =>
  effectFields(row).join("\n") === effectFields(exemplar).join("\n");
