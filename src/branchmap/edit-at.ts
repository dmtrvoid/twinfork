// The place of a file's edit as the map keeps it —
// one line of the places edit-place.ts reads. The keeper's side only (it parses with oxc-parser); the portal and
// `feedback.md` get the result as data (`EditAt`, types.ts).
import { askPlace, type EditPlace, editPlaces } from "./edit-place.js";
import type { Edit } from "./parsed-edit.js";
import type { EditAt } from "./types.js";

/**
 * The place the screen names: the first that asks for a press (the one the file waits by), else the first. Null — no place
 * the parse could tell (not JS or TS, not parsed, deleted, or only lines that run nothing): the screen says no place then.
 */
export function editAtOf(places: readonly EditPlace[]): EditAt | null {
  const told = places.filter((p) => p.where.kind !== "unknown");
  const p = told.find(askPlace) ?? told[0];
  const line = p?.lines[0];
  if (!p || line === undefined) return null;
  return {
    line,
    where: p.where,
    fn: p.fn,
    under: p.under,
    test: p.test,
    exit: p.exit,
    asks: askPlace(p),
  };
}

/** The place of `edit` in the branch's `text` of it; null — none told. A parse that throws tells nothing. */
export function editAt(text: string, edit: Edit): EditAt | null {
  try {
    return editAtOf(editPlaces(text, edit));
  } catch {
    return null;
  }
}
