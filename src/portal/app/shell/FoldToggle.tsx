// The fold chevron of a thing that folds: the one place that
// joins what a chevron needs — whether it is folded now (the folds store, or the review panel's link),
// what a click does, its words (src/text/key-words.ts `FOLD_HINT`), its key's letter (the key table,
// `keyCaps`) and its edge — so a screen writes `<FoldToggle of="sidebar" />`. The button itself is
// components/work `FoldChevron`, which stays presentational.
import { FoldChevron, type FoldEdge } from "@/components/work";
import { capOf, type KeyId } from "../../../compare/keytable.js";
import { FOLD_HINT } from "../../../text/key-words.js";
import { type FoldKey, type FoldPart, folds, type PanelLink, sectionKey, useFold } from "./folds";

/**
 * What folds: a part of the workspace; a section of a list or of the sidebar, by its key and its heading
 * (the chevron's name: «Collapse Reviews»); or the review panel through its link (the compare store's
 * `panelOpen`, keys.ts `panelLink`).
 */
export type Folding = FoldPart | { section: string; name: string } | { panel: PanelLink };

export type FoldToggleProps = {
  of: Folding;
  /** Where the panel lives; by default the part's own (sidebar left, toolbar top, composer bottom), a section's, the panel right. */
  edge?: FoldEdge;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
};

/** A part's edge, and the key that folds it (the composer opens with C and folds with Esc). */
const PART: Record<FoldPart, { edge: FoldEdge; key: (folded: boolean) => KeyId }> = {
  sidebar: { edge: "left", key: () => "fold-sidebar" },
  toolbar: { edge: "top", key: () => "fold-toolbar" },
  composer: { edge: "bottom", key: (folded) => (folded ? "remark" : "close") },
};

/** What the chevron says and shows, folded or not. */
function looks(of: Folding, folded: boolean): { label: string; keyHint?: string; edge: FoldEdge } {
  if (typeof of === "string") {
    const words: { fold: string; unfold?: string } = FOLD_HINT[of];
    return {
      label: folded ? (words.unfold ?? words.fold) : words.fold,
      keyHint: capOf(PART[of].key(folded)),
      edge: PART[of].edge,
    };
  }
  if ("panel" in of) {
    const words = FOLD_HINT.panel;
    return { label: folded ? words.unfold : words.fold, keyHint: capOf("panel"), edge: "right" };
  }
  const words = FOLD_HINT.section;
  return { label: folded ? words.unfold(of.name) : words.fold(of.name), edge: "section" };
}

export function FoldToggle({ of, edge, ...rest }: FoldToggleProps) {
  const panel = typeof of === "object" && "panel" in of ? of.panel : null;
  const key: FoldKey =
    typeof of === "string" ? of : "section" in of ? sectionKey(of.section) : "sidebar";
  // Called for the panel too (and not read), so the hooks stay in the same order.
  const stored = useFold(key);
  const folded = panel ? panel.folded : stored;
  const look = looks(of, folded);
  return (
    <FoldChevron
      folded={folded}
      onToggle={() => (panel ? panel.setFolded(!folded) : folds.toggle(key))}
      edge={edge ?? look.edge}
      label={look.label}
      keyHint={look.keyHint}
      {...rest}
    />
  );
}
