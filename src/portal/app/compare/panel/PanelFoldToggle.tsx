// The review panel's own chevrons: «Collapse panel (L)» / «Expand
// panel (L)» — the shell's `FoldToggle` on the compare store's `panelOpen` (keys.ts `panelLink`), so no caller joins
// the store and the link itself — and the quiet icon beside it, «Panel to bottom (Shift+L)» / «Panel to right
// (Shift+L)». The words are
// `FOLD_HINT`; that they name the key table's keys is fold-hint.test.ts.
import { PanelBottom, PanelRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FoldEdge } from "@/components/work";
import { FOLD_HINT } from "../../../../text/key-words.js";
import { FoldToggle } from "../../shell/FoldToggle";
import { panelLink } from "../keys";
import { useCompare } from "../model";
import { movePanel, usePanelLayout } from "./layout";

export function PanelFoldToggle({ edge }: { edge?: FoldEdge }) {
  const { state, actions } = useCompare();
  return <FoldToggle of={{ panel: panelLink(state, actions) }} edge={edge} />;
}

/** ◨ / ⬓: the panel to the other place (Shift+L). */
export function PanelMove() {
  const { side } = usePanelLayout();
  const label = FOLD_HINT.move[side];
  const Icon = side === "right" ? PanelBottom : PanelRight;
  return (
    <Button variant="ghost" size="icon-22" aria-label={label} title={label} onClick={movePanel}>
      <Icon />
    </Button>
  );
}
