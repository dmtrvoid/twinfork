// The files a person has to look at. Nothing differs on the page, and the lines of the
// file say the comparison could not have seen the edit, or that it shows after an action. They hold the merge until the
// state is opened or the person accepts: one block for each, the file with where the edit is and «✓ Looked, accept».
// And a file on a page compared in part.
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { byEdit } from "../../../../branchmap/edit-shape.js";
import type { MapFile } from "../../../../branchmap/types.js";
import { partPagesOf } from "../../../../review/counting.js";
import { fileUid } from "../../../../review/uid.js";
import { FILE_CARD, QUIET } from "../../../../text/review-words.js";
import { decides } from "../fresh-press";
import { ACTS, ActionError, useSay } from "../review/ItemActions";
import { markIn, type ReviewView } from "../review/state";
import { FileOpenButton, OPEN_ROW, useOpenFile } from "./FileOpen";
import { Delta } from "./Origin";
import { FileName, SameEdit } from "./QuietFiles";
import { CARD } from "./RowParts";
import { BeyondRows } from "./UnshownRow";

type Kind = "cannot-see" | "after-action" | "in-part";

const touchesOf = (f: MapFile) => (f.at.group === "behind-action" ? f.at.touches : undefined);

/** The pages compared in part these files are on, each once. */
const partPages = (files: readonly MapFile[]): number =>
  new Set(files.flatMap((f) => partPagesOf(f.at))).size;

/** The block's head: what it says of its files, and what to do. */
function wordsOf(
  kind: Kind,
  files: readonly MapFile[],
  noisy?: (file: MapFile) => boolean,
): { title: string; todo: string } {
  if (kind === "in-part")
    return { title: QUIET.inPart.title(partPages(files)), todo: QUIET.inPart.todo };
  return kind === "cannot-see"
    ? { title: QUIET.cannotSee.title, todo: cannotSeeWhy(files, noisy) }
    : { title: QUIET.afterAction.title, todo: QUIET.afterAction.todo };
}

/**
 * Why the comparison cannot see these, each reason once, then what to do. `noisy`: a file whose page has a value base says
 * differently on every open: that value may be its edit, and the page cannot tell. So only an edit that can
 * be such a value: a change of styles says nothing of a random text. It goes beside the reason, not in its place.
 */
function cannotSeeWhy(files: readonly MapFile[], noisy?: (file: MapFile) => boolean): string {
  const why = QUIET.cannotSee.why;
  const reasons = new Set(
    files.flatMap((f) => {
      const t = touchesOf(f);
      if (t !== "masked" && t !== "style" && t !== "code") return [];
      return t !== "style" && noisy?.(f) ? [why[t], QUIET.cannotSee.noise] : [why[t]];
    }),
  );
  return [...reasons, QUIET.cannotSee.todo].join(" ");
}

/** «✓ Looked, accept» and, said, «Undo accept»: on one file, or on all of one edit in many files. */
function useLooked(files: readonly Pick<MapFile, "path">[], view: ReviewView | null) {
  const { say, busy, error, accepts, held } = useSay();
  const accepted = files.every((f) => markIn(view, fileUid(f.path)).verdict === "accepted");
  const toggle = async () => {
    for (const f of files) {
      const id = fileUid(f.path);
      const has = markIn(view, id).verdict === "accepted";
      if (has === accepted && !(await say(id, { type: accepted ? "unaccept" : "accept" }))) return;
    }
  };
  return { accepted, toggle, busy, error, accepts, held };
}

export function LookedButton({
  files,
  view,
  primary = false,
  children,
}: {
  files: readonly Pick<MapFile, "path">[];
  view: ReviewView | null;
  /** The button is the main one while nothing is decided: the card holds the merge. */
  primary?: boolean;
  /** What goes beside the button in its row (a card's «✎ Comment»). */
  children?: ReactNode;
}) {
  const { accepted, toggle, busy, error, accepts, held } = useLooked(files, view);
  if (!view) return null;
  return (
    <>
      <div className={ACTS}>
        <Button
          variant={accepted ? "soft" : primary ? "pri" : "ghost"}
          size="22"
          disabled={busy || (!accepted && !accepts)}
          title={accepted ? undefined : held}
          className={cn(!(primary && !accepted) && "ring-1 ring-border ring-inset")}
          {...decides(
            `${accepted ? "unaccept" : "accept"}:files:${files.map((f) => f.path).join(",")}`,
          )}
          onClick={() => void toggle()}
        >
          {accepted ? FILE_CARD.undoAccept : QUIET.looked}
        </Button>
        {children}
      </div>
      <ActionError error={error} />
    </>
  );
}

function LookCard({ file, kind, view }: { file: MapFile; kind: Kind; view: ReviewView | null }) {
  const id = fileUid(file.path);
  const { open } = useOpenFile(file.path);
  const at = file.at;
  const where =
    at.group === "behind-action"
      ? QUIET.where(at.lines, at.change, at.touches === "text" ? at.hint : null)
      : null;
  return (
    <div
      data-testid={`file:${file.path}`}
      data-group={kind}
      data-open={open}
      className={cn(
        CARD,
        markIn(view, id).verdict === "accepted" && "opacity-62",
        open && OPEN_ROW,
      )}
    >
      {/* The line of where the edit stands is part of the button: a click on it opened nothing. */}
      <FileOpenButton path={file.path} className="w-full flex-col items-stretch gap-0.5">
        <span className="flex w-full items-center gap-2">
          <FileName path={file.path} />
          <span className="flex-1" />
          <Delta file={file} />
        </span>
        {where && (
          <span className="block truncate text-meta text-muted-foreground" title={where}>
            {where}
          </span>
        )}
      </FileOpenButton>
      <BeyondRows file={file} />
      <LookedButton files={[file]} view={view} />
    </div>
  );
}

export function LookFiles({
  files,
  kind,
  view,
  cardOf,
  noisy,
}: {
  files: MapFile[];
  kind: Kind;
  view: ReviewView | null;
  /** A card of its own for a file that has a better way than a look; null — the plain one. */
  cardOf?: (file: MapFile) => ReactNode;
  /** The file's page has a value base says differently on every open. */
  noisy?: (file: MapFile) => boolean;
}) {
  if (!files.length) return null;
  const waiting = files.some((f) => markIn(view, fileUid(f.path)).verdict !== "accepted");
  const { same, other } = byEdit(files);
  const words = wordsOf(kind, files, noisy);
  return (
    <div className="flex flex-col gap-1.25 py-1" data-testid={kind} data-files={files.length}>
      <div className="px-1">
        <p className={cn("text-ui font-medium", waiting && "text-kind-changed-ink")}>
          {words.title}
        </p>
        <p className="text-meta text-muted-foreground">{words.todo}</p>
      </div>
      {same.map((g) => (
        <div key={g[0]?.edit?.key} className={CARD}>
          <SameEdit files={g} flush />
          <LookedButton files={g} view={view} />
        </div>
      ))}
      {other.map((f) => cardOf?.(f) || <LookCard key={f.path} file={f} kind={kind} view={view} />)}
    </div>
  );
}
