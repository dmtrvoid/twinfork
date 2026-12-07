// A file of «Off the page» opens in the strip over the canvas. The part of its
// row that names it — the name and «+2 −2» — is one button (a click, Enter on the focus), with the file's path as its name for a
// screen reader; the row draws itself selected while its file is the open one.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useCompare } from "../model";

/** Whether `path` is the file open in the strip, and the way to open it. */
export function useOpenFile(path: string): { open: boolean; show: () => void } {
  const { state, actions } = useCompare();
  return { open: state.openFile === path, show: () => actions.openFile(path) };
}

/** What a row of an open file adds to its classes: the selected look. */
export const OPEN_ROW = "ring-1 ring-ring ring-inset";

/** The name and the change of a file as the one button that opens it. */
export function FileOpenButton({
  path,
  className,
  children,
}: {
  path: string;
  className?: string;
  children: ReactNode;
}) {
  const { open, show } = useOpenFile(path);
  return (
    <button
      type="button"
      aria-label={`Open ${path}`}
      aria-pressed={open}
      // Not «…:<path>»: chapters and the accuracy harness find a file's row by a test id ending with its path.
      data-testid="open-file"
      data-file={path}
      onClick={show}
      className={cn(
        "flex min-w-0 cursor-pointer items-center gap-2 rounded-sm text-left outline-none focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      {children}
    </button>
  );
}
