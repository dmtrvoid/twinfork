// A file whose changed lines no item shows, as the merge dialog names it (branchmap/unshown.ts): its rows of lines with their
// `−` / `+` lines, what the open pages did not say of them, «Open /?page= in both» when they read an address parameter. Which files,
// how many lines — review/unshown-rows.ts. The panel has no card of a file: what holds the merge is an edit.
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Unshown } from "../../../../review/types.js";
import type { UnshownFile } from "../../../../review/unshown-rows.js";
import { addressOf, linesWord, UNSHOWN } from "../../../../text/unshown-words.js";
import { addressAsk } from "../address-ask";
import { useCompare } from "../model";
import { Row } from "./UnshownRow";

/** «Open /?page= in both»: the address of the page on the screen with the parameter the lines read; the cursor waits at its end. */
export function OpenParam({
  param,
  className,
  onOpened,
}: {
  param: string;
  className?: string;
  onOpened?: () => void;
}) {
  const { state, actions } = useCompare();
  const address = addressOf(state.path, param);
  return (
    <Button
      variant="soft"
      size="22"
      className={cn("max-w-full", className)}
      data-testid="unshown-open"
      data-address={address}
      onClick={() => {
        onOpened?.();
        actions.open(address);
        addressAsk.ask(address);
      }}
    >
      <span className="truncate">{UNSHOWN.open(address)}</span>
    </Button>
  );
}

/** The parameter a file's rows read: the first row that names one. */
export const paramOf = (rows: readonly Unshown[]): string | undefined =>
  rows.find((r) => r.param)?.param;

/** The field a file's rows took out of an answer that the web code still reads — the first row that names one. */
const readsOf = (rows: readonly Unshown[]) => rows.find((r) => r.reads)?.reads;
/** What of a stylesheet's lines no item says, when an item's colour came from them (`Unshown.partly`). */
const partlyOf = (rows: readonly Unshown[]) => rows.find((r) => r.partly)?.partly;

/** The title of a file's card: its rows' lines when it has one, else the file alone. */
const whereOf = (rows: readonly Unshown[]): string | null =>
  rows.length === 1 && rows[0] ? linesWord(rows[0].line, rows[0].end) : null;

/**
 * The merge dialog's name for a file not decided (with «Open /?page= in both»):
 * «Not checked — no item shows this line», the file and its lines, the `−` / `+` lines, and the way to try the address.
 */
export function MergeUnshown({ file }: { file: UnshownFile }) {
  // Rows the screen cannot prove say why above themselves (`Row`); «Not checked» is for the others.
  const beyond = file.rows.every((r) => r.beyond);
  const { actions } = useCompare();
  const param = paramOf(file.rows);
  const where = whereOf(file.rows);
  return (
    <li
      data-testid={`merge-unshown:${file.path}`}
      data-lines={file.lines}
      // One line of the merge dialog is one decision; a file is one.
      data-decision
      className="my-1 rounded-lg border border-kind-changed/35 bg-kind-changed-soft px-2.5 py-2"
    >
      {!beyond && (
        <div className="font-semibold text-kind-changed-ink">{UNSHOWN.notChecked(file.lines)}</div>
      )}
      <div className="mt-1 font-mono text-meta break-all text-foreground">
        {where ? UNSHOWN.title(file.path, where) : file.path}
      </div>
      {file.rows.map((r) => (
        <Row key={r.line} row={r} labelled={file.rows.length > 1} path={file.path} />
      ))}
      <p className="mt-1.5 text-meta text-muted-foreground">
        {UNSHOWN.why(file.lines, param, readsOf(file.rows), partlyOf(file.rows))}
      </p>
      {param && (
        <div className="mt-1.5 flex">
          <OpenParam param={param} onOpened={() => actions.setSheet(null)} />
        </div>
      )}
    </li>
  );
}
