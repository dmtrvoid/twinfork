// A hunk of code as the strips over the canvas draw it (FileStrip.tsx, DataBand.tsx): base on the left and the branch on the
// right, or one column. The lines come from git (`src/review/code.ts`), never from a page.
import { cn } from "@/lib/utils";
import type { CodeLine } from "../../../review/code.js";

/** One side of a side-by-side row: its number and text; empty — the line is not on this side. */
type Cell = { n: number | null; text: string; kind: CodeLine["kind"] } | null;

/** The hunk's lines as side-by-side rows: a run of removed lines beside the run of added lines that replaced it. */
export function sideRows(hunk: readonly CodeLine[]): Array<[Cell, Cell]> {
  const rows: Array<[Cell, Cell]> = [];
  for (let i = 0; i < hunk.length; ) {
    const l = hunk[i] as CodeLine;
    if (l.kind === " ") {
      rows.push([
        { n: l.base, text: l.text, kind: " " },
        { n: l.branch, text: l.text, kind: " " },
      ]);
      i++;
      continue;
    }
    const minus: CodeLine[] = [];
    const plus: CodeLine[] = [];
    while (i < hunk.length && hunk[i]?.kind !== " ") {
      const x = hunk[i] as CodeLine;
      (x.kind === "-" ? minus : plus).push(x);
      i++;
    }
    for (let k = 0; k < Math.max(minus.length, plus.length); k++) {
      const m = minus[k];
      const p = plus[k];
      rows.push([
        m ? { n: m.base, text: m.text, kind: "-" } : null,
        p ? { n: p.branch, text: p.text, kind: "+" } : null,
      ]);
    }
  }
  return rows;
}

const INK: Record<CodeLine["kind"], string> = {
  " ": "",
  "-": "bg-kind-removed-soft",
  "+": "bg-kind-added-soft",
};

function CellView({ cell, wrap = false }: { cell: Cell; wrap?: boolean }) {
  if (!cell) return <div className="min-h-4.5 bg-sunk" />;
  return (
    <div className={cn("flex min-h-4.5 gap-2 px-2", INK[cell.kind])}>
      <span className="w-7 shrink-0 text-right text-muted-foreground select-none">
        {cell.n ?? ""}
      </span>
      <span className="w-2 shrink-0 text-muted-foreground select-none">{cell.kind.trim()}</span>
      <span className={wrap ? "min-w-0 break-all whitespace-pre-wrap" : "whitespace-pre"}>
        {cell.text}
      </span>
    </div>
  );
}

/** `wrap` — long lines wrap in their column. */
export function Hunk({
  lines,
  unified,
  wrap = false,
}: {
  lines: readonly CodeLine[];
  unified: boolean;
  wrap?: boolean;
}) {
  if (unified)
    return (
      <div className="font-mono text-caption">
        {lines.map((l, i) => (
          <CellView
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one hunk never move
            key={i}
            cell={{ n: l.kind === "-" ? l.base : l.branch, text: l.text, kind: l.kind }}
          />
        ))}
      </div>
    );
  return (
    <div className="grid grid-cols-2 font-mono text-caption">
      {sideRows(lines).map(([a, b], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the rows of one hunk never move
        <div key={i} className="contents" data-row>
          <div className="min-w-0 overflow-hidden border-r">
            <CellView cell={a} wrap={wrap} />
          </div>
          <div className="min-w-0 overflow-hidden">
            <CellView cell={b} wrap={wrap} />
          </div>
        </div>
      ))}
    </div>
  );
}
