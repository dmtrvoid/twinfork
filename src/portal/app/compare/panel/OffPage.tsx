// «Off the page» (`OffPageSection`): the entries no page shows, then the branch's files (they used to be the «Branch»
// tab), with the pages nobody opened at the right of its head. The files: not seen yet
// (open the page, or accept by hand), backend and database files (judged by the API, schema and
// data items that point to them), and files no page or item leads to (a folded group, accept all). Files that gave items
// are not here: they show under their items. A component loaded on the page in front but not drawn there, when the
// page links to another state of itself or has tabs, says so and leads there,
// in the block of the edits behind an action.
// Files loaded on a compared page with nothing differing there wait
// for a look by what their lines touch (LookFiles.tsx). Those
// whose lines touch nothing are the quiet block (QuietFiles.tsx), no card — only when those pages have no item (else they are checked with the
// page's items and not here); the files no compared page
// showed — not seen, not drawn, linked to nothing — are one framed block «N files not checked yet», past three of them
// its pages first and the cards folded.
import { ChevronDown, ChevronRight, Info } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { KindTile } from "@/components/work";
import { cn } from "@/lib/utils";
import { elsewhereOf, type StateWay } from "../../../../branchmap/templates.js";
import type { BranchMap, MapFile } from "../../../../branchmap/types.js";
import type { Entry } from "../../../../compare/list.js";
import { pickedEntry } from "../../../../compare/rows.js";
import { pageName } from "../../../../data/head.js";
import { blindAccept, isBlind } from "../../../../review/by-eye.js";
import { fileWait } from "../../../../review/counting.js";
import { placeWords } from "../../../../review/place-words.js";
import type { SayInput } from "../../../../review/types.js";
import { fileUid, TEST_UID_PREFIX } from "../../../../review/uid.js";
import { pathname, readableAddress, readableAddresses } from "../../../../text/address.js";
import { CUT_WORD, cutRowsWord } from "../../../../text/data-words.js";
import { GROUP } from "../../../../text/group-words.js";
import { plural } from "../../../../text/labels.js";
import {
  FILE_CARD,
  FILE_STRIP,
  OFF_PAGE_NOTE,
  pagesWord,
  QUIET,
  UNSHOWN_FILES,
} from "../../../../text/review-words.js";
import { FoldSection } from "../../shell/FoldSection";
import { folds, sectionKey } from "../../shell/folds";
import { decides } from "../fresh-press";
import { ItemTile } from "../ItemTile";
import { fileOpened, useCompare } from "../model";
import { AcceptMark } from "../review/AcceptMark";
import { ACTS, ActionError, useGroupSay, useSay } from "../review/ItemActions";
import { StateMark } from "../review/marks";
import {
  cardAddresses,
  markIn,
  nextServed,
  openFiles,
  type ReviewView,
  requestsLine,
  seenByLine,
  seenByRoute,
  servedLine,
  split,
  unseenFiles,
  useDecision,
  useReviewView,
  useUnviewedRoutes,
  wayToOpen,
} from "../review/state";
import { FileOpenButton, OPEN_ROW, useOpenFile } from "./FileOpen";
import { EntryCard } from "./ItemCard";
import { LookedButton, LookFiles } from "./LookFiles";
import { Delta } from "./Origin";
import { offPageGroups } from "./off-page-files";
import { useRefactoring } from "./Refactoring";
import type { CardMode } from "./RowParts";
import { CARD } from "./RowParts";
import { usePanelRows } from "./rows";
import { BeyondRows } from "./UnshownRow";

/** «…/proj-website-redesign/stats»: the tail of a long address. */
function shorten(path: string): string {
  if (path.length <= 24) return path;
  // A query tells pages of one path apart (a diagram page's «/view.html?graph=<base64>»): said by what it holds.
  if (path.includes("?")) return readableAddress(path);
  const tail = path.split("/").filter(Boolean).slice(-2).join("/");
  return `…/${tail}`;
}

/** A chip's «…/proj-mobile»: the last segment is what tells the addresses of one route apart. */
function chip(path: string): string {
  const segs = path.split("/").filter(Boolean);
  return segs.length > 1 ? `…/${segs.at(-1)}` : path;
}

function FileName({ path, className }: { path: string; className?: string }) {
  const { dir, name } = split(path);
  return (
    <span className={cn("min-w-0 truncate font-mono text-caption", className)} title={path}>
      <span className="text-muted-foreground">{dir}</span>
      <span className="font-medium">{name}</span>
    </span>
  );
}

/** Why a file has not been seen. `go` — opens an address (the rest of a server module's pages). */
function Why({ file, go }: { file: MapFile; go?: (path: string) => void }) {
  const { state } = useCompare();
  const at = file.at;
  // The edit is in handlers no page opens by address — the requests to send, how many done.
  if (at.group === "unseen" && at.requests) {
    return (
      <p className="mt-1 text-meta" data-testid="requests">
        {requestsLine(at.requests)}
      </p>
    );
  }
  // A module the handlers of a server's pages use — how many are open.
  if (at.group === "unseen" && at.served) {
    const next = nextServed(at, state.links);
    return (
      <p className="mt-1 text-meta" data-testid="served">
        {servedLine(at.served, file.entries.length > 0)}
        {" · "}
        {next && go ? (
          <button
            type="button"
            title={next}
            data-address={next}
            data-testid={`address:${next}`}
            className="cursor-pointer underline decoration-border underline-offset-3"
            onClick={() => go(next)}
          >
            {OFF_PAGE_NOTE.openRest(at.served.open.length)}
          </button>
        ) : (
          <span className="font-mono">{OFF_PAGE_NOTE.nextRoute(at.template ?? "")}</span>
        )}
      </p>
    );
  }
  if (at.group === "unseen") {
    return (
      <p className="mt-1 text-meta">
        {at.template ? (
          <>
            {file.status === "added" ? "New page. " : ""}
            <span className="text-muted-foreground">URL pattern — </span>
            <span className="font-mono">{at.template}</span>
          </>
        ) : (
          "No opened page loaded it."
        )}
      </p>
    );
  }
  // Drawn only on hover — what to do, not where it loaded.
  if (at.group !== "behind-action" || !at.passing) return null;
  const [shows, then] = FILE_CARD.onHover;
  return (
    <p className="mt-1 text-meta">
      <b className="font-medium">{shows}</b>
      {then}
    </p>
  );
}

/** The app of the pair a file is code of, when the screen shows another one; null — the screen's, or none. */
function otherApp(
  file: Pick<MapFile, "service">,
  screen: string | null,
  apps: readonly string[],
): string | null {
  const s = file.service;
  return s && screen && s !== screen && apps.includes(s) ? s : null;
}

/** A component drawn only in passing states (a hover). */
const isPassing = (file: MapFile): boolean =>
  file.at.group === "behind-action" && file.at.passing === true;

/** A module of a server's pages, some of them open — the person looked at the rest. */
const servedOf = (file: MapFile) => (file.at.group === "unseen" ? file.at.served : undefined);

/**
 * A file's verdict on its card: its mark, and «Accept without viewing» / «Undo accept» in one press. Its lines opened in the
 * strip (`seen`), the accept is a look — also of a file accepted without viewing before: it is there to accept again.
 */
type FileAccept = Extract<SayInput, { type: "accept" | "unaccept" }>;

function useBlindAccept(file: MapFile, view: ReviewView | null) {
  const { state } = useCompare();
  const { say, busy, error, can, accepts, held } = useSay();
  const id = fileUid(file.path);
  const mark = markIn(view, id);
  const seen = fileOpened(state, file.path);
  const accepted = mark.verdict === "accepted" && !(seen && isBlind(view?.byId.get(id)));
  const served = servedOf(file);
  const accept: FileAccept = served
    ? { type: "accept", note: OFF_PAGE_NOTE.lookedNote(served.open.length, served.routes.length) }
    : isPassing(file)
      ? { type: "accept", note: FILE_CARD.hoverNote }
      : acceptOfFile(seen);
  const toggle = () => void say(id, accepted ? { type: "unaccept" } : accept);
  return { id, mark, accept, accepted, seen, toggle, busy, error, can, accepts, held };
}

/** A person's accept of a file: a look once its lines were opened, else without viewing. */
const acceptOfFile = (seen: boolean): FileAccept => (seen ? { type: "accept" } : blindAccept());

function UnseenCard({ file, view }: { file: MapFile; view: ReviewView | null }) {
  const { state, actions } = useCompare();
  const {
    id,
    mark,
    accept: look,
    accepted,
    seen,
    toggle,
    busy,
    error,
    can,
    accepts,
    held,
  } = useBlindAccept(file, view);
  const { open: opened } = useOpenFile(file.path);
  // A server module's card leads to the next of its pages by its line, not by addresses of links.
  const served = servedOf(file);
  const where = served
    ? { open: [], named: [], fromLinks: false }
    : cardAddresses(file, state.links);
  const [open = null, ...more] = where.open;
  // An edit in handlers no page opens by address — its line names the requests to send, no address.
  const requests = file.at.group === "unseen" ? file.at.requests : undefined;
  // A row of requests to send leads by its line — and by «Open» too when a page of the file is still to open.
  const byAddress = !served && (!requests || (file.at.group === "unseen" && file.at.open !== null));
  // A file of another app of the pair opens its address in
  // that app — the screen's app switches to it. The panel stays open: a jump by a link from it is not a reason to
  // fold it.
  const app = otherApp(file, state.app, state.view?.apps.map((a) => a.service) ?? []);
  const go = (path: string) => (app ? actions.setApp(app, path) : actions.open(path));
  // «Accept without viewing»: next to «Open»; under the addresses when they came from links.
  const accept = view && can && (
    <Button
      variant={accepted ? "soft" : "ghost"}
      size="22"
      disabled={busy || (!accepted && !accepts)}
      title={accepted ? undefined : held}
      {...decides(`${accepted ? "unaccept" : "accept"}:file:${file.path}`)}
      onClick={toggle}
    >
      {accepted
        ? FILE_CARD.undoAccept
        : served
          ? OFF_PAGE_NOTE.lookedAccept
          : isPassing(file)
            ? FILE_CARD.acceptFile
            : seen
              ? QUIET.looked
              : FILE_CARD.acceptBlindButton}
    </Button>
  );
  return (
    <div
      data-testid={`file:${file.path}`}
      data-group="unseen"
      data-open={opened}
      className={cn(CARD, accepted && "opacity-62", opened && OPEN_ROW)}
    >
      <div className="flex items-center gap-2">
        <FileOpenButton path={file.path} className="flex-1">
          <FileName path={file.path} className="flex-1" />
          <Delta file={file} />
        </FileOpenButton>
        {view && (
          <AcceptMark
            id={id}
            mark={mark}
            label={file.path}
            accept={look}
            // A page that would show it stands on the card: it is opened first.
            shown={byAddress && open !== null}
            selected={false}
            onSelect={() => actions.openFile(file.path)}
          />
        )}
      </div>
      <Why file={file} go={go} />
      <BeyondRows file={file} />
      <div className={ACTS}>
        {file.at.group === "unseen" && byAddress && (
          <Button
            size="22"
            variant="pri"
            className="max-w-full"
            disabled={!open}
            title={open ?? undefined}
            data-address={open ?? undefined}
            data-testid={open ? `address:${open}` : undefined}
            onClick={() => open && go(open)}
          >
            <span className="truncate">
              {FILE_CARD.open}
              {open ? ` ${shorten(open)}` : ""}
              {open && app ? ` in ${app}` : ""}
            </span>
          </Button>
        )}
        {more.map((path) => (
          <Button
            key={path}
            variant="soft"
            size="22"
            className="max-w-full font-mono"
            title={path}
            data-address={path}
            data-testid={`address:${path}`}
            onClick={() => go(path)}
          >
            <span className="truncate">{chip(path)}</span>
          </Button>
        ))}
        {!where.fromLinks && accept}
      </div>
      {file.at.group === "unseen" && !open && byAddress && (
        <p className="mt-1 text-meta text-muted-foreground">{FILE_CARD.unknown}</p>
      )}
      {where.fromLinks && (
        <p
          className="mt-1 text-meta text-muted-foreground"
          data-from-links
          data-testid="from-links"
        >
          {FILE_CARD.fromLinks}
          {where.named.length ? `: ${where.named.join(", ")}.` : "."}
        </p>
      )}
      {where.fromLinks && accept && <div className="mt-1 flex">{accept}</div>}
      <ActionError error={error} />
    </div>
  );
}

/** What a way to another state says: the tab's label, the link's words (else its `?…`). */
const wayWord = (way: StateWay, at: string): string =>
  way.kind === "tab" ? way.label : way.text || way.path.slice(at.length);

/**
 * «Not on screen yet», which tab, «Open Website → Summary». A tab is pressed in both versions; several tabs — a button each, the person picks.
 */
function ElsewhereCard({
  file,
  view,
  there,
}: {
  file: MapFile;
  view: ReviewView | null;
  there: NonNullable<ReturnType<typeof elsewhereOf>>;
}) {
  const { state, actions } = useCompare();
  const { id, mark, accepted, seen, toggle, busy, error, can, accepts, held } = useBlindAccept(
    file,
    view,
  );
  const { open: opened } = useOpenFile(file.path);
  const at = pathname(state.path);
  const pages = pagesWord(there.template ?? at);
  const [one] = there.ways.length === 1 ? there.ways : [];
  const [before, after] = FILE_CARD.onTab(pages);
  /** A link opens its address; a tab is pressed on `page` in both versions. */
  const go = (way: StateWay, page: string) =>
    way.kind === "link" ? actions.open(page) : actions.openTab(id, page, way.label);
  // The walk to a tab stopped (not found in a version, a timeout): what the runner said, under the buttons.
  const run =
    state.run?.goal.kind === "entry" && state.run.goal.uid === id ? state.run.status : null;
  const name = pageName(state.path, state.seen);
  return (
    <div
      data-testid={`file:${file.path}`}
      data-group="unseen"
      data-open={opened}
      className={cn(CARD, accepted && "opacity-62", opened && OPEN_ROW)}
    >
      <div className="flex items-start gap-2">
        <span className="mt-px flex shrink-0">
          <KindTile look={{ dot: "bg-muted-foreground text-background", glyph: "⌘" }} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <FileOpenButton path={file.path}>
              <span className="min-w-0 truncate text-item font-medium" title={file.path}>
                {split(file.path).name}
              </span>
              <Delta file={file} />
            </FileOpenButton>
          </div>
          <p className="text-meta text-muted-foreground">{FILE_CARD.notOnScreen}</p>
        </div>
        {view && (
          <StateMark mark={mark} label={file.path} onClick={() => actions.openFile(file.path)} />
        )}
      </div>
      <p className="mt-1.5 text-ui">
        {one ? (
          <>
            {before}
            <b className="font-medium">{wayWord(one, at)}</b>
            {after}
          </>
        ) : (
          FILE_CARD.onTabs(pages)
        )}
      </p>
      {there.ways.map((way) => {
        const page = way.kind === "link" ? way.path : state.path;
        return (
          <Button
            key={`${way.kind}:${wayWord(way, at)}`}
            variant="soft"
            size="22"
            className="mt-1.5 w-full"
            title={way.kind === "link" ? way.path : undefined}
            data-address={way.kind === "link" ? way.path : undefined}
            data-tab={way.kind === "tab" ? way.label : undefined}
            data-testid={way.kind === "link" ? `address:${way.path}` : `tab:${way.label}`}
            disabled={run?.state === "running"}
            onClick={() => go(way, page)}
          >
            <span className="truncate">{FILE_CARD.openState(name, wayWord(way, at))}</span>
          </Button>
        );
      })}
      {one && there.also.length > 0 && (
        <p data-also-on className="mt-1.5 text-meta text-muted-foreground">
          {FILE_CARD.alsoOn}{" "}
          {there.also.map((path, i) => (
            <Fragment key={path}>
              {i > 0 && " · "}
              <button
                type="button"
                title={path}
                className="cursor-pointer text-foreground underline decoration-border underline-offset-3"
                onClick={() => go(one, path)}
              >
                {pageName(path, state.seen)}
              </button>
            </Fragment>
          ))}
        </p>
      )}
      {run?.state === "stopped" && (
        <p className="mt-1.5 text-meta text-danger" data-testid="tab-stopped">
          {run.detail}
        </p>
      )}
      {view && can && (
        <button
          type="button"
          data-quiet
          disabled={busy || (!accepted && !accepts)}
          title={accepted ? undefined : held}
          {...decides(`${accepted ? "unaccept" : "accept"}:file:${file.path}`)}
          className="mt-1.5 block cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3 disabled:opacity-50"
          onClick={toggle}
        >
          {accepted ? FILE_CARD.undoAccept : seen ? QUIET.looked : FILE_CARD.acceptBlind}
        </button>
      )}
      <ActionError error={error} />
    </div>
  );
}

/**
 * A backend or schema file some API, schema or data item points to: those items, the first one
 * selected on a click (one nothing points to is under «Unlinked»).
 */
function BackendRow({ file }: { file: MapFile }) {
  const { state, actions } = useCompare();
  const { numbers } = usePanelRows();
  // The Root cause of a data item is in this file — the row says whose, and goes there.
  const root = file.roots?.find((u) => state.entries.some((e) => e.uid === u));
  const n = file.backend.length;
  const go = () => {
    const first = root ?? file.backend.find((u) => state.entries.some((e) => e.uid === u));
    if (first) actions.select(first);
  };
  // A test file is judged through its «tests of base» item, not an API or a schema one.
  const kind = file.backend.some((u) => u.startsWith(TEST_UID_PREFIX))
    ? "test"
    : file.layer === "schema"
      ? "schema"
      : "api";
  const what = root
    ? FILE_CARD.rootOf(numbers.get(root) ?? null)
    : `${{ test: "test", schema: "schema", api: "API" }[kind]} · ${n} ${plural(n, "item", "items")}`;
  return (
    <button
      type="button"
      data-testid={`file:${file.path}`}
      data-group="backend"
      data-root={root ?? undefined}
      data-root-n={root ? numbers.get(root) : undefined}
      onClick={go}
      className="flex min-h-6.5 w-full cursor-pointer items-center gap-2 rounded-md px-1 py-0.75 text-left hover:bg-muted"
    >
      <ItemTile kind={kind === "api" ? "api-shape" : kind} />
      <FileName path={file.path} className="flex-1" />
      <Delta file={file} />
      <span className="shrink-0 text-meta whitespace-nowrap text-muted-foreground">
        {`${what} →`}
      </span>
    </button>
  );
}

/** «changes existing rows (2 UPDATE), no item shows how» and «read it»: the migration's lines in the strip. */
function RowChangesLine({ file }: { file: MapFile }) {
  const { show } = useOpenFile(file.path);
  if (!file.rowChanges) return null;
  return (
    <p className="basis-full text-meta text-muted-foreground" data-testid="row-changes">
      {FILE_CARD.changesRows(file.rowChanges)}
      <button
        type="button"
        className="block cursor-pointer text-foreground underline decoration-border underline-offset-3"
        onClick={show}
      >
        {FILE_CARD.readIt}
      </button>
    </p>
  );
}

/**
 * A migration an item covers by its schema, but not by what it does to the rows
 * already there. It holds nothing of its own, as a covered file; it is not folded among them.
 */
function RowChangesCard({ file }: { file: MapFile }) {
  const { open } = useOpenFile(file.path);
  const { dir, name } = split(file.path);
  return (
    <div
      data-testid={`file:${file.path}`}
      data-group="backend"
      data-open={open}
      className={cn(CARD, open && OPEN_ROW)}
    >
      <FileOpenButton path={file.path} className="w-full">
        {/* The name whole: a migration's folder is long, and the name is what the line below speaks of. */}
        <span className="flex min-w-0 flex-1 font-mono text-caption" title={file.path}>
          <span className="min-w-0 truncate text-muted-foreground">{dir}</span>
          <span className="shrink-0 font-medium">{name}</span>
        </span>
        <Delta file={file} />
      </FileOpenButton>
      <RowChangesLine file={file} />
    </div>
  );
}

/**
 * The files an item covers (an API, a schema,
 * a test of base, a Root cause) — their edit is in those items already, so one grey line, folded; unfolded, a row each that
 * leads to its item. The count and the merge are not touched: such a file holds nothing of its own.
 */
function CoveredFiles({ files }: { files: MapFile[] }) {
  const [open, setOpen] = useState(false);
  if (!files.length) return null;
  return (
    <div data-testid="covered-files" data-files={files.length} data-open={open}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-6 w-full cursor-pointer items-center gap-1.5 px-1 text-left text-meta text-muted-foreground"
      >
        {open ? <ChevronDown className="size-2.75" /> : <ChevronRight className="size-2.75" />}
        <span className="shrink-0">{FILE_CARD.covered(files.length)}</span>
        {!open && (
          <span className="ml-auto min-w-0 truncate font-mono text-caption">
            {files.map((f) => f.path.split("/").pop()).join(", ")}
          </span>
        )}
      </button>
      {open && (
        <div className="pl-3">
          {files.map((f) => (
            <BackendRow key={f.path} file={f} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A file linked to nothing: its mark, then its name and change as the button that opens its lines. */
function UnlinkedRow({
  file,
  children,
  after,
}: {
  file: MapFile;
  children: ReactNode;
  /** Below the row, its whole width (an API file's endpoints). */
  after?: ReactNode;
}) {
  const { open } = useOpenFile(file.path);
  return (
    <div
      data-testid={`file:${file.path}`}
      data-group="unlinked"
      data-open={open}
      className={cn(
        "flex min-h-6.5 flex-wrap items-center gap-x-2 rounded-md px-1 py-0.75",
        open && OPEN_ROW,
      )}
    >
      {children}
      <FileOpenButton path={file.path} className="flex-1">
        <FileName path={file.path} className="flex-1" />
        <Delta file={file} />
      </FileOpenButton>
      {after}
    </div>
  );
}

/**
 * Under an API file in «Unlinked» — the endpoints its change is in that no page open in
 * both versions requested yet, and «open <page>» when a page did request one; then those whose answer was not read in full.
 */
function EndpointsLine({ file }: { file: MapFile }) {
  const { actions } = useCompare();
  const at = file.at;
  if (at.group !== "unlinked") return null;
  const page = at.open;
  return (
    <>
      {!!at.endpoints?.length && (
        <p className="basis-full text-meta text-muted-foreground" data-testid="endpoints">
          {OFF_PAGE_NOTE.endpoints(at.endpoints, !!page)}
          {page && (
            <>
              {" "}
              <button
                type="button"
                title={page}
                data-address={page}
                data-testid={`address:${page}`}
                className="cursor-pointer text-foreground underline decoration-border underline-offset-3"
                onClick={() => actions.open(page)}
              >
                {OFF_PAGE_NOTE.openPage(page)}
              </button>
            </>
          )}
        </p>
      )}
      {at.cutAnswers?.map(({ endpoint, page: on, rows }) => (
        <p
          key={endpoint}
          className="basis-full text-meta text-muted-foreground"
          data-testid="endpoint-in-part"
        >
          {OFF_PAGE_NOTE.endpointInPart(endpoint, on, rows ? cutRowsWord(rows) : CUT_WORD)}
        </p>
      ))}
    </>
  );
}

function UnlinkedGroup({ files, view }: { files: MapFile[]; view: ReviewView | null }) {
  const { state, actions } = useCompare();
  // «↶ Undo K» beside «Accept all» — every file accepted, as a group's buttons (`useGroupSay`).
  const { sayEach, undo, taken, busy, error, can, accepts, held } = useGroupSay(
    files.map((f) => fileUid(f.path)),
  );
  const [open, setOpen] = useState(false);
  // A file accepted without viewing and opened since is there to accept again, as its own button is.
  const left = files.filter((f) => {
    const id = fileUid(f.path);
    if (markIn(view, id).verdict !== "accepted") return true;
    return fileOpened(state, f.path) && isBlind(view?.byId.get(id));
  });
  // Those whose lines nobody opened — the group says so on each accept, as a file's own button does.
  const acceptAll = () =>
    sayEach(
      left.map((f) => ({ uid: fileUid(f.path), input: acceptOfFile(fileOpened(state, f.path)) })),
    );
  return (
    <div data-testid="group:unlinked">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="mt-1 flex h-6 w-full cursor-pointer items-center gap-1 px-1 text-left text-caption text-muted-foreground"
      >
        Unlinked
        {open ? <ChevronDown className="size-2.75" /> : <ChevronRight className="size-2.75" />}
        <span className="ml-auto tracking-normal">{files.length}</span>
      </button>
      {open &&
        files.map((f) => {
          const mark = markIn(view, fileUid(f.path));
          return (
            <UnlinkedRow
              key={f.path}
              file={f}
              after={
                <>
                  <EndpointsLine file={f} />
                  <RowChangesLine file={f} />
                </>
              }
            >
              {view && (
                <AcceptMark
                  id={fileUid(f.path)}
                  mark={mark}
                  label={f.path}
                  accept={acceptOfFile(fileOpened(state, f.path))}
                  shown={false}
                  selected={false}
                  onSelect={() => actions.openFile(f.path)}
                />
              )}
            </UnlinkedRow>
          );
        })}
      <div className="flex items-center gap-2 px-1 pt-1 pb-1.5">
        {view && can && left.length > 0 ? (
          <Button
            variant="soft"
            size="22"
            disabled={busy || !accepts}
            title={held}
            {...decides(`group-accept:unlinked:${left.length}`)}
            onClick={() => void acceptAll()}
          >
            {GROUP.acceptAll(left.length)}
          </Button>
        ) : (
          <span className="text-meta text-muted-foreground">
            Files linked to no page and no API
          </span>
        )}
        {view && can && taken.length > 0 && (
          <Button
            variant="soft"
            size="22"
            disabled={busy}
            data-testid="unlinked-undo"
            {...decides(`group-undo:unlinked:${taken.length}`)}
            onClick={() => void undo()}
          >
            {GROUP.undo(taken.length)}
          </Button>
        )}
        {error && <span className="text-meta font-medium text-danger">{error}</span>}
      </div>
    </div>
  );
}

/**
 * The files of a server's page
 * its route showed, open in both versions, with no item of their own — what drew it, and that it was open in both.
 */
function SeenByRoute({ files, view }: { files: MapFile[]; view: ReviewView | null }) {
  const { actions } = useCompare();
  if (!files.length) return null;
  // The one table says whether it waits (counting.ts `fileWait`); the block keeps no rule of its own.
  const asks = (f: MapFile) => fileWait(f.at) === "may-not-run";
  return (
    <div
      className="rounded-lg px-2.5 py-2 ring-1 ring-border ring-inset"
      data-testid="seen-by-route"
      data-files={files.length}
    >
      <p className="text-meta text-muted-foreground">{OFF_PAGE_NOTE.seenTitle}</p>
      <p className="text-meta text-muted-foreground" data-testid="seen-hint">
        {OFF_PAGE_NOTE.seenHint}
      </p>
      {files.map((f) => {
        const id = fileUid(f.path);
        return (
          <div key={f.path} data-testid={`file:${f.path}`} data-group="seen" className="mt-1">
            <div className="flex min-h-6 items-center gap-2">
              {view && (
                <StateMark
                  mark={markIn(view, id)}
                  label={f.path}
                  onClick={() => actions.openFile(f.path)}
                />
              )}
              {/* A seen file opens its lines too (every off-page row). */}
              <FileOpenButton path={f.path} className="flex-1">
                <FileName path={f.path} className="flex-1" />
                <Delta file={f} />
              </FileOpenButton>
            </div>
            {f.at.group === "seen" && f.at.by && !asks(f) && (
              <p className="text-meta text-muted-foreground">{seenByLine(f.at.by)}</p>
            )}
            {/* Its
                edit stands where the page's opening may not have run it — where, and one «✓ Looked, accept». */}
            {asks(f) && f.at.group === "seen" && f.at.place && (
              <>
                <p className="text-meta text-kind-changed-ink" data-testid={`seen-place:${f.path}`}>
                  {placeWords(f.at.place, null)}
                </p>
                <BeyondRows file={f} />
                <LookedButton files={[f]} view={view} />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Past this many files not checked, the block shows their pages and folds the cards. */
const CARDS_SHOWN = 3;

/**
 * The files no compared page showed: not seen yet, loaded but not drawn, linked to nothing. While one waits the
 * screen proves nothing about it — not quiet. Up to three, their cards (each with the way to open it); more, the
 * pages that would show them first (the first the block's main button) and the cards behind «Show the N files».
 */
function NotChecked({
  unseen,
  unlinked,
  view,
}: {
  unseen: MapFile[];
  unlinked: MapFile[];
  view: ReviewView | null;
}) {
  const { state, actions } = useCompare();
  const [open, setOpen] = useState(false);
  const waiting = unseenFiles([...unseen, ...unlinked], view).length;
  const blind = [...unseen, ...unlinked].some((f) => isBlind(view?.byId.get(fileUid(f.path))));
  const many = unseen.length > CARDS_SHOWN;
  // Where the files drawn only on hover loaded — the page in
  // front when one did there.
  const passingPages = unseen
    .filter(isPassing)
    .flatMap((f) => (f.at.group === "behind-action" ? f.at.on : []));
  const passingOn = passingPages.includes(state.path) ? "this page" : (passingPages[0] ?? null);
  const pages = many
    ? [...new Set(unseen.flatMap((f) => cardAddresses(f, state.links).open.slice(0, 1)))]
    : [];
  return (
    <div
      className="rounded-lg px-2.5 py-2 ring-1 ring-border ring-inset"
      data-testid="not-checked"
      data-files={waiting}
    >
      <div className="flex items-start gap-2">
        <Info className="mt-0.5 size-3.25 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium">
            {waiting ? QUIET.notCheckedTitle(waiting) : QUIET.allAccepted(blind)}
          </p>
          {/* Not over a shared module some pages of which are open: they did load it. */}
          {unseen.some((f) => f.at.group === "unseen") &&
            !unseen.some((f) => servedOf(f)?.open.length) && (
              <p className="text-meta text-muted-foreground">{QUIET.notCheckedWhy}</p>
            )}
          {passingOn && (
            <p className="text-meta text-muted-foreground" data-testid="not-checked-passing">
              {QUIET.notCheckedPassing(passingOn)}
            </p>
          )}
          {pages.length > 0 && (
            <div className={cn(ACTS, "mt-1.5")}>
              {pages.map((path, i) => (
                <Button
                  key={path}
                  size="22"
                  variant={i === 0 ? "pri" : "soft"}
                  className="max-w-full"
                  title={path}
                  data-testid={`page:${path}`}
                  onClick={() => actions.open(path)}
                >
                  <span className="truncate">
                    {i === 0 ? `${FILE_CARD.open} ${shorten(path)}` : shorten(path)}
                  </span>
                </Button>
              ))}
            </div>
          )}
          {many && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="mt-1.5 cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3"
            >
              {open ? QUIET.hideFiles : QUIET.showFiles(unseen.length)}
            </button>
          )}
        </div>
      </div>
      {(!many || open) && unseen.length > 0 && (
        <div className="mt-1.5 flex flex-col gap-1.25">
          {unseen.map((f) => (
            <UnseenCard key={f.path} file={f} view={view} />
          ))}
        </div>
      )}
      {unlinked.length > 0 && <UnlinkedGroup files={unlinked} view={view} />}
    </div>
  );
}

/**
 * «Off the page»: the branch's files no item covers — the files not checked, backend. The quiet block (comments and types)
 * is the section «Refactoring»'s.
 */
function OffPageFiles() {
  const { state } = useCompare();
  const view = useReviewView();
  const section = useRefactoring();
  const map = state.branchmap;
  if (!map) {
    return <p className="px-1 py-1.5 text-meta text-muted-foreground">Building the branch map…</p>;
  }
  const files = map.files;
  // The page in front as the session keeps it — links, tabs, and the links seen before.
  const screen = { links: state.links, tabs: state.tabs, seen: state.seen };
  // A server file of an answer's shape the section «Refactoring» holds is said there, not twice.
  const { unseen, inPart, cannotSee, afterAction, backend, rows, unlinked } = offPageGroups(
    files,
    view,
    new Set(section?.api.map((i) => i.id) ?? []),
  );
  const seenByPage = seenByRoute(files);
  if (
    !unseen.length &&
    !backend.length &&
    !rows.length &&
    !unlinked.length &&
    !inPart.length &&
    !cannotSee.length &&
    !afterAction.length &&
    !seenByPage.length
  ) {
    return (
      <>
        <p className="px-1 py-1.5 text-meta text-muted-foreground">
          {files.length ? OFF_PAGE_NOTE.allOnPages : OFF_PAGE_NOTE.noFiles}
        </p>
        <UnshownFiles files={map.unshown ?? []} />
        <LockfileLines files={lockfilesOf(map)} />
      </>
    );
  }
  return (
    <div className="flex flex-col gap-1.25 pb-1">
      <LookFiles files={inPart} kind="in-part" view={view} />
      <LookFiles
        files={cannotSee}
        kind="cannot-see"
        view={view}
        noisy={(f) =>
          state.pageNoise.length > 0 &&
          f.at.group === "behind-action" &&
          f.at.on.includes(state.path)
        }
      />
      <LookFiles
        files={afterAction}
        kind="after-action"
        view={view}
        cardOf={(f) => {
          // The page says where the component may be, so the card leads there.
          const there = elsewhereOf(f, state.path, screen);
          return there && <ElsewhereCard key={f.path} file={f} view={view} there={there} />;
        }}
      />
      <SeenByRoute files={seenByPage} view={view} />
      {(unseen.length > 0 || unlinked.length > 0) && (
        <NotChecked unseen={unseen} unlinked={unlinked} view={view} />
      )}
      {rows.map((f) => (
        <RowChangesCard key={f.path} file={f} />
      ))}
      <CoveredFiles files={backend} />
      <UnshownFiles files={map.unshown ?? []} />
      <LockfileLines files={lockfilesOf(map)} />
    </div>
  );
}

/**
 * The tests and docs the branch changed (`BranchMap.unshown`): one quiet line with their number («+ 4 more files not shown:
 * 3 tests, 1 doc · list»); «list» names them, each with its size and «open» — the strip, as for a lockfile.
 */
function UnshownFiles({ files }: { files: NonNullable<BranchMap["unshown"]> }) {
  const [open, setOpen] = useState(false);
  if (!files.length) return null;
  const tests = files.filter((f) => f.kind === "test").length;
  return (
    <div data-testid="unshown-files" className="px-1 text-meta text-muted-foreground">
      <p>
        {UNSHOWN_FILES.line(tests, files.length - tests)} ·{" "}
        <button
          type="button"
          aria-expanded={open}
          data-testid="unshown-toggle"
          className="cursor-pointer underline decoration-border underline-offset-3"
          onClick={() => setOpen(!open)}
        >
          {open ? UNSHOWN_FILES.hide : UNSHOWN_FILES.list}
        </button>
      </p>
      {open && (
        <ul className="m-0 mt-0.5 flex list-none flex-col gap-0.5 p-0">
          {files.map((f) => (
            <li key={f.path} data-testid={`unshown:${f.path}`}>
              <FileOpenButton path={f.path} className="w-full gap-1.5">
                <span className="min-w-0 flex-1 truncate font-mono" title={f.path}>
                  {f.path}
                </span>
                <span className="shrink-0">
                  {f.kind} · {UNSHOWN_FILES.size(f.added, f.removed)} ·{" "}
                  <span className="underline decoration-border underline-offset-3">
                    {UNSHOWN_FILES.open}
                  </span>
                </span>
              </FileOpenButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The lockfiles the branch changed (`BranchMap.lockfiles`, the keeper's): not reviewed and not listed as files, but
 * said — one quiet line each with its size and the way to see it in the strip. The field is the
 * keeper's side of the same package; a map without it has none.
 */
type Lockfile = { path: string; added: number; removed: number };
const lockfilesOf = (map: object): Lockfile[] =>
  "lockfiles" in map && Array.isArray(map.lockfiles) ? (map.lockfiles as Lockfile[]) : [];

function LockfileLines({ files }: { files: Lockfile[] }) {
  const { actions } = useCompare();
  return files.map((f) => (
    <p
      key={f.path}
      data-testid={`lockfile:${f.path}`}
      className="px-1 text-meta text-muted-foreground"
    >
      {FILE_STRIP.lockfile(f.path.slice(f.path.lastIndexOf("/") + 1), f.added + f.removed)} ·{" "}
      <button
        type="button"
        aria-label={`Open ${f.path}`}
        data-testid="open-file"
        data-file={f.path}
        className="cursor-pointer underline decoration-border underline-offset-3"
        onClick={() => actions.openFile(f.path)}
      >
        {FILE_STRIP.openLockfile}
      </button>
    </p>
  ));
}

/** The section «Off the page»: its fold's key and its anchor (the rail's cell scrolls to it). */
/** The id and fold key of «Off the page» (the canvas's plate leads here too). */
export const OFF_PAGE = "off-page";

/**
 * «Off the page»: the entries no page shows — `shown`, those the
 * filter lets through — as cards, then the branch's files no item covers; at the right of its head, the pages of the
 * branch nobody opened. An entry off the page selected (J / K, the rail's cell) opens the section.
 */
export function OffPageSection({ shown, mode }: { shown: Entry[]; mode: CardMode }) {
  const { state } = useCompare();
  const view = useReviewView();
  const { offPage } = usePanelRows();
  const selected = pickedEntry(state.selection);
  const offSelected = !!selected && offPage.some((e) => e.uid === selected);
  useEffect(() => {
    if (offSelected) folds.set(sectionKey(OFF_PAGE), false);
  }, [offSelected]);
  const waiting = openFiles(state.branchmap?.files ?? [], view);
  return (
    <div id={OFF_PAGE} data-off-page data-waiting={waiting} data-testid={`off-page:${waiting}`}>
      <FoldSection id={OFF_PAGE} title="Off the page" note={<UnseenNote />}>
        {shown.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1.25 p-0">
            {shown.map((e) => (
              <EntryCard key={e.uid} entry={e} mode={mode} />
            ))}
          </ul>
        )}
        <UnviewedRoutes />
        <OffPageFiles />
      </FoldSection>
    </div>
  );
}

/** Rows of `UnviewedRoutes` shown before «Show all N». */
const ROUTES_SHOWN = 3;

/**
 * The pages the person listed in the config's `routes` that nobody opened yet (the comparison opens
 * the first one only): named as the branch map's pages not viewed are, each with «Open». Its number in the config, a
 * readable address (`readableAddresses`: a base64 query said by what it holds), the whole address on hover.
 */
function UnviewedRoutes() {
  const { state, actions } = useCompare();
  const left = useUnviewedRoutes();
  // The title says the number the note at the head of the section says — branch pages not viewed, from one source
  // (`unseenPages`: these routes and the pages of the branch map's files, each once); the rows are the routes among them.
  const pages = useDecision()?.pages ?? 0;
  const [all, setAll] = useState(false);
  const routes = state.view?.routes ?? [];
  if (!left.length) return null;
  const said = readableAddresses(routes);
  const rows = all ? left : left.slice(0, ROUTES_SHOWN);
  return (
    <div
      className="mb-1.25 rounded-lg px-2.5 py-2 ring-1 ring-border ring-inset"
      data-testid="unviewed-routes"
      data-pages={left.length}
    >
      <div className="flex items-start gap-2">
        <Info className="mt-0.5 size-3.25 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium">
            {OFF_PAGE_NOTE.pagesUnseen(Math.max(pages, left.length))}
          </p>
          <p className="text-meta text-muted-foreground">{OFF_PAGE_NOTE.routesWhy}</p>
          <ul className="m-0 mt-1.5 flex list-none flex-col p-0">
            {rows.map((path) => {
              const at = routes.indexOf(path);
              return (
                <li
                  key={path}
                  className="flex items-start gap-1.5 border-t py-1"
                  data-testid={`route:${at + 1}`}
                >
                  <span className="w-4 shrink-0 pt-0.5 text-right text-meta text-muted-foreground tabular-nums">
                    {at + 1}
                  </span>
                  <span
                    className="min-w-0 flex-1 font-mono text-meta break-all"
                    title={path}
                    data-testid="route-label"
                  >
                    {said[at] ?? path}
                  </span>
                  <Button
                    size="22"
                    variant="soft"
                    className="shrink-0"
                    title={path}
                    onClick={() => actions.open(path)}
                  >
                    {FILE_CARD.open}
                  </Button>
                </li>
              );
            })}
          </ul>
          {left.length > ROUTES_SHOWN && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll(!all)}
              className="mt-1 cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3"
            >
              {all ? OFF_PAGE_NOTE.routesFewer : OFF_PAGE_NOTE.routesAll(left.length)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * At the right of «Off the page»: «1
 * branch page not viewed yet», or — every such page opened — «2 more branch files not seen».
 */
function UnseenNote() {
  const d = useDecision();
  if (!d || (d.pages === 0 && d.notSeen === 0)) return null;
  const f = d.firstUnseen;
  const name = f ? (f.path.split("/").pop() ?? f.path) : "";
  const said =
    d.pages > 0 || !f
      ? OFF_PAGE_NOTE.pagesUnseen(d.pages)
      : f.at.group === "unlinked"
        ? OFF_PAGE_NOTE.filesUnlinked(name, d.notSeen - 1)
        : OFF_PAGE_NOTE.filesUnseen(name, wayToOpen(f.at), d.notSeen - 1);
  return (
    <span className="min-w-0 truncate tabular-nums" data-testid="unseen-pages" title={said}>
      {said}
    </span>
  );
}
