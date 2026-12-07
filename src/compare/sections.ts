// The list goes by causes. Behaviour first — what the app does otherwise: steps both versions did with another
// outcome (`diverged`), the backend's items (an API answer, a write to the database, the schema) and the tests of base;
// then Elements — groups and elements, what else has an element; then Layout — only a place or a size changed.
// The tests of base after Behaviour, a section of their own (accepted as a whole, the critical ones one by one).
// «Hidden» stays its own block under the list (test attributes only, `HiddenTestOnly`). Every reader goes by it: «Decide»,
// the rail, J / K, the numbers. Pure.
import { layoutOnly } from "./group-lens.js";
import type { Group } from "./groups.js";
import { type Entry, isElement, isOffPage } from "./list.js";

export type Section = "data" | "behaviour" | "tests" | "elements" | "layout";

/**
 * The sections top to bottom. «Data» first — a data file the branch changed and the values
 * that move with it; what the code did follows.
 */
export const SECTIONS: readonly Section[] = ["data", "behaviour", "tests", "elements", "layout"];

/**
 * The section an entry stands in. A consequence of a step (`afterStep`) stands under its step: Behaviour. So do the entries
 * no page shows (`isOffPage`: the backend's items, the schema, a test of base) — where the panel draws them.
 */
export function sectionOf(e: Entry): Section {
  if (e.kind === "data" && e.root?.verdict === "file") return "data";
  // The tests of base have a section of their own, after Behaviour, accepted as a whole
  if (e.kind === "test") return "tests";
  if (e.afterStep || e.kind === "diverged" || isOffPage(e)) return "behaviour";
  if (isElement(e) && layoutOnly(e.item)) return "layout";
  return "elements";
}

/** A group's section: Layout when every member is, else Elements. */
export function groupSection(group: Group, byUid: ReadonlyMap<string, Entry>): Section {
  const members = group.members.flatMap((uid) => byUid.get(uid) ?? []);
  return members.length > 0 && members.every((e) => sectionOf(e) === "layout")
    ? "layout"
    : "elements";
}

/** `items` in the sections' order, each section's in the order it had (a stable sort). */
export function bySection<T>(items: readonly T[], of: (t: T) => Section): T[] {
  const rank = (t: T) => SECTIONS.indexOf(of(t));
  return items
    .map((t, k) => ({ t, k, r: rank(t) }))
    .sort((x, y) => x.r - y.r || x.k - y.k)
    .map((x) => x.t);
}
