// The folded panel's rail as decisions: a cell per
// decision, as the count over it says «4/6» — a group one stack, then the rows of their own. Pure: the panel reads it.
import type { ItemMarkState } from "@/components/work";
import { type Group, largestFirst } from "../../../../compare/groups.js";
import { SECTIONS, type Section } from "../../../../compare/sections.js";

/**
 * One cell of the rail: a group's stack, or a row of its own (a task, an entry no group holds) — in its section
 * (src/compare/sections.ts).
 */
export type RailItem<F> = ({ kind: "group"; group: Group } | { kind: "row"; facts: F }) & {
  section: Section;
  /** Of a row in one of the blocks under the cards. */
  pile?: "same" | "read";
};

/** Where a row and a group stand by cause; none — all in one (Elements). */
export interface RailSections<F> {
  row: (f: F) => Section;
  group: (g: Group) => Section;
  /** The block a row stands in; absent — it is a card. */
  pile?: (f: F) => "same" | "read" | undefined;
}

/**
 * The rail's cells in «Decide»'s order: section by section (Behaviour, Elements, Layout), in each the groups
 * largest first (a stable sort: equal ones keep the list's order), then the rows no group holds, in the screen's order. Only
 * what the panel's tab lists (`listed`, the list's own test
 * of a mark): a row it lists, a group with a member it lists — as «Decide» keeps a group while something in it is open.
 */
export function railItems<F extends { uid: string }>(
  rows: readonly F[],
  groups: readonly Group[],
  listed: (uid: string) => boolean = () => true,
  sections: RailSections<F> = { row: () => "elements", group: () => "elements" },
): RailItem<F>[] {
  const grouped = new Set(groups.flatMap((g) => g.members));
  const stacks = largestFirst(groups.filter((g) => g.members.some(listed)));
  const own = rows.filter((f) => !grouped.has(f.uid) && listed(f.uid));
  return SECTIONS.flatMap((section) => [
    ...stacks
      .filter((g) => sections.group(g) === section)
      .map((group): RailItem<F> => ({ kind: "group", group, section })),
    ...own
      .filter((f) => sections.row(f) === section)
      .map((facts): RailItem<F> => {
        const pile = sections.pile?.(facts);
        return { kind: "row", facts, section, ...(pile ? { pile } : {}) };
      }),
  ]);
}

/** A rule between two cells of the rail: another section, another block, or a group's stack to a row of its own. */
export const ruleBetween = <F>(a: RailItem<F> | undefined, b: RailItem<F>): boolean =>
  !!a && (a.section !== b.section || a.kind !== b.kind || a.pile !== b.pile);

/**
 * A tray the person folded with a click on its stack (a big group's tray hides the cells below it): the
 * group, and the choice and selection it was folded at — it stays folded until either moves (J / K, another click).
 */
export interface Folded {
  key: string;
  chosen: string | null;
  selected: string | null;
}

/**
 * The group whose tray is unfolded: the chosen one, else the one whose member is selected — unless the person folded it at
 * this very choice and selection; null — none.
 */
export function unfoldedGroup(
  groups: readonly Group[],
  chosen: string | null,
  selected: string | null,
  folded: Folded | null = null,
): string | null {
  const key =
    chosen && groups.some((g) => g.key === chosen)
      ? chosen
      : (selected && groups.find((g) => g.members.includes(selected))?.key) || null;
  const still = folded?.key === key && folded.chosen === chosen && folded.selected === selected;
  return still ? null : key;
}

/** How far a group is decided: its members accepted (`accepted`), accepted in an earlier round (`recheck`), of `size`. */
export interface GroupTally {
  size: number;
  accepted: number;
  recheck: number;
  /** Every member accepted in this round: the stack's ✓. */
  ticked: boolean;
  /** Every member accepted, some only in an earlier round: the dashed ✓. */
  rechecked: boolean;
}

export function tallyOf(shapes: readonly ItemMarkState[]): GroupTally {
  const size = shapes.length;
  const accepted = shapes.filter((s) => s === "accepted").length;
  const recheck = shapes.filter((s) => s === "recheck").length;
  return {
    size,
    accepted,
    recheck,
    ticked: size > 0 && accepted === size,
    rechecked: size > 0 && recheck > 0 && accepted + recheck === size,
  };
}
