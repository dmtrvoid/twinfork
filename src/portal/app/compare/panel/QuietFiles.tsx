// Code changes with no visible effect: the branch's files that wait for nothing — no item, no mark, no place in the count. They are one quiet block: how many
// files, how many pages compared; open, the files — one line for an edit made the same way in many files («Same edit in N
// files», `MapFile.edit`), the rest one row each. Such a file is one whose
// lines touch nothing (comments, whitespace, the order of imports, types); the block says what was compared, not that
// the screen is the same. A file the comparison could not have seen is not here (LookFiles.tsx).
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { byEdit } from "../../../../branchmap/edit-shape.js";
import type { MapFile } from "../../../../branchmap/types.js";
import { QUIET } from "../../../../text/review-words.js";
import { split } from "../review/state";
import { FileOpenButton, OPEN_ROW, useOpenFile } from "./FileOpen";
import { Delta } from "./Origin";

const FOLD = "size-2.75 shrink-0 text-muted-foreground";

export function FileName({ path }: { path: string }) {
  const { dir, name } = split(path);
  return (
    <span className="min-w-0 truncate font-mono text-caption" title={path}>
      <span className="text-muted-foreground">{dir}</span>
      <span className="font-medium">{name}</span>
    </span>
  );
}

/** «− from "../../lib/money.js"» / «+ from "@budget/lib/money.js"»: one changed line, around the change. */
function EditLine({ sign, text }: { sign: "−" | "+"; text: string }) {
  return (
    <div
      className={
        sign === "−"
          ? "truncate rounded-sm bg-danger/10 px-1.5 font-mono text-caption"
          : "truncate rounded-sm bg-state-done/12 px-1.5 font-mono text-caption"
      }
      title={text}
    >
      <span className="text-muted-foreground">{sign} </span>
      {text}
    </div>
  );
}

/** `flush`: the first thing of a card, no line above it. */
export function SameEdit({ files, flush }: { files: MapFile[]; flush?: boolean }) {
  const [open, setOpen] = useState(false);
  const edit = files[0]?.edit;
  if (!edit) return null;
  const folders = new Map<string, number>();
  for (const f of files) {
    const dir = split(f.path).dir || "./";
    folders.set(dir, (folders.get(dir) ?? 0) + 1);
  }
  const added = files.reduce((n, f) => n + f.added, 0);
  const removed = files.reduce((n, f) => n + f.removed, 0);
  return (
    <div
      className={flush ? undefined : "mt-1.5 border-border border-t pt-1.25"}
      data-testid="same-edit"
      data-files={files.length}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-start gap-1.5 text-left"
      >
        {open ? (
          <ChevronDown className={`${FOLD} mt-0.5`} />
        ) : (
          <ChevronRight className={`${FOLD} mt-0.5`} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-ui font-medium">{QUIET.sameEdit(files.length)}</span>
          {!open && (
            <span className="block truncate font-mono text-caption text-muted-foreground">
              {edit.minus} → {edit.plus}
            </span>
          )}
        </span>
        <span className="shrink-0 font-mono text-caption text-muted-foreground">
          +{added} −{removed}
        </span>
      </button>
      {open && (
        <div className="mt-1 pl-4">
          <div className="grid gap-0.5">
            <EditLine sign="−" text={edit.minus} />
            <EditLine sign="+" text={edit.plus} />
          </div>
          <div className="mt-1.25 flex flex-wrap gap-1">
            {[...folders].map(([dir, n]) => (
              <span
                key={dir}
                className="inline-flex h-4.5 items-center rounded-full px-2 font-mono text-caption text-muted-foreground ring-1 ring-border ring-inset"
              >
                {dir} {n}
              </span>
            ))}
          </div>
          {/* The files themselves: the lines of each are one click away, as for any file of the panel. */}
          <div className="mt-1">
            {files.map((f) => (
              <QuietFile key={f.path} file={f} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** A file of the block: its name and change are the button that opens its lines in the strip. */
function QuietFile({ file }: { file: MapFile }) {
  const { open } = useOpenFile(file.path);
  return (
    <div
      className={cn("flex min-h-6 items-center rounded-sm px-0.5", open && OPEN_ROW)}
      data-testid={`quiet-file:${file.path}`}
      data-open={open}
    >
      <FileOpenButton path={file.path} className="w-full">
        <span className="min-w-0 flex-1">
          <FileName path={file.path} />
        </span>
        <Delta file={file} />
      </FileOpenButton>
    </div>
  );
}

function QuietRow({ file }: { file: MapFile }) {
  const { open } = useOpenFile(file.path);
  return (
    <div
      className={cn("mt-1.5 border-border border-t pt-1.25", open && OPEN_ROW)}
      data-testid={`quiet:${file.path}`}
      data-open={open}
    >
      <FileOpenButton path={file.path} className="w-full">
        <span className="min-w-0 flex-1">
          <FileName path={file.path} />
        </span>
        <Delta file={file} />
      </FileOpenButton>
    </div>
  );
}

/** The quiet block. The pages it names are the quiet files' own: a visited page with nothing differing there. */
export function QuietFiles({ files }: { files: MapFile[] }) {
  const [open, setOpen] = useState(true);
  if (!files.length) return null;
  const pages = new Set(files.flatMap((f) => (f.at.group === "behind-action" ? f.at.on : []))).size;
  const { same, other } = byEdit(files);
  return (
    <div
      className="rounded-lg bg-sunk px-2.5 py-2"
      data-testid="quiet-files"
      data-files={files.length}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-start gap-2 text-left"
      >
        <span className="grid size-4.5 shrink-0 place-items-center rounded-sm bg-background font-mono text-caption font-semibold text-muted-foreground ring-1 ring-border ring-inset">
          ‹›
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-ui font-medium">{QUIET.title}</span>
          <span className="block text-meta text-muted-foreground">
            {QUIET.sub(files.length, pages)}
          </span>
        </span>
        {open ? (
          <ChevronDown className={`${FOLD} mt-0.5`} />
        ) : (
          <ChevronRight className={`${FOLD} mt-0.5`} />
        )}
      </button>
      {open && (
        <>
          {same.map((g) => (
            <SameEdit key={g[0]?.edit?.key} files={g} />
          ))}
          {same.length > 0 && other.length > 0 && (
            <p className="mt-2 text-meta text-muted-foreground">{QUIET.otherEdits(other.length)}</p>
          )}
          {other.map((f) => (
            <QuietRow key={f.path} file={f} />
          ))}
        </>
      )}
    </div>
  );
}
