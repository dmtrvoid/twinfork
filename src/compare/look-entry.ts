// Where a reason is to be looked at, once its walk is done (the lens on a reason): the item of the list
// that is the element the reason names (`look`). Pure.
import type { Anchor } from "./anchor.js";
import type { Entry } from "./list.js";

/**
 * The place of a change its own code gave (`madeBy`): the words its telling names it by are on no page. The element as the page has
 * it, and the difference it is of: found by that, never by its words again.
 */
export interface ByCode extends Anchor {
  /** The item of the list. */
  entry: string;
  /** What the list calls it: of an element with no words of its own. */
  label: string;
}

/** Where a change is looked at: as its telling names it, or by its code. */
export type Place = Anchor | ByCode;

export const isByCode = (p: Place): p is ByCode => "entry" in p;

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** The anchor's own words match: the same testid, id or name, or the same whole text. */
function same(a: Anchor | undefined, look: Anchor): boolean {
  if (!a) return false;
  if (look.testid) return a.testid === look.testid;
  if (look.id && a.id === look.id) return true;
  if (look.name && a.name === look.name) return true;
  return !!look.text && norm(a.text) === norm(look.text);
}

/**
 * The item for `look`: its element in the branch first, then in base; then an item whose label holds the words. Null — the list
 * has none (a whole new screen draws no item: «Page rewritten»).
 */
export function placeOf(look: Place | undefined, entries: readonly Entry[]): Entry | null {
  if (!look) return null;
  if (isByCode(look)) return entries.find((e) => e.uid === look.entry) ?? null;
  const anchored = (e: Entry) =>
    "anchor" in e ? (e.anchor as Partial<Record<"base" | "branch", Anchor>>) : undefined;
  // The words may be a part of an item, not an item themselves (a line inside a row of a menu): the smallest item that holds them.
  const holding = (side: "branch" | "base") =>
    look.text
      ? entries
          .filter((e) => norm(anchored(e)?.[side]?.text).includes(norm(look.text)))
          .sort(
            (a, b) =>
              (anchored(a)?.[side]?.text ?? "").length - (anchored(b)?.[side]?.text ?? "").length,
          )[0]
      : undefined;
  return (
    entries.find((e) => same(anchored(e)?.branch, look)) ??
    entries.find((e) => same(anchored(e)?.base, look)) ??
    holding("branch") ??
    holding("base") ??
    (look.text ? entries.find((e) => norm(e.label).includes(norm(look.text))) : undefined) ??
    null
  );
}
