// A data item whose change shows in several rows of a list, read as a group inside its tree —
// the explanation made from its chain, the exemplar row's own cause and what follows in it, a chip per row («like it», or
// the fields that follow there; the rows the answer kept — «same»), entering a row by its chip or J (back — the crumb or
// Esc), and what follows in no row as a card of its own. A view only: the item's one «Accept» takes it all.
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { DataEntry } from "../../../../compare/list.js";
import { type DataRows, effectFields, likeExemplar } from "../../../../data/list-rows.js";
import type { EchoRef } from "../../../../data/types.js";
import { DATA_ROWS, TREE } from "../../../../text/data-words.js";
import { groupThousands } from "../../../../text/thousands.js";
import { elementsOf } from "../echo-elements";
import { drop, escTop, raise } from "../esc-order";
import { useCompare } from "../model";
import { setRowStepper } from "../row-step";
import { CauseRow, NOTE } from "./tree-style";

const CHIP = "rounded-md border px-1.5 py-0.5 text-caption whitespace-nowrap";

export function RowsGroup({
  rows,
  entry,
  selected,
  causeLabel,
  line,
  effectRow,
}: {
  rows: DataRows;
  entry: DataEntry;
  selected: boolean;
  causeLabel: string;
  line: number | undefined;
  effectRow: (e: EchoRef, last: boolean, label?: string) => ReactNode;
}) {
  const { state, actions } = useCompare();
  const { root } = entry;
  const [at, setAt] = useState(0);
  const n = rows.rows.length;
  const exemplar = rows.rows[0];
  const row = rows.rows[Math.min(at, n - 1)] ?? exemplar;

  // J / K walk the rows of the selected item first; past its last — the list's next item.
  useEffect(() => {
    if (!selected) return;
    setRowStepper((by) => {
      const next = at + by;
      if (next < 0 || next >= n) return false;
      setAt(next);
      return true;
    });
    return () => setRowStepper(null);
  }, [selected, at, n]);

  // Esc inside a row goes back to the exemplar, before anything else Esc closes.
  useEffect(() => {
    if (!selected || at === 0) return;
    raise("row");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escTop() !== "row") return;
      e.preventDefault();
      e.stopPropagation();
      setAt(0);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      drop("row");
    };
  }, [selected, at]);

  // The row entered is lit on the canvas: its elements, through the group highlight.
  const litKey = useMemo(
    () =>
      selected && at > 0 && row
        ? elementsOf(
            state.entries,
            row.effects.map((e) => e.echo),
          ).join("\n")
        : "",
    [selected, at, row, state.entries],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `litKey` is `lit`, compared as text
  useEffect(() => {
    if (!litKey) return;
    actions.pointGroup({ uids: litKey.split("\n"), label: row?.entity ?? "", chosen: true });
    return () => actions.pointGroup(null);
  }, [litKey, actions]);

  if (!exemplar || !row) return null;
  const fields = effectFields(exemplar);
  const field = root.request?.field ?? root.label;
  const explain =
    root.verdict === "backend"
      ? DATA_ROWS.server(field, n, n + rows.same.length, fields)
      : DATA_ROWS.screen(root.code?.name ?? causeLabel, n, fields);
  const causeName =
    root.verdict === "backend" ? DATA_ROWS.cause(field) : causeLabel.split(" · ").at(-1);
  return (
    <>
      <p className={cn(NOTE, "col-span-full text-foreground")} data-rows-explain>
        {explain}
      </p>
      {at > 0 ? (
        <button
          type="button"
          className="col-span-full cursor-pointer text-left text-meta text-kind-data-ink"
          data-rows-back
          onClick={() => setAt(0)}
        >
          ← {DATA_ROWS.back(n)}
        </button>
      ) : (
        <p className="col-span-full m-0 text-caption text-muted-foreground">
          {DATA_ROWS.exemplar(exemplar.entity)}
        </p>
      )}
      <CauseRow
        row={row.entity}
        label={`${at > 0 ? `${row.entity} · ` : ""}${causeName}`}
        value={
          row.cause && {
            what: row.cause.what,
            base: groupThousands(row.cause.base),
            branch: groupThousands(row.cause.branch),
          }
        }
      />
      {line !== undefined && <p className={NOTE}>{TREE.changed(line)}</p>}
      {row.effects.map((e, k) =>
        effectRow(e.echo, k === row.effects.length - 1, e.field || e.echo.label),
      )}
      <div className="col-span-full flex flex-wrap gap-1 pt-1" data-row-chips>
        {rows.rows.map((r, i) => (
          <button
            key={r.entity}
            type="button"
            aria-pressed={i === at}
            data-row-chip={r.entity}
            onClick={() => setAt(i)}
            className={cn(
              CHIP,
              "cursor-pointer",
              i === at ? "border-kind-data text-foreground" : "text-muted-foreground",
            )}
          >
            {i + 1} {r.entity}
            {i > 0 &&
              ` · ${likeExemplar(r, exemplar) ? DATA_ROWS.like : effectFields(r).join(", ")}`}
          </button>
        ))}
        {rows.same.map((what) => (
          <span
            key={what}
            data-row-same={what}
            className={cn(CHIP, "border-dashed text-muted-foreground")}
          >
            {what} · {DATA_ROWS.same}
          </span>
        ))}
      </div>
      {rows.rest.length > 0 && (
        <div
          data-row-rest
          className="col-span-full mt-1 grid grid-cols-subgrid items-baseline gap-y-1 rounded-md border p-1.5"
        >
          {rows.rest.map((e, k) => effectRow(e, k === rows.rest.length - 1))}
          <p className={NOTE}>{DATA_ROWS.rest(causeName ?? causeLabel)}</p>
        </div>
      )}
    </>
  );
}
