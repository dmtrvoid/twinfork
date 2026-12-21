// What of the branch is no item: tests, comments, types, the tools' files — they cannot change what the app does, so nobody is
// asked about them. One folded line with their count, so the items and the basket are the whole branch; a test taken away or
// red is said outside of it.
import { Check, ChevronDown, ChevronRight, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { isCriticalTest } from "../../../../basetests/types.js";
import type { MapEdit } from "../../../../branchmap/types.js";
import type { Entry } from "../../../../compare/list.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { useCompare } from "../model";
import { split } from "../review/state";
import { FileOpenButton } from "./FileOpen";

interface BasketFile {
  path: string;
  lines: number;
}

/** The basket's files with their changed lines, both sides. */
export function basketFiles(edits: readonly MapEdit[]): BasketFile[] {
  const out = new Map<string, number>();
  for (const e of edits) {
    if (e.tier !== "basket") continue;
    for (const p of e.parts)
      out.set(
        p.file,
        (out.get(p.file) ?? 0) +
          Math.max(0, p.end - p.start + 1) +
          Math.max(0, p.oldEnd - p.oldStart + 1),
      );
  }
  return [...out].map(([path, lines]) => ({ path, lines }));
}

export function Basket() {
  const { state, actions } = useCompare();
  const [open, setOpen] = useState(false);
  const files = basketFiles(state.branchmap?.edits ?? []);
  // The critical ones ask for a decision: they are items of the list.
  const tests = state.entries.flatMap((e) => (e.kind === "test" && !isCriticalTest(e) ? [e] : []));
  const said = new Set(
    state.entries.flatMap((e: Entry) =>
      e.kind === "test" && e.change === "deleted" ? [e.file] : [],
    ),
  );
  const gone = (state.branchmap?.unshown ?? []).filter(
    (f) => f.kind === "test" && f.gone && !said.has(f.path),
  );
  if (!files.length && !tests.length) return null;
  const lines = files.reduce((n, f) => n + f.lines, 0);
  return (
    <section data-testid="basket" data-files={files.length} className="mt-2 border-t px-1 pt-1.75">
      {files.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          data-testid="basket-toggle"
          onClick={() => setOpen(!open)}
          className="flex w-full cursor-pointer items-start gap-1 bg-transparent p-0 text-left text-meta text-muted-foreground"
        >
          {open ? (
            <ChevronDown aria-hidden className="mt-0.5 size-3 shrink-0" />
          ) : (
            <ChevronRight aria-hidden className="mt-0.5 size-3 shrink-0" />
          )}
          <span className="min-w-0">
            <b className="font-medium text-foreground">{EDIT_WORDS.basket}</b>
            {" · "}
            {EDIT_WORDS.basketWhy(files.length, lines)}
          </span>
        </button>
      )}
      {gone.length > 0 && <Warning>{EDIT_WORDS.testGone(gone.length)}</Warning>}
      {tests.map((e) => (
        <Warning
          key={e.uid}
          quiet={e.change === "fixed"}
          onOpen={() => actions.openTestCard(state.testCard === e.uid ? null : e.uid)}
        >
          {(e.change === "fixed" ? EDIT_WORDS.testFixed : EDIT_WORDS.testRed)(split(e.file).name)}
        </Warning>
      ))}
      {open && (
        <ul className="m-0 mt-1 flex list-none flex-col gap-px p-0 pl-4">
          {files.map((f) => {
            const { dir, name } = split(f.path);
            return (
              <li key={f.path}>
                <FileOpenButton path={f.path} className="w-full">
                  <span className="min-w-0 flex-1 truncate font-mono text-caption" title={f.path}>
                    <span className="text-muted-foreground">{dir}</span>
                    {name}
                  </span>
                  <span className="shrink-0 text-caption text-muted-foreground tabular-nums">
                    {f.lines}
                  </span>
                </FileOpenButton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** What the basket must not hide; `quiet` — good news, nothing to look into. */
function Warning({
  children,
  onOpen,
  quiet = false,
}: {
  children: string;
  onOpen?: () => void;
  quiet?: boolean;
}) {
  const Icon = quiet ? Check : TriangleAlert;
  const words = (
    <>
      <Icon aria-hidden className="mt-px size-3 shrink-0" />
      <span>{children}</span>
    </>
  );
  const look = cn(
    "mt-1 flex items-start gap-1 text-meta",
    quiet ? "text-muted-foreground" : "text-kind-changed-ink",
  );
  return onOpen ? (
    <button
      type="button"
      data-testid="basket-warning"
      onClick={onOpen}
      className={cn(
        look,
        "w-full cursor-pointer bg-transparent p-0 text-left underline decoration-border underline-offset-3",
      )}
    >
      {words}
    </button>
  ) : (
    <p data-testid="basket-warning" className={cn(look, "mb-0")}>
      {words}
    </p>
  );
}
