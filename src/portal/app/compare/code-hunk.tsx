// A hunk of code as the strips over the canvas draw it (FileStrip.tsx, ChangeCode.tsx, DataBand.tsx): base on the left and the branch on the
// right, or one column. The lines come from git (`src/review/code.ts`), never from a page.
import { memo, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import type { CodeLine } from "../../../review/code.js";
import { COMMENT_WORDS } from "../../../text/comment-words.js";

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

type Side = "base" | "branch";
/** Lines chosen in a file, by their numbers in one version. */
interface Chosen {
  side: Side;
  from: number;
  to: number;
}

/** What a press on the number of a changed line does; the same object while nothing but the chosen lines changes. */
export interface LineHands {
  /** The number was pressed: a drag from it may follow. */
  down: (file: string, hunk: readonly CodeLine[], side: Side, n: number, e: PointerEvent) => void;
  /** Pressed with no pointer. */
  press: (file: string, side: Side, n: number) => void;
}

interface CellPick {
  chosen: Chosen | null;
  down: (side: Side, n: number, e: PointerEvent) => void;
  press: (side: Side, n: number) => void;
}

function CellView({ cell, wrap = false, pick }: { cell: Cell; wrap?: boolean; pick?: CellPick }) {
  if (!cell) return <div className="min-h-4.5 bg-sunk" />;
  const { n, kind } = cell;
  // Only a changed line is the change's.
  const side = kind === "-" ? "base" : "branch";
  const at = pick?.chosen;
  const chosen =
    !!at && kind !== " " && n !== null && at.side === side && n >= at.from && n <= at.to;
  return (
    <div
      data-line={pick && kind !== " " ? `${side}:${n}` : undefined}
      data-chosen={chosen ? "" : undefined}
      className={cn("flex min-h-4.5 gap-2 px-2", INK[kind], chosen && CHOSEN[kind])}
    >
      {pick && kind !== " " && n !== null ? (
        <button
          type="button"
          // Hundreds of them: the lines are one stop of Tab, as they are to scroll.
          tabIndex={-1}
          title={COMMENT_WORDS.pick}
          aria-label={`${COMMENT_WORDS.pick}: ${n}`}
          onPointerDown={(e) => pick.down(side, n, e)}
          onClick={(e) => e.detail === 0 && pick.press(side, n)}
          className={cn(
            "w-7 shrink-0 cursor-pointer touch-none self-stretch text-right leading-4.5 select-none hover:text-foreground hover:underline",
            chosen ? "font-bold text-foreground" : "text-muted-foreground",
          )}
        >
          {n}
        </button>
      ) : (
        <span className="w-7 shrink-0 text-right text-muted-foreground select-none">{n ?? ""}</span>
      )}
      <span className="w-2 shrink-0 text-muted-foreground select-none">{cell.kind.trim()}</span>
      <span className={wrap ? "min-w-0 wrap-anywhere whitespace-pre-wrap" : "whitespace-pre"}>
        {cell.text}
      </span>
    </div>
  );
}

/** A line chosen: the ink of its kind, stronger, and a bar at its left. */
const STRONG = "shadow-[inset_4px_0_0_var(--foreground)]";
const CHOSEN: Record<CodeLine["kind"], string> = {
  " ": "",
  "-": `${STRONG} bg-[color-mix(in_oklab,var(--kind-removed-soft),var(--foreground)_14%)]`,
  "+": `${STRONG} bg-[color-mix(in_oklab,var(--kind-added-soft),var(--foreground)_14%)]`,
};

/**
 * `wrap` — long lines wrap in their column; `hands` — the numbers of its changed lines are pressed, `file` is whose they are.
 * Kept while nothing of it changes: a drag over the numbers draws the hunk it is in, not every line of the strip.
 */
export const Hunk = memo(function Hunk({
  lines,
  unified,
  wrap = false,
  file = "",
  hands,
  chosen = null,
}: {
  lines: readonly CodeLine[];
  unified: boolean;
  wrap?: boolean;
  file?: string;
  hands?: LineHands;
  chosen?: Chosen | null;
}) {
  const pick: CellPick | undefined = hands && {
    chosen,
    down: (side, n, e) => hands.down(file, lines, side, n, e),
    press: (side, n) => hands.press(file, side, n),
  };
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
            <CellView cell={a} wrap={wrap} pick={pick} />
          </div>
          <div className="min-w-0 overflow-hidden">
            <CellView cell={b} wrap={wrap} pick={pick} />
          </div>
        </div>
      ))}
    </div>
  );
});

/** Whether any of the lines chosen is in this hunk. */
const inHunk = (hunk: readonly CodeLine[], { side, from, to }: Chosen): boolean =>
  hunk.some((l) => {
    const n = l[side];
    return l.kind === (side === "base" ? "-" : "+") && n !== null && n >= from && n <= to;
  });

/** The two versions' names over their columns: they stay in sight as the lines scroll. */
export function SidesHead({ branch }: { branch: string }) {
  return (
    <div className="sticky top-0 z-1 grid grid-cols-2 border-b bg-background text-caption text-muted-foreground">
      <span className="border-r px-3 py-0.5">Before · base</span>
      <span className="px-3 py-0.5">After · {branch}</span>
    </div>
  );
}

/** A file's hunks side by side, a gap where lines between them are left out; `hands` — their lines are taken by a press, `chosen` — those taken now. */
export function Hunks({
  hunks,
  file,
  hands,
  chosen = null,
}: {
  hunks: readonly (readonly CodeLine[])[];
  file?: string;
  hands?: LineHands;
  chosen?: Chosen | null;
}) {
  return hunks.map((h) => (
    <div
      key={`${h[0]?.base ?? 0}:${h[0]?.branch ?? 0}`}
      data-hunk
      className="border-b-6 border-sunk last:border-b-0"
    >
      <Hunk
        lines={h}
        unified={false}
        wrap
        file={file}
        hands={hands}
        chosen={chosen && inHunk(h, chosen) ? chosen : null}
      />
    </div>
  ));
}
