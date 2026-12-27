// The look of a control the screen points at without moving the focus: the site's A or C pointing at the panel's button
// (ItemActions.tsx), and the control the hint «Press A to accept» holds (KeyHint.tsx). A leaf, so a row of the list
// (panel/RowParts.tsx) takes it without importing a card.
import type { DecisionKey } from "../../../../compare/protocol.js";
import { useCompare } from "../model";

/** The screen points at this button now (state.decisionPoint): the site's A or C for this item, or this change. */
export function usePointed(kind: DecisionKey, item: string | undefined): boolean {
  const point = useCompare().state.decisionPoint;
  return item !== undefined && point?.kind === kind && point.item === item;
}

export const POINTED = "outline-2 outline-dashed outline-offset-3 outline-kind-changed";
