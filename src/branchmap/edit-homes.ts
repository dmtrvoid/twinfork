// Where a name a module gives out is declared, among the changed files: through `export * from "./count"` of an index to the
// file behind it. The index declares nothing: what reads the name through it is of that file's edit, not of the index's line.
import type { Around, EditedFile, Side } from "./edit-piece.js";
import { parsed } from "./parsed-edit.js";
import { JS_FILE, type Node } from "./scopes.js";

interface Gives {
  /** The names it gives out itself. */
  names: ReadonlySet<string>;
  /** The modules it hands on whole. */
  stars: readonly string[];
}

/** `Around.homeOf` and `Around.behind` of a diff. */
export function homesOf(
  files: readonly EditedFile[],
  moduleOf: Around["moduleOf"],
): Pick<Around, "homeOf" | "behind"> {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const read = new Map<string, Gives | null>();
  const givesOf = (side: Side, path: string): Gives | null => {
    const key = side + path;
    const had = read.get(key);
    if (had !== undefined) return had;
    const f = byPath.get(path);
    const text = side === "+" ? f?.branch : f?.base;
    const file = text && JS_FILE.test(path) ? parsed(path, text) : null;
    const gives = file && {
      names: new Set(file.exported),
      stars: (file.program.body as Node[])
        .filter((n) => n.type === "ExportAllDeclaration" && !n.exported)
        .map((n) => String((n.source as Node).value)),
    };
    read.set(key, gives);
    return gives;
  };
  const known = new Map<string, string[]>();
  const behind = (side: Side, path: string): string[] => {
    const had = known.get(side + path);
    if (had) return had;
    const out = new Set([path]);
    // A set walks what is added to it on the way.
    for (const at of out)
      for (const star of givesOf(side, at)?.stars ?? []) {
        const file = moduleOf(at, star);
        if (file) out.add(file);
      }
    known.set(side + path, [...out]);
    return [...out];
  };
  return {
    behind,
    // `export *` hands on no default.
    homeOf: (side, path, name) =>
      (name !== "default" &&
        behind(side, path).find((file) => givesOf(side, file)?.names.has(name))) ||
      path,
  };
}
