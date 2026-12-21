// The pieces of a changed JSON file (edit-piece.ts): a value by its path in the file — a section that came whole is one piece.
// The same path in the files of other languages is one text. The keeper's side only: it parses with oxc-parser.
import { childrenOf } from "./edit-names.js";
import {
  type Around,
  changedLines,
  type EditedFile,
  newPiece,
  type Piece,
  type Side,
} from "./edit-piece.js";
import { parsed } from "./parsed-edit.js";
import { lineFinder, type Node } from "./scopes.js";

interface Value {
  path: string;
  /** Its own key, for who reads it in the code; none — a value of a list. */
  key?: string;
  from: number;
  to: number;
}

/** `en`, `pt-BR`, `zh_Hant`. */
const LANGUAGE = /^[a-z]{2,3}(?:[-_][A-Za-z]{2,4})?$/;

/** The texts of one screen in every language: `i18n/de.json` and `i18n/en.json`, `locales/de/cart.json` and `…/en/cart.json`. */
function textsOf(path: string): string | null {
  const parts = path.replace(/\.json$/, "").split("/");
  const at = [parts.length - 1, parts.length - 2].find((i) => LANGUAGE.test(parts[i] ?? ""));
  if (at === undefined) return null;
  return [...parts.slice(0, at), "*", ...parts.slice(at + 1)].join("/");
}

/** The values of a JSON text with their lines, outer before inner; null — it does not parse. */
function valuesOf(text: string): Value[] | null {
  // Brackets on lines of their own would move the numbers: the first one stands on the first line.
  const file = parsed("a.js", `(${text}\n)`);
  if (!file) return null;
  const lineOf = lineFinder(`(${text}`);
  const out: Value[] = [];
  const add = (n: Node, path: string, key?: string) =>
    out.push({
      path,
      from: lineOf(n.start),
      to: lineOf(n.end - 1),
      ...(key === undefined ? {} : { key }),
    });
  const walk = (n: Node, path: string): void => {
    if (n.type === "ObjectExpression")
      for (const p of n.properties as Node[]) {
        const key = String((p.key as Node).value ?? (p.key as Node).name);
        add(p, `${path}/${key}`, key);
        walk(p.value as Node, `${path}/${key}`);
      }
    else if (n.type === "ArrayExpression")
      (n.elements as Node[]).forEach((e, i) => {
        add(e, `${path}/${i}`);
        walk(e, `${path}/${i}`);
      });
    else for (const [, c] of childrenOf(n)) walk(c, path);
  };
  walk(file.program, "");
  return out;
}

/** The pieces of a JSON file; null — a version of it does not parse. */
export function jsonPieces(f: EditedFile, around: Around): Piece[] | null {
  if (f.base === null || f.branch === null) {
    const p = newPiece(f.path);
    const side = f.base === null ? "+" : "-";
    for (const n of changedLines(f, "+").keys()) p.now.add(n);
    for (const n of changedLines(f, "-").keys()) p.was.add(n);
    p.gives.add(`${side}x:${f.path}:default`);
    return [p];
  }
  const now = valuesOf(f.branch);
  const was = valuesOf(f.base);
  if (!now || !was) return null;
  const texts = textsOf(f.path);
  const deps = /(?:^|\/)package\.json$/.test(f.path);
  const pieces = new Map<string, Piece>();
  const bare = (l: string | undefined) => (l ?? "").trim().replace(/,$/, "");
  const read = (side: Side, text: string, other: string, values: Value[]): void => {
    const lines = text.split("\n");
    const others = other.split("\n");
    const changed = changedLines(f, side);
    const there = changedLines(f, side === "+" ? "-" : "+");
    const whole = (v: Value) => {
      for (let n = v.from; n <= v.to; n++)
        if (!changed.has(n) && !/^[\s\]},]*$/.test(lines[n - 1] ?? "")) return false;
      return true;
    };
    for (const [line, hunk] of changed) {
      const said = lines[line - 1] ?? "";
      if (!said.trim()) continue;
      // A comma came to a line because another stands under it now: it is that line's edit.
      if ([...there].some(([n, h]) => h === hunk && bare(others[n - 1]) === bare(said))) continue;
      const own = values.filter((v) => v.from <= line && v.to >= line);
      const value = own.find(whole) ?? own.at(-1);
      const key = value?.path ?? `hunk ${hunk}`;
      const p = pieces.get(key) ?? newPiece(f.path);
      pieces.set(key, p);
      (side === "+" ? p.now : p.was).add(line);
      if (!value) continue;
      if (texts) p.with.add(`text:${texts}:${value.path}`);
      if (value.key === undefined) continue;
      if (deps) {
        p.takes.add(`${side}deps`);
        p.gives.add(`${side}dep:${value.key}`);
      } else if (around.fresh(side, value.key)) p.gives.add(`${side}j:${value.key}`);
    }
  };
  read("+", f.branch, f.base, now);
  read("-", f.base, f.branch, was);
  return [...pieces.values()];
}
