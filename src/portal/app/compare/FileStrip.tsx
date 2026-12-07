// A branch file
// of «Off the page» opens its lines in the strip over the canvas — the strip of «Refactoring» (CodePanel.tsx), base on the left
// and the branch on the right, from git (`src/review/code.ts`), never from a page. The head names the file, where it stands in the
// panel, its change and the lines it touches; J / K go to the next file of the panel's list (keys.ts), Esc closes. The open file
// is the screen's one subject: the panel draws its row selected and the comment box speaks about it (`state.openFile`).
import { useEffect, useState } from "react";
import type { CodeFile, CodeLine } from "../../../review/code.js";
import { FILE_STRIP } from "../../../text/review-words.js";
import { Hunk } from "./CodePanel";
import { drop, escTop, raise } from "./esc-order";
import { useCompare } from "./model";
import { fileGroupOf } from "./panel/off-page-files";

/** The first and last line the hunks touch, on the branch's side (the base's, for a file the branch deleted). */
function lineSpan(hunks: readonly (readonly CodeLine[])[]): [number, number] | null {
  let from = Number.POSITIVE_INFINITY;
  let to = 0;
  for (const h of hunks)
    for (const l of h) {
      const n = l.branch ?? l.base;
      if (n === null) continue;
      from = Math.min(from, n);
      to = Math.max(to, n);
    }
  return to === 0 ? null : [from, to];
}

export function FileStrip() {
  const { state, actions } = useCompare();
  const path = state.openFile;
  const [file, setFile] = useState<CodeFile | null | undefined>(undefined);

  useEffect(() => {
    if (path === null) return;
    let live = true;
    setFile(undefined);
    void actions
      .codeOf([path])
      .then((f) => live && setFile(f[0] ?? null))
      .catch(() => live && setFile(null));
    return () => {
      live = false;
    };
  }, [path, actions]);

  useEffect(() => {
    if (path === null) return;
    raise("code");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || escTop() !== "code") return;
      e.preventDefault();
      actions.openFile(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      drop("code");
    };
  }, [path, actions]);

  if (path === null) return null;
  const span = file ? lineSpan(file.hunks) : null;
  const group = fileGroupOf(state, path);
  // A file no item stands for: its lines say what the edit is, not what the screen shows.
  const noItem = group === "quiet" || group === "after-action";
  return (
    <section
      data-testid="file-strip"
      data-path={path}
      // A section, not a dialog: a dialog's keys are its own, and J / K, Z are the screen's here (as CodePanel).
      aria-label={FILE_STRIP.name}
      className="absolute inset-x-1 top-[52%] bottom-1 z-20 flex min-h-0 flex-col overflow-hidden rounded-lg border bg-background shadow-lg"
    >
      <div className="flex shrink-0 items-baseline gap-2 border-b px-3 py-1.5 text-meta text-muted-foreground">
        <span className="font-mono text-ui font-semibold text-foreground" title={path}>
          {path.slice(path.lastIndexOf("/") + 1)}
        </span>
        <span>{FILE_STRIP.group[group]}</span>
        {file && (
          <>
            <span className="font-mono">
              <span className="text-kind-added-ink">+{file.added}</span>{" "}
              <span className="text-kind-removed-ink">−{file.removed}</span>
            </span>
            <span>{FILE_STRIP.changes(file.hunks.length)}</span>
            {span && <span>{FILE_STRIP.lines(span[0], span[1])}</span>}
          </>
        )}
        <span className="ml-auto" />
        <button
          type="button"
          data-testid="file-strip-close"
          className="cursor-pointer"
          onClick={() => actions.openFile(null)}
        >
          {FILE_STRIP.close}
        </button>
        <span aria-hidden>·</span>
        <span>{FILE_STRIP.next}</span>
      </div>
      {noItem && (
        <p
          data-testid="file-strip-no-item"
          className="shrink-0 border-b bg-kind-changed-soft px-3 py-1.5 text-meta text-kind-changed-ink"
        >
          {FILE_STRIP.noItem}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-auto" data-testid="file-strip-body">
        {!file ? (
          <p className="p-3 text-meta text-muted-foreground">
            {file === undefined ? FILE_STRIP.reading : FILE_STRIP.noLines}
          </p>
        ) : file.hunks.length === 0 ? (
          <p className="p-3 text-meta text-muted-foreground">{FILE_STRIP.noLines}</p>
        ) : (
          <>
            <div className="sticky top-0 z-1 grid grid-cols-2 border-b bg-background text-caption text-muted-foreground">
              <span className="border-r px-2 py-0.5">● base</span>
              <span className="px-2 py-0.5">● branch</span>
            </div>
            {file.hunks.map((h) => (
              <div
                key={`${file.path}:${h[0]?.base ?? 0}:${h[0]?.branch ?? 0}`}
                className="border-b"
              >
                <Hunk lines={h} unified={false} wrap />
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
