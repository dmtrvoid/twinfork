// A screen with no address of its own, as the code draws it: a dialog the changed lines stand in, and what it is called on
// screen — its own label or heading. Read from the markup, never guessed from a file's name. The keeper's side (it parses).
import { parseSync } from "oxc-parser";
import { JS_FILE, lineStarts } from "./scopes.js";

export interface Screen {
  kind: "dialog";
  /** Its words on screen; null — it has none written. */
  name: string | null;
}

type Node = { type: string; start: number; end: number; [k: string]: unknown };

const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string";

function* walk(n: Node): Generator<Node> {
  yield n;
  for (const [k, v] of Object.entries(n)) {
    if (k === "parent") continue;
    for (const c of Array.isArray(v) ? v : [v]) if (isNode(c)) yield* walk(c);
  }
}

/** A library's dialog by the name everybody gives it: `<Dialog>`, `<ModalContent>`, `<AlertDialog.Content>`, `<Sheet>`. */
const DIALOG_TAG = /^(?:Alert)?(?:Dialog|Modal|Drawer|Sheet)(?:Content|Root|Portal)?$/;
const HEADING = /^(?:h[1-6]|(?:Alert)?(?:Dialog|Modal|Drawer|Sheet)?(?:Title|Heading))$/;

const tagOf = (el: Node): string => {
  let n = (el.openingElement as Node).name as Node;
  let root = n;
  while (root.type === "JSXMemberExpression") root = root.object as Node;
  if (n.type === "JSXMemberExpression") {
    // `Dialog.Content`: the family says what it is, the part — which of its elements.
    const part = String((n.property as Node).name);
    return /^(?:Content|Root|Portal)$/.test(part) ? String(root.name) : part;
  }
  n = root;
  return String(n.name ?? "");
};

const attr = (el: Node, name: string): string | null => {
  const a = (((el.openingElement as Node).attributes as Node[]) ?? []).find(
    (x) => x.type === "JSXAttribute" && (x.name as Node).name === name,
  );
  const v = a?.value as Node | null | undefined;
  return v?.type === "Literal" && typeof v.value === "string" ? v.value : null;
};

const isDialog = (el: Node): boolean => {
  const role = attr(el, "role");
  return (
    role === "dialog" ||
    role === "alertdialog" ||
    tagOf(el) === "dialog" ||
    DIALOG_TAG.test(tagOf(el))
  );
};

const textOf = (el: Node): string =>
  ((el.children as Node[]) ?? [])
    .flatMap((c) => (c.type === "JSXText" ? [String(c.value)] : []))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

function nameOf(el: Node): string | null {
  const said = attr(el, "aria-label") ?? attr(el, "title");
  if (said) return said;
  for (const n of walk(el)) {
    if (n.type !== "JSXElement" || !HEADING.test(tagOf(n))) continue;
    const text = textOf(n);
    if (text) return text;
  }
  return null;
}

/** A file that draws a dialog, read once for every question of it. */
export interface Dialogs {
  text: string;
  body: Node[];
  dialogs: Node[];
}

const DRAWS_DIALOG = /role=["'](?:alert)?dialog|<dialog\b|<(?:Alert)?(?:Dialog|Modal|Drawer|Sheet)/;

/** Null — it draws none. */
export function dialogsOf(path: string, text: string): Dialogs | null {
  if (!JS_FILE.test(path) || !DRAWS_DIALOG.test(text)) return null;
  let program: Node;
  try {
    program = parseSync(path, text).program as unknown as Node;
  } catch {
    return null;
  }
  const dialogs = [...walk(program)].filter((n) => n.type === "JSXElement" && isDialog(n));
  return dialogs.length ? { text, body: (program.body as Node[]) ?? [], dialogs } : null;
}

/**
 * The dialog of the file every one of these lines — or every place that says the words — stands in; null — one of them stands
 * outside, or there is none. A component of the file drawn in its dialog alone stands in it too.
 */
export function screenAround(
  file: Dialogs | null,
  at: { lines: ReadonlyArray<readonly [number, number]> } | { says: RegExp },
): Screen | null {
  if (!file) return null;
  const { text, body, dialogs } = file;
  const starts = lineStarts(text);
  const spots: Array<[number, number]> =
    "lines" in at
      ? at.lines.flatMap(([a, b]) => {
          const [from, to] = [starts[a - 1] ?? 0, (starts[b] ?? text.length + 1) - 1];
          // Of each statement its own lines: a comment above it, a blank line, an import stand nowhere themselves.
          return body.flatMap((st): Array<[number, number]> => {
            const [x, y] = [Math.max(from, st.start), Math.min(to, st.end)];
            const said = text.slice(x, y);
            if (st.type === "ImportDeclaration" || x >= y || !said.trim()) return [];
            return [[x + said.length - said.trimStart().length, y]];
          });
        })
      : spotsOf(text, at.says, body);
  const functions = body.flatMap((st) => {
    const d = (st.declaration as Node | null | undefined) ?? st;
    const id = d.id as Node | null | undefined;
    return d.type === "FunctionDeclaration" && id ? [{ name: String(id.name), node: st }] : [];
  });
  const around = (from: number, to: number, left: number): Node | null => {
    const own = dialogs.filter((d) => d.start <= from && d.end >= to).at(0);
    if (own) return own;
    const fn = functions.find((f) => f.node.start <= from && f.node.end >= to);
    if (!fn || left === 0) return null;
    // Its own name at its declaration is no use of it.
    const uses = spotsOf(text, new RegExp(`(?<![\\w$.])${fn.name}(?![\\w$])`), body).filter(
      ([a]) => a < fn.node.start || a >= fn.node.end,
    );
    const held = uses.map(([a, b]) => around(a, b, left - 1));
    return uses.length && held.every((h) => h && h === held[0]) ? (held[0] ?? null) : null;
  };
  if (!spots.length) return null;
  const found = spots.map(([a, b]) => around(a, b, 3));
  const [first] = found;
  return first && found.every((f) => f === first) ? { kind: "dialog", name: nameOf(first) } : null;
}

/** Where the text says it, the imports aside. */
function spotsOf(text: string, re: RegExp, body: readonly Node[]): Array<[number, number]> {
  const imports = body.filter((s) => s.type === "ImportDeclaration");
  return [...text.matchAll(new RegExp(re.source, `${re.flags.replace("g", "")}g`))].flatMap((m) => {
    const [a, b] = [m.index, m.index + m[0].length];
    return imports.some((i) => i.start <= a && b <= i.end) ? [] : [[a, b] as [number, number]];
  });
}
