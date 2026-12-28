// The place in the code an item of the list stands for. A leaf: the keeper ties items to the branch's edits by it, the
// self-checks read it in the portal.
import { type Entry, isElement } from "../compare/list.js";
import type { SelfCheckEntry } from "../compare/self-check.js";
import { servedFile } from "../text/folders.js";
import type { MapFile } from "./types.js";

/**
 * Where in the code an entry stands, as the list knows it — read, not worked out: an element's component (the version
 * it was found in, its repo file when the branch changed it), a data root's lines; the rest say why there is none.
 */
export function codeOfEntry(e: Entry, files: readonly MapFile[]): SelfCheckEntry["code"] {
  if (isElement(e)) {
    if (e.code === undefined) return { none: "not known yet" };
    if (e.code === null) return { none: "no component of the project above it" };
    return {
      of: "element",
      side: e.item.branch !== undefined ? "branch" : "base",
      served: e.code.file,
      file: servedFile(files, e.code.file)?.path ?? null,
      line: e.code.line,
      name: e.code.name,
      ...(e.code.by ? { by: e.code.by } : {}),
      ...(e.code.inside ? { inside: true as const } : {}),
    };
  }
  if (e.kind === "data") {
    const c = e.root.code;
    if (!c) return { none: e.root.noCode ?? "no code location" };
    return {
      of: "data",
      side: "branch",
      served: c.file,
      file: c.file,
      line: c.line,
      ...(c.endLine !== undefined ? { endLine: c.endLine } : {}),
      ...(c.name ? { name: c.name } : {}),
    };
  }
  return { none: `a ${e.kind} item names no place in the code` };
}
