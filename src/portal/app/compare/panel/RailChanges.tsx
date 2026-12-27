// The folded panel's rail of a branch told as reasons: a numbered tile per change, the open one ringed, the accepted and the read
// ticked, as an item's cell on the rail of any other branch (RailDecisions.tsx). A click opens the change, as its row in the panel does.
import { RailCell } from "@/components/work";
import { KindTile } from "@/components/work/KindTile";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { READ } from "../../../../text/pile-words.js";
import { useCompare } from "../model";
import { type ChangeRow, useOpenChange } from "./open-change";

/** The number of a change on a neutral tile: it has no kind, so no kind's colour. */
export const ChangeTile = ({ n }: { n: number }) => (
  <KindTile look={{ dot: "bg-foreground/15 text-foreground text-caption", glyph: String(n) }} />
);

export function RailChanges() {
  const { top } = useCompare().state;
  const { rows, open } = useOpenChange();
  const label = (r: ChangeRow) => {
    const said = r.work ?? r.said?.word;
    return r.pile === "read" && !said
      ? `${r.n}: ${READ.mark(r.name, r.read)}`
      : CHANGE_WORDS.tile(r.n, r.name, r.accepted, said);
  };
  return rows.map((r) => (
    <RailCell
      key={r.key}
      label={label(r)}
      // A number alone names nothing.
      title={r.name}
      current={r.open}
      version={top}
      ticked={r.accepted || r.read}
      data-testid={`cell-change:${r.n}`}
      onClick={() => open(r.n)}
    >
      <ChangeTile n={r.n} />
    </RailCell>
  ));
}
