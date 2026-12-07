// The code of the section «Refactoring» — a strip over the canvas like the lens: the files as tabs, base on the left and the branch on the
// right (or one column, «Unified»), J / K to the next change, Z or Esc closes it. The lines come from git (`src/review/
// code.ts`), never from a page. At its foot: the section's one accept and «Send back to agent».
// The section is «Code changed», its accept «✓ Looked, accept»; no setting accepts it by itself.
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CodeFile, CodeLine } from "../../../review/code.js";
import { holding, toAccept } from "../../../review/refactoring.js";
import { REFACTORING } from "../../../text/review-words.js";
import { setCodeStepper } from "./code-step";
import { drop, escTop, raise } from "./esc-order";
import { decides } from "./fresh-press";
import { useCompare } from "./model";
import { codePaths, useRefactoring } from "./panel/Refactoring";
import { useGroupSay } from "./review/ItemActions";
import { split } from "./review/state";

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

export function CodePanel() {
  const { state, actions } = useCompare();
  const s = useRefactoring();
  const open = state.codePanel && !!s;
  const paths = s ? codePaths(s, state.branchmap?.files ?? []) : [];
  const key = paths.join("\n");
  const [files, setFiles] = useState<CodeFile[] | null>(null);
  const [tab, setTab] = useState(0);
  const [unified, setUnified] = useState(false);
  const [at, setAt] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const members = s ? holding(s).map((i) => i.id) : [];
  const { accept, busy, can, accepts, held } = useGroupSay(members);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the files asked
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFiles(null);
    void actions.codeOf(paths).then((f) => live && setFiles(f));
    return () => {
      live = false;
    };
  }, [open, key, actions]);

  useEffect(() => {
    if (!open) return;
    raise("code");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escTop() !== "code") return;
      e.preventDefault();
      actions.openCode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      drop("code");
    };
  }, [open, actions]);

  const file = files?.[Math.min(tab, (files?.length ?? 1) - 1)];
  const hunks = file?.hunks.length ?? 0;
  // J / K: the next change of this file; past its last — the next file's first.
  useEffect(() => {
    if (!open || !files) return;
    setCodeStepper((by) => {
      const next = at + by;
      if (next >= 0 && next < hunks) return setAt(next);
      const t = tab + by;
      if (t < 0 || t >= files.length) return;
      setTab(t);
      setAt(by > 0 ? 0 : Math.max(0, (files[t]?.hunks.length ?? 1) - 1));
    });
    return () => setCodeStepper(null);
  }, [open, files, at, tab, hunks]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another tab is other hunks to scroll to
  useEffect(() => {
    body.current
      ?.querySelector(`[data-hunk="${at}"]`)
      ?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [at, tab]);

  if (!open || !s) return null;
  const left = toAccept(s).length;
  const sum = (f: CodeFile) => (
    <span className="font-mono text-caption">
      <span className="text-kind-added-ink">+{f.added}</span>{" "}
      <span className="text-kind-removed-ink">−{f.removed}</span>
    </span>
  );
  return (
    <section
      data-testid="code-panel"
      // A section, not a dialog: a dialog's keys are its own (compare/typing.ts), and J / K, Z, A are the screen's here.
      aria-label={REFACTORING.section}
      className="absolute inset-x-1 top-[38%] bottom-1 z-20 flex min-h-0 flex-col overflow-hidden rounded-lg border bg-background shadow-lg"
    >
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-1.5">
        <span className="text-ui font-semibold">{REFACTORING.section}</span>
        <span className="min-w-0 flex-1 truncate text-meta text-muted-foreground">
          {REFACTORING.sub(paths.length, 0)}
        </span>
        <div className="flex rounded-md border p-0.5 text-meta">
          {[false, true].map((u) => (
            <button
              key={String(u)}
              type="button"
              aria-pressed={unified === u}
              data-testid={u ? "code-unified" : "code-side"}
              onClick={() => setUnified(u)}
              className={cn(
                "cursor-pointer rounded-sm px-1.5",
                unified === u && "bg-foreground text-background",
              )}
            >
              {u ? REFACTORING.unified : REFACTORING.sideBySide}
            </button>
          ))}
        </div>
        <Button size="22" variant="soft" aria-label="Close" onClick={() => actions.openCode(false)}>
          <X /> {REFACTORING.close}
        </Button>
      </div>
      <div className="flex shrink-0 items-center gap-1 border-b px-2 pt-1">
        {(files ?? []).map((f, i) => (
          <button
            key={f.path}
            type="button"
            data-testid={`code-tab:${f.path}`}
            aria-pressed={i === tab}
            onClick={() => {
              setTab(i);
              setAt(0);
            }}
            className={cn(
              "flex cursor-pointer items-center gap-1.5 rounded-t-md px-2 py-1 font-mono text-caption",
              i === tab ? "border border-b-0 bg-background" : "text-muted-foreground",
            )}
          >
            {split(f.path).name} {sum(f)}
          </button>
        ))}
        <span className="ml-auto text-meta text-muted-foreground">{REFACTORING.nextChange}</span>
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-auto" data-testid="code-body">
        {!file ? (
          <p className="p-3 text-meta text-muted-foreground">
            {files ? "No change" : "Reading the code…"}
          </p>
        ) : (
          <>
            {!unified && (
              <div className="sticky top-0 z-1 grid grid-cols-2 border-b bg-background text-caption text-muted-foreground">
                <span className="border-r px-2 py-0.5">● base</span>
                <span className="px-2 py-0.5">● branch</span>
              </div>
            )}
            {file.hunks.map((h, i) => (
              <div
                key={`${file.path}:${h[0]?.base ?? 0}:${h[0]?.branch ?? 0}`}
                data-hunk={i}
                className={cn("border-b", i === at && "ring-1 ring-ring ring-inset")}
              >
                <Hunk lines={h} unified={unified} />
              </div>
            ))}
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 border-t px-3 py-1.5">
        {left > 0 && (
          <Button
            variant="pri"
            size="22"
            disabled={!can || !accepts || busy}
            title={held}
            data-testid="code-accept"
            {...decides(`refactoring-accept:${left}`)}
            onClick={() => void accept().then(() => actions.openCode(false))}
          >
            {REFACTORING.accept}
          </Button>
        )}
        <div className="min-w-0 flex-1" />
        <Button variant="soft" size="22" onClick={() => actions.setSheet({ kind: "return" })}>
          {REFACTORING.sendBack}
        </Button>
      </div>
    </section>
  );
}
