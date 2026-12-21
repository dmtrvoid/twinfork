// What the texts of the changed files say of an edit's lines: the functions and the server's handlers they are in, the classes
// they give a look. The keeper's side only (it parses with oxc-parser).

import { constantsRead, linesOfExports } from "./answer-lines.js";
import { versionsOf } from "./components.js";
import { classesIn, linesAround, lookIn } from "./edit-name.js";
import type { CodeFacts } from "./edit-seen.js";
import type { BranchEdit, EditedFile } from "./edits.js";
import { MARKUP_FILE, only } from "./markup.js";
import { type Endpoint, type EndpointUsing, endpointsOf } from "./routes.js";
import { functionLinesOf } from "./scopes.js";

type Side = "base" | "branch";

/** What the texts of the changed files say: read once per diff. */
export interface DiffCode extends Omit<CodeFacts, "onPage" | "elsewhere"> {
  /** The addresses the server answers by these lines. */
  answers(parts: BranchEdit["parts"]): string[];
  /** The same with the method of each: `GET /api/projects/:id`. */
  requests(parts: BranchEdit["parts"]): string[];
  /** Lines of it, come or gone, write an element of a page: its tag, its text, how it looks. */
  draws(parts: BranchEdit["parts"]): boolean;
}

export function codeOfDiff(
  files: readonly EditedFile[],
  /** The endpoints whose handlers use a file. */
  endpointsUsing: (path: string) => readonly EndpointUsing[],
  /** What the router of a file is mounted at (routes.ts `mountsIn`). */
  mountOf: (path: string) => string = () => "",
): DiffCode {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const textOf = (path: string, side: Side): string => {
    const f = byPath.get(path);
    return (side === "base" ? f?.base : f?.branch) ?? "";
  };
  const lines = new Map<string, string[]>();
  const functions = new Map<string, ReturnType<CodeFacts["functions"]>>();
  const functionsAt = (path: string, side: Side) => {
    const key = `${side} ${path}`;
    const known = functions.get(key) ?? functionLinesOf(path, textOf(path, side)) ?? [];
    functions.set(key, known);
    return known;
  };
  const linesAt = (path: string, side: Side) => {
    const key = `${side} ${path}`;
    const known = lines.get(key) ?? textOf(path, side).split("\n");
    lines.set(key, known);
    return known;
  };
  const named = (e: Endpoint) => {
    const [method = "", path = ""] = e.endpoint.split(" ");
    return { method, path };
  };
  const handlers = files.flatMap((f) =>
    (["base", "branch"] as const).flatMap((side) => {
      const at = { file: f.path, side };
      const own = endpointsOf(f.path, textOf(f.path, side), undefined, mountOf(f.path)).flatMap(
        (e) => {
          const [from, to] = e.lines;
          const body = linesAt(f.path, side)
            .slice(from - 1, to)
            .join("\n");
          // The file's functions a handler calls are its work too.
          const called = functionsAt(f.path, side).filter(
            (fn) =>
              !(fn.from <= from && fn.to >= to) &&
              new RegExp(`\\b${fn.name.replace(/\$/g, "\\$")}\\b`).test(body),
          );
          // So are the constants it reads (`include: includeOptions`).
          const constants = constantsRead(f.path, textOf(f.path, side), body).filter(
            (c) => !(c.from <= from && c.to >= to),
          );
          return [{ from, to }, ...called, ...constants].map((r) => ({
            ...named(e),
            ...at,
            from: r.from,
            to: r.to,
          }));
        },
      );
      // Its route stands in another file: the lines its handler comes to here. Not known which — any of them, and none for sure.
      const far = endpointsUsing(f.path).flatMap((e) => {
        const lines = e.takes ? linesOfExports(f.path, textOf(f.path, side), e.takes) : null;
        const whole = { from: 1, to: linesAt(f.path, side).length };
        const unsure = !lines && (e.unread || e.takes) ? { unsure: true as const } : {};
        return (lines ?? [whole]).map((r) => ({ ...named(e), ...at, ...r, ...unsure }));
      });
      return [...own, ...far];
    }),
  );
  const heldBy = (parts: BranchEdit["parts"]) =>
    handlers.filter((h) =>
      parts.some((p) => {
        const [from, to] = h.side === "branch" ? [p.start, p.end] : [p.oldStart, p.oldEnd];
        return p.file === h.file && from <= to && from <= h.to && to >= h.from;
      }),
    );
  return {
    functions: functionsAt,
    handlers,
    classes: (parts) => classesIn(linesAround(parts, files)),
    selectors: (parts) =>
      linesAround(lookIn(parts, files), files).map((l) => l.split("{")[0] ?? ""),
    line: (file, side, n) => linesAt(file, side)[n - 1] ?? "",
    answers: (parts) => [...new Set(heldBy(parts).map((h) => h.path))],
    requests: (parts) => [...new Set(heldBy(parts).map((h) => `${h.method} ${h.path}`))],
    draws: (parts) =>
      parts.some((p) => {
        const f = byPath.get(p.file);
        if (!f) return false;
        if (MARKUP_FILE.test(p.file))
          return markupIn(f.base, p.oldStart, p.oldEnd) || markupIn(f.branch, p.start, p.end);
        const was = linesIn(f.base, p.oldStart, p.oldEnd);
        const now = linesIn(f.branch, p.start, p.end);
        const { base, branch } = versionsOf(f);
        return !!(
          (now.length && branch?.writesElement(p.start, p.end, was)) ||
          (was.length && base?.writesElement(p.oldStart, p.oldEnd, now))
        );
      }),
  };
}

const linesIn = (text: string | null, from: number, to: number): string[] =>
  (text ?? "").split("\n").slice(Math.max(from, 1) - 1, Math.max(to, 0));

/** Of a page written as markup: one of the lines is neither its script nor its style. */
function markupIn(text: string | null, from: number, to: number): boolean {
  return linesIn(only(text ?? "", "markup"), from, to).some((l) => l.trim());
}
