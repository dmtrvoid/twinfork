// The properties of the selected card.
// - An element's origin: «Code» — the changed files of the
//   branch that say, load or route the item, in mono, the fact quiet under them; «Backend» — the backend's files and
//   the page's API items. The facts are facts.ts's, the words main's «ORIGIN» said.
// - An API or schema item: base / branch (each with
//   its version's dot), «Seen on» (where the action happened), «Code» (the backend files that point to it, with their
//   +/−). Only what the item carries: no field — no row. A request only the branch made:
//   «Status» and «Backend» (`NewRequestProps`).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { MapFile } from "../../../../branchmap/types.js";
import {
  type BackendEntry,
  type ElementCode,
  type Entry,
  isBackendEntry,
  isElement,
  routeOfPage,
  type SchemaEntry,
  whereOf,
} from "../../../../compare/list.js";
import { Locator } from "../../../../data/locate.js";
import { API_WORDS } from "../../../../text/backend-words.js";
import { ONE_CHANGE } from "../../../../text/one-change-words.js";
import { lookNamed, SIDE_BG } from "../kinds";
import { useCompare } from "../model";
import { split } from "../review/state";
import { codeLineOf, type Fact, originFacts } from "./facts";
import { ownRuns } from "./own-lines";
import { Row } from "./UnshownRow";

/** A file by its last folder and its name, the name in the text's weight. */
function File({ path, className }: { path: string; className?: string }) {
  const { dir, name } = split(path);
  return (
    <span className={cn("block truncate font-mono text-caption", className)} title={path}>
      <span className="text-muted-foreground">{dir}</span>
      <span className="font-medium">{name}</span>
    </span>
  );
}

/** «+9 −2» of a changed file, in the colours of added and removed. */
export function Delta({ file, className }: { file: MapFile; className?: string }) {
  return (
    <span className={cn("flex shrink-0 gap-1 font-mono text-caption", className)}>
      {file.added > 0 && <span className={lookNamed("added").ink}>+{file.added}</span>}
      {file.removed > 0 && <span className={lookNamed("removed").ink}>−{file.removed}</span>}
    </span>
  );
}

/** ui.js `UI.prop`: keys in a 96 px column, quiet; the values in the text's ink. */
export function Props({
  rows,
  className,
  ...rest
}: {
  /** [key, value] — or [key, value, how the key is drawn] (base / branch with their dots). */
  rows: Array<[string, ReactNode] | [string, ReactNode, ReactNode]>;
  className?: string;
} & Record<`data-${string}`, unknown>) {
  if (!rows.length) return null;
  return (
    <div
      className={cn("mt-1.75 grid grid-cols-key gap-x-2.5 gap-y-0.75 text-meta", className)}
      {...rest}
    >
      {rows.map(([key, value, label]) => (
        <div key={key} className="contents" data-prop={key}>
          <span className="text-muted-foreground">{label ?? key}</span>
          <span className="min-w-0">{value}</span>
        </div>
      ))}
    </div>
  );
}

/** What a fact says under its files, quiet — main's sentence of «ORIGIN» without its colon. */
const SAYS: Record<Fact["kind"], string> = {
  said: "the item's text is in the branch's changed lines",
  computed: "no new text in branch lines — the value is computed",
  loaded: "the page loaded a changed branch file",
  route: "changed branch file of this page",
  "backend-only": "the branch frontend did not change; the backend did",
  backend: "changed too",
  api: "API item nearby",
  "api-same": "the page's API responses keep their shape",
};

/** Which key a fact stands under. */
const CODE: ReadonlySet<Fact["kind"]> = new Set(["said", "computed", "loaded", "route"]);

function FactValue({ fact }: { fact: Fact }) {
  const files = "files" in fact ? fact.files : [];
  return (
    <span className="block" data-fact={fact.kind}>
      {files.map((f) => (
        <File key={f} path={f} />
      ))}
      {fact.kind === "api" &&
        fact.labels.map((l) => (
          <span key={l} className="block truncate font-mono text-caption">
            {l}
          </span>
        ))}
      <span className="block text-muted-foreground">{SAYS[fact.kind]}</span>
    </span>
  );
}

/**
 * «Code» and «Backend» of an element under the selected card.
 * an element whose code is known says that line of code under «Code» — what keys its item — instead of the branch's
 * files the page loaded; one without a line of code says so, and that its item is one for the pages of its route.
 */
export function Origin({ uid }: { uid: string }) {
  const { state } = useCompare();
  const entry = state.entries.find((e) => e.uid === uid);
  const facts = entry
    ? originFacts(entry, state.branchmap, state.entries, state.shapesCompared)
    : [];
  const code = facts.filter((f) => CODE.has(f.kind));
  const backend = facts.filter((f) => !CODE.has(f.kind));
  const rows: Array<[string, ReactNode]> = [];
  const values = (fs: Fact[]) => (
    <span className="flex flex-col gap-0.75">
      {fs.map((f) => (
        <FactValue key={f.kind} fact={f} />
      ))}
    </span>
  );
  const line = codeLineOf(entry, state.branchmap?.files ?? []);
  const ownFile = entry && isElement(entry) ? entry.item.ownFile : undefined;
  // Its file's lines when there are any to show; none (not in the map, not kept) — «no line of code», as without it.
  const own =
    line === null && ownFile
      ? ownRuns(state.branchmap?.files.find((f) => f.path === ownFile))
      : null;
  if (ownFile && own?.runs.length)
    rows.push([
      ONE_CHANGE.code,
      <OwnLines key="own" path={ownFile} runs={own.runs} more={own.more} />,
    ]);
  else if (line === null && entry && isElement(entry))
    rows.push([ONE_CHANGE.code, <NoLine key="none" page={entry.page} codeFacts={values(code)} />]);
  else if (!line && code.length) rows.push([ONE_CHANGE.code, values(code)]);
  if (backend.length) rows.push(["Backend", values(backend)]);
  if (!line) return <Props rows={rows} data-origin />;
  // The line of code — a long path — beside a narrow key.
  return (
    <div data-origin>
      <Props
        rows={[[ONE_CHANGE.code, <CodeLine key="line" code={line} />]]}
        className="grid-cols-key-narrow"
      />
      <Props rows={rows} className="mt-0.75" />
    </div>
  );
}

/**
 * The line of code that draws the element — the branch's file the dev server served it from, at its change
 * there when the file has one (the hunk at or after the component's start), else at the component's start.
 */
function CodeLine({ code }: { code: ElementCode }) {
  const { state } = useCompare();
  const files = state.branchmap?.files ?? [];
  const locator = new Locator(files, null);
  const comp = {
    parent: -1,
    name: code.name,
    props: {},
    src: { file: code.file, line: code.line },
  };
  const own = locator.fileAt(code.file);
  const at = locator.frontCode(comp)?.code;
  const place = at && own && at.file === own.path ? at : locator.codeOfSource(comp.src, code.name);
  const { dir, name } = split(place.file);
  return (
    <span
      className="block truncate font-mono text-caption"
      title={`${place.file}:${place.line}`}
      data-code-line={`${place.file}:${place.line}`}
    >
      <span className="text-muted-foreground">{dir}</span>
      <span className="font-medium">{name}</span>:{place.line}
    </span>
  );
}

/**
 * The changed lines of the file whose component draws the element (`DiffItem.ownFile`), each run − / + as the card of a file
 * shows it, at most `OWN_LINES_MAX`: what a production build does not name — the element's own line — the edit of its file
 * stands in for (the close-up's second line of one case was seen by no one without it).
 */
function OwnLines({ path, runs, more }: { path: string } & ReturnType<typeof ownRuns>) {
  return (
    <span className="block" data-own-lines={path}>
      <File path={path} />
      {runs.map((r) => (
        <Row key={r.line} row={r} labelled path={path} />
      ))}
      {more > 0 && (
        <span className="mt-1 block text-muted-foreground">{ONE_CHANGE.ownMore(more)}</span>
      )}
      <span className="mt-1 block text-muted-foreground">{ONE_CHANGE.ownLines}</span>
    </span>
  );
}

/** No line of code (a production build, no React) — the item is one for the pages of its route. */
function NoLine({ page, codeFacts }: { page: string; codeFacts: ReactNode }) {
  const { state } = useCompare();
  const route = routeOfPage(page, state.branchmap?.files ?? []);
  return (
    <span className="flex flex-col gap-0.75" data-code-line="none">
      <span className="block text-muted-foreground">
        {ONE_CHANGE.noLine(state.prod)}
        {route && ` · ${ONE_CHANGE.byRoute(route)}`}
      </span>
      {codeFacts}
    </span>
  );
}

/** A side's key with its version's dot. */
function SideKey({ side }: { side: "base" | "branch" }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-1.5 shrink-0 rounded-full", SIDE_BG[side])} aria-hidden />
      {side}
    </span>
  );
}

/**
 * The properties of an API or schema item: base and branch, where the action was, the backend files
 * that point to it. Nothing for an element (its origin is `Origin`).
 */
export function BackendProps({ entry }: { entry: Entry }) {
  const { state } = useCompare();
  const backend = isBackendEntry(entry) ? entry : null;
  const schema = entry.kind === "schema" ? (entry as SchemaEntry) : null;
  if (!backend && !schema) return null;
  const files = (state.branchmap?.files ?? []).filter((f) => f.backend.includes(entry.uid));
  if (backend?.kind === "api-status" && backend.only)
    return <NewRequestProps entry={backend} files={files.map((f) => f.path)} />;
  const pair = backend ? sides(backend) : schema ? sidesOfSchema(schema) : null;
  const rows: Array<[string, ReactNode] | [string, ReactNode, ReactNode]> = [];
  if (pair) {
    for (const side of ["base", "branch"] as const)
      rows.push([
        side,
        backend?.kind === "api-headers" ? (
          <HeaderSide key={side} said={pair[side]} />
        ) : (
          <span key={side} className="block break-words">
            {pair[side]}
          </span>
        ),
        <SideKey key={side} side={side} />,
      ]);
  }
  const where = backend && whereOf(backend);
  if (where) rows.push(["Seen on", <File key="w" path={where} />]);
  if (files.length)
    rows.push([
      "Code",
      <span key="c" className="flex flex-col gap-0.5">
        {files.map((f) => (
          <span key={f.path} className="flex items-center gap-2">
            <File path={f.path} className="min-w-0 flex-1" />
            <Delta file={f} />
          </span>
        ))}
      </span>,
    ]);
  return <Props rows={rows} data-backend-props />;
}

/** A value of a card's row in mono, the quiet part first, with its quiet line under it; `title` — all of it. */
function Noted({
  quiet,
  main,
  note,
  title,
}: {
  quiet: string;
  main: string;
  note: string;
  title?: string;
}) {
  return (
    <span className="block">
      <span className="block truncate font-mono text-caption" title={title}>
        <span className="text-muted-foreground">{quiet}</span>
        <span className="font-medium">{main}</span>
      </span>
      <span className="block text-muted-foreground">{note}</span>
    </span>
  );
}

/**
 * A request
 * only the branch made, base never in the session — «Status»: base's answer to the check against the branch's («base 404
 * → branch 200», or the branch's alone when base was not asked), «Backend»: the files of its endpoint.
 */
function NewRequestProps({ entry, files }: { entry: BackendEntry; files: string[] }) {
  const checked = entry.checked !== undefined;
  const rows: Array<[string, ReactNode]> = [
    [
      API_WORDS.statusKey,
      <Noted
        key="status"
        quiet={checked ? `base ${entry.checked} → ` : ""}
        main={`branch ${entry.after}`}
        note={checked ? API_WORDS.checked : API_WORDS.unchecked}
      />,
    ],
  ];
  if (files.length)
    rows.push([
      API_WORDS.backendKey,
      <span key="backend" className="flex flex-col gap-0.75">
        {files.map((f) => {
          const { dir, name } = split(f);
          return <Noted key={f} quiet={dir} main={name} note={API_WORDS.endpoint} title={f} />;
        })}
      </span>,
    ]);
  return <Props rows={rows} data-backend-props="new-request" />;
}

/**
 * A cookie of many attributes — «tf_seen cookie
 * (HttpOnly; Path=/; SameSite=Lax)» — the name, then its attributes one to a line: the panel does not widen, nothing is cut.
 * Its value is never said.
 */
function HeaderSide({ said }: { said: string }) {
  const m = /^(.*?) \((.+)\)$/.exec(said);
  if (!m) return <span className="block break-words">{said}</span>;
  return (
    <span className="block break-words" data-header-side>
      {m[1]}
      {(m[2] ?? "").split("; ").map((a) => (
        <span key={a} className="block font-mono text-caption" data-header-attr>
          {a}
        </span>
      ))}
    </span>
  );
}

/** «array» → «object {items}»: what the two versions answered; an action's item has no sides. */
function sides(e: BackendEntry): { base: string; branch: string } | null {
  if (!e.before && !e.after) return null;
  return { base: e.before || "∅", branch: e.after || "∅" };
}

/** A schema object's definition in each version (`before` / `after`); added — none in base. */
function sidesOfSchema(e: SchemaEntry): { base: string; branch: string } | null {
  if (e.before === undefined && e.after === undefined) return null;
  return { base: e.before ?? "∅", branch: e.after ?? "∅" };
}
