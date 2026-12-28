// Where a root is in the branch's code. The runtime knows the component (its file as the
// dev server serves it) and the stack of a request; which line computed a value it cannot know —
// the branch diff can: the hunk in that file, else a changed front file,
// a stack frame inside a hunk, the changed server line that names the field. Pure: the branch
// map's files in, a place out — the seam for resolvers of other frameworks.
// The page's web app, when known — a file of another app is not this page's code (two
// apps serve `/src/lib/i18n/en.ts` each from its own folder), and the import graph says which
// changed front file an unchanged component reaches.
// One `Locator` per analysis answers every «where in the code» question. It is built
// with the map's files and the page's app (`null` — not known, said out loud), so a question
// cannot be asked without the app: nothing quietly falls back to older rules.
// A link to the source of any element is its second asker.
import type { MapFile } from "../branchmap/types.js";
import { NO_CODE } from "../text/data-words.js";
import { ownerOf, ownPath, servedFile, servedPath, tailOf, under } from "../text/folders.js";
import { escapeRe } from "../text/regex.js";
import type { CodeRef, CompFact, SourceRef } from "./types.js";

export const NO_SOURCE = NO_CODE.prod;

type Hunk = MapFile["hunks"][number];

const lastKey = (field: string) => field.split(".").pop() ?? field;

/**
 * The web app that showed the page — its config service, and the folder of every web app
 * of the pair (the branch map's `apps`).
 */
export interface PageApp {
  service: string;
  folders: Record<string, string>;
}

/**
 * A file of a package — a dependency under `node_modules` (the dev server's prebundled copies too), not the project's
 * own code. One boundary for a component's file in the repo (`repoPath`) and the code that keys an element's item
 * (compare/one-change.ts `codeOfNode`).
 */
export const isPackageFile = (served: string): boolean =>
  ownPath(served).split("/").includes("node_modules");

/** A declaration's name: `const OPEN …`, `export function rate(…`, `class Grid`. */
const DECLARES =
  /^\s*(?:export\s+)?(?:declare\s+)?(?:const|let|var|function\*?|class|enum|type|interface)\s+([A-Za-z_$][\w$]*)/;

/** The request goes to that route, under whatever the app is mounted at (`/app/api/x` — to `/api/x`). */
function goesTo(path: string, route: string): boolean {
  const steps = route.split("/").filter(Boolean);
  const own = steps.map((s) => {
    if (s.endsWith("*")) return "(?:/.*)?";
    return s.startsWith(":") ? "/[^/]+" : `/${escapeRe(s)}`;
  });
  return new RegExp(`${own.join("") || "^"}/?$`).test(path.replace(/[?#].*$/, ""));
}

const hunkAt = (f: MapFile, line: number) =>
  f.hunks.find((h) => h.lines > 0 && line >= h.start && line < h.start + h.lines);

/**
 * A hunk whose added lines are all imports (one line or a `import {` … `} from "x"` block): it
 * computes no value, so it is not a place a value could have broken in. A hunk with a line the map
 * did not keep, or none, is not proved so.
 */
function importsOnly(f: MapFile, h: Hunk): boolean {
  const lines = (f.addedLines ?? []).filter((l) => l.line >= h.start && l.line < h.start + h.lines);
  if (!lines.length) return false;
  let open = false;
  for (const { text } of lines) {
    const t = text.trim();
    if (open) open = !/\bfrom\s+["']/.test(t);
    else if (/^(?:import|export)\b[^;]*\bfrom\s+["']/.test(t) || /^import\s+["']/.test(t)) continue;
    else if (/^import\b/.test(t)) open = true;
    else return false;
  }
  return !open;
}

function codeOfHunk(f: MapFile, h: Hunk, name?: string): CodeRef {
  return {
    file: f.path,
    line: h.start,
    ...(h.lines > 1 ? { endLine: h.start + h.lines - 1 } : {}),
    ...((h.scope ?? name) ? { name: h.scope ?? name } : {}),
  };
}

/** The result of a front question: a place, or the reason there is none; null — not the branch's doing. */
export type FrontPlace = { code: CodeRef | null; noCode?: string } | null;

export class Locator {
  /**
   * @param files the branch map's files ([] until it is known): hunks, added lines, layers.
   * @param app the web app that showed the page; `null` — not known: a file of any app can be
   *   the page's (a map without `apps`, a screen that did not say).
   */
  constructor(
    readonly files: MapFile[],
    readonly app: PageApp | null,
  ) {}

  /**
   * Not code of another web app: the page's own, shared (in no app's folder — a package, the
   * server's), or any while the app is not known.
   */
  private ofPage(path: string): boolean {
    const { app } = this;
    return !app || (ownerOf(path, app.folders) ?? app.service) === app.service;
  }

  /** The map's file at exactly this repo path (any app — a place already found is looked up). */
  file(path: string): MapFile | undefined {
    return this.files.find((f) => f.path === path);
  }

  /**
   * A place in no function (a module's constant) is named by what its changed lines
   * declare first — the name a person finds in the file. Only the place is named: the item's key stays the place
   * without a name (`codeKey`), every component that reads it one item.
   */
  declared(code: CodeRef | null): CodeRef | null {
    if (!code || code.name) return code;
    const end = code.endLine ?? code.line;
    const name = (this.file(code.file)?.addedLines ?? [])
      .filter((l) => l.line >= code.line && l.line <= end)
      .map((l) => DECLARES.exec(l.text)?.[1])
      .find(Boolean);
    return name ? { ...code, name } : code;
  }

  /**
   * The branch file the dev server serves at `served` («/src/x.tsx» ↔ «apps/web/src/x.tsx»): the
   * same path, else the shortest one it ends with — a front file before any other. Never
   * a file of another web app than the page's. The rule is `servedFile`'s, the branch map's too.
   */
  fileAt(served: string): MapFile | undefined {
    return servedFile(
      this.files.filter((f) => this.ofPage(f.path)),
      served,
    );
  }

  /**
   * A file the diff does not know, by the path its dev server serves it at: the repo path through
   * the page's app folder («/src/x.tsx» of `apps/web` is `apps/web/src/x.tsx`) — the dev server's
   * root is the service's folder (config `cwd`), as the module map reads it too (branchmap/
   * modules.ts). Else as served: the app not known, the app is the repo itself, an address outside
   * the app (Vite's «/@fs», a bundler's «[project]», a package) or one that names the folder already.
   */
  private repoPath(served: string): string {
    const path = ownPath(served);
    const folder = this.app?.folders[this.app.service];
    const inApp = /^[^@[.]/.test(path) && !path.includes(":") && !isPackageFile(served);
    return folder && !under(path, folder) && inApp ? `${folder.replace(/\/+$/, "")}/${path}` : path;
  }

  /** A component's place: the branch's file when the diff knows it, else its repo path. */
  codeOfSource(src: SourceRef, name: string): CodeRef {
    return {
      file: this.fileAt(src.file)?.path ?? this.repoPath(src.file),
      line: src.line,
      name,
    };
  }

  /**
   * How many imports the component served at `served` is away from a changed file (the map's
   * `reachedBy`); none — its file does not reach it, as far as the map knows.
   */
  private importsAway(f: MapFile, served: string): number {
    const path = servedPath(served);
    let best = Number.POSITIVE_INFINITY;
    for (const [file, n] of Object.entries(f.reachedBy ?? {})) {
      if (n < best && (file === path || tailOf(file, path)) && this.ofPage(file)) best = n;
    }
    return best;
  }

  /**
   * Front: the hunk in the candidate's own file (the first at or after its definition), else a
   * changed front file — a function it calls changed (`convert` in lib/money.ts): the one its own
   * file reaches by imports, the nearest, else the first, one the pages loaded before
   * others. Never a file of another web app. Without a change in the front there is no
   * root: the same code gave another number, which is not the branch's doing (null). No source at
   * all — a production build: the root stays, without a place.
   */
  frontCode(c: CompFact, o: { imports?: boolean } = {}): FrontPlace {
    if (!c.src) return { code: null, noCode: NO_SOURCE };
    const own = this.fileAt(c.src.file);
    const line = c.src.line;
    // `imports: false` — a hunk of imports only is no place for a root that is not proved.
    const live = (f: MapFile) =>
      f.hunks.filter((h) => h.lines > 0 && (o.imports !== false || !importsOnly(f, h)));
    const mine = own ? live(own) : [];
    if (own && mine.length) {
      const h = mine.find((x) => x.start >= line) ?? (mine[mine.length - 1] as Hunk);
      return { code: codeOfHunk(own, h, c.name) };
    }
    const served = c.src.file;
    const web = this.files
      .filter(
        (f) =>
          f.layer === "web" && f.status !== "deleted" && live(f).length > 0 && this.ofPage(f.path),
      )
      .map((f) => ({ f, away: this.importsAway(f, served) }))
      .sort(
        (a, b) =>
          (a.away === b.away ? 0 : a.away - b.away) ||
          Number(b.f.loadedOn.length > 0) - Number(a.f.loadedOn.length > 0),
      );
    const f = web[0]?.f;
    const h = f ? live(f)[0] : undefined;
    return f && h ? { code: codeOfHunk(f, h) } : null;
  }

  /**
   * The one place the branch changed the page's front — every changed
   * hunk of its web files in one file and one function — else null. Without React's sources (a
   * production build) a root of that front is keyed by it, as a development build keys it: the
   * same review finds it on either build. No claim of a line: the root still has no place.
   */
  soleFront(): CodeRef | null {
    const hunks = this.files
      .filter((f) => f.layer === "web" && f.status !== "deleted" && this.ofPage(f.path))
      .flatMap((f) => f.hunks.filter((h) => h.lines > 0).map((h) => ({ f, h })));
    const places = new Set(hunks.map(({ f, h }) => `${f.path}␟${h.scope ?? ""}`));
    const [one] = hunks;
    return one && places.size === 1 ? codeOfHunk(one.f, one.h) : null;
  }

  /** The branch changed a server file (not only deleted one). */
  serverChanged(): boolean {
    return this.files.some(
      (f) => f.layer === "backend" && f.status !== "deleted" && f.hunks.some((h) => h.lines > 0),
    );
  }

  /**
   * Backend: the changed server line that names the field, else the first changed server line. Never of a file that answers
   * other addresses alone (`MapFile.answers`): a login's token is not made by the route of the metrics.
   */
  backendCode(field: string, path: string): CodeRef | null {
    const server = this.files.filter(
      (f) =>
        f.layer === "backend" &&
        f.status !== "deleted" &&
        (!f.answers || f.answers.some((own) => goesTo(path, own))),
    );
    const word = new RegExp(`(?<![\\w$])${lastKey(field).replace(/[$]/g, "\\$")}(?![\\w$])`);
    for (const f of server) {
      const line = f.addedLines?.find((l) => word.test(l.text));
      const h = line && hunkAt(f, line.line);
      if (line && h) {
        return { file: f.path, line: line.line, ...((h.scope ?? "") ? { name: h.scope } : {}) };
      }
    }
    const f = server.find((x) => x.hunks.some((h) => h.lines > 0));
    const h = f?.hunks.find((x) => x.lines > 0);
    return f && h ? codeOfHunk(f, h) : null;
  }

  /**
   * Input data: the frame of the request's stack (innermost first) inside a changed hunk. A frame
   * outside every hunk is where the request is asked from, not a line the branch changed: no place
   * (the root's «its code changed: line N» is only ever a line of the diff).
   */
  inputCode(stack: SourceRef[]): CodeRef | null {
    for (const s of stack) {
      const f = this.fileAt(s.file);
      const h = f && hunkAt(f, s.line);
      if (f && h) {
        return {
          file: f.path,
          line: s.line,
          ...((h.scope ?? s.fn) ? { name: h.scope ?? s.fn } : {}),
        };
      }
    }
    return null;
  }
}
