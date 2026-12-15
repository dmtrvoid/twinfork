// «CODE · N lines no item shows» in «Decide» — a file an item showed
// has changed lines none of them shows (branchmap/unshown.ts), so ONE card for the file: its rows of lines with their `−` / `+`
// lines, what the open pages did not say of them, «Open /?page= in both» when they read an address parameter, «✓ Looked,
// accept», «✎ Comment». Until it is decided there is no «ready to merge». Which files, how many lines — review/unshown-rows.ts.

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Unshown } from "../../../../review/types.js";
import { fileUid } from "../../../../review/uid.js";
import type { UnshownFile } from "../../../../review/unshown-rows.js";
import { addressOf, linesWord, UNSHOWN } from "../../../../text/unshown-words.js";
import { addressAsk } from "../address-ask";
import { useCompare } from "../model";
import { CardComposer } from "../review/Composer";
import { CommentButton } from "../review/ItemActions";
import { useReviewView } from "../review/state";
import { useUnshown } from "../review/unshown-view";
import { FileOpenButton, OPEN_ROW, useOpenFile } from "./FileOpen";
import { LookedButton } from "./LookFiles";
import { CARD } from "./RowParts";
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

function Card({ file }: { file: UnshownFile }) {
  const { actions } = useCompare();
  const view = useReviewView();
  const { open } = useOpenFile(file.path);
  const param = paramOf(file.rows);
  const where = whereOf(file.rows);
  return (
    <div
      data-testid={`file:${file.path}`}
      data-group="unshown"
      data-lines={file.lines}
      data-state={file.accepted ? "accepted" : "open"}
      className={cn(
        CARD,
        "ring-1 ring-kind-changed/45 ring-inset",
        file.accepted && "opacity-62",
        open && OPEN_ROW,
      )}
    >
      <FileOpenButton path={file.path} className="w-full">
        {/* The whole path («src/lib/paginate.js · lines 4–5»): two files of one name differ by it. */}
        <span className="min-w-0 flex-1 font-mono text-ui font-medium break-all" title={file.path}>
          {file.path}
        </span>
        {where && <span className="shrink-0 text-meta text-muted-foreground">· {where}</span>}
      </FileOpenButton>
      {file.rows.map((r) => (
        <Row key={r.line} row={r} labelled={file.rows.length > 1} path={file.path} />
      ))}
      <p className="mt-1.5 text-meta text-muted-foreground" data-testid="unshown-why">
        {UNSHOWN.why(file.lines, param, readsOf(file.rows), partlyOf(file.rows))}
      </p>
      {param && !file.accepted && (
        <div className="mt-1.5 flex">
          <OpenParam param={param} />
        </div>
      )}
      <LookedButton files={[file]} view={view} primary>
        <CommentButton
          item={fileUid(file.path)}
          onClick={() => actions.comment(fileUid(file.path))}
        />
      </LookedButton>
      <CardComposer id={fileUid(file.path)} />
    </div>
  );
}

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

/** The section in «Decide»; nothing — no file has lines no item shows. */
export function UnshownBlock() {
  const files = useUnshown();
  if (!files.length) return null;
  const lines = files.reduce((n, f) => n + f.lines, 0);
  const waiting = files.some((f) => !f.accepted);
  return (
    <section
      data-testid="section:unshown"
      data-state={waiting ? "open" : "accepted"}
      data-open={files.filter((f) => !f.accepted).length}
      className="px-1 pt-2.5"
    >
      <div className="pb-1 text-caption text-muted-foreground uppercase">
        {UNSHOWN.section(lines)}
      </div>
      <div className="flex flex-col gap-1.25">
        {files.map((f) => (
          <Card key={f.path} file={f} />
        ))}
      </div>
    </section>
  );
}
