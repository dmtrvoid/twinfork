// Canonical structural shape of a JSON value: what the response looks like, never what it
// holds. Two bodies with the same fields and types give the same string, so a changed
// value (a new task title, another timestamp) is not a change, while a renamed field,
// an array turned into an object or a number turned into a string is.
//
// Grammar: shape := prim | "{" (key ":" shape)* "}" | "[" (shape ("|" shape)*)? "]"
// Object keys are sorted; the element shapes of an array are a deduplicated sorted union.

import { MAX_STREAM_SHAPE } from "../text/rules.js";

const MAX_DEPTH = 24;
const IDENT = /^[A-Za-z_$][\w$]*$/;

/** The shape of an array whose items have these shapes. */
const arrayShape = (items: Iterable<string>) => `[${[...new Set(items)].sort().join("|")}]`;

/** The shape of an object with these fields (name → its value's shape). */
function objectShape(fields: Map<string, string>): string {
  const parts = [...fields.keys()].sort().map((k) => {
    const name = IDENT.test(k) ? k : JSON.stringify(k);
    return `${name}:${fields.get(k)}`;
  });
  return `{${parts.join(",")}}`;
}

/** A value that is not a container, at `depth`. */
function leafShape(value: unknown, depth: number): string {
  if (value === null || value === undefined) return "null";
  if (depth > MAX_DEPTH) return "any";
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? typeof value
    : "any";
}

export function jsonShape(value: unknown, depth = 0): string {
  if (value === null || value === undefined || typeof value !== "object") {
    return leafShape(value, depth);
  }
  if (depth > MAX_DEPTH) return "any";
  if (Array.isArray(value)) return arrayShape(value.map((v) => jsonShape(v, depth + 1)));
  const fields = new Map<string, string>();
  for (const k of Object.keys(value)) {
    fields.set(k, jsonShape((value as Record<string, unknown>)[k], depth + 1));
  }
  return objectShape(fields);
}

type ShapeFrame =
  | { array: true; items: Set<string>; held: number }
  | { array: false; fields: Map<string, string>; key: string; held: number }
  /** A container deeper than MAX_DEPTH: «any», whatever it holds. */
  | { array: null; held: 0 };

/**
 * jsonShape of a value read as a stream (src/proxy/json-reader.ts gives the events): the same string,
 * built as the containers close — an array keeps the distinct shapes of its items, never the items.
 * A RangeError when the shape grows past MAX_STREAM_SHAPE characters (an object keyed by ids, a
 * hundred thousand of them): too large to tell.
 */
export class StreamShape {
  private readonly frames: ShapeFrame[] = [];
  private held = 0;
  private shape: string | null = null;

  open(array: boolean): void {
    const deep = this.frames.length > MAX_DEPTH || this.frames.at(-1)?.array === null;
    this.frames.push(
      deep
        ? { array: null, held: 0 }
        : array
          ? { array: true, items: new Set(), held: 0 }
          : { array: false, fields: new Map(), key: "", held: 0 },
    );
  }

  key(name: string): void {
    const f = this.frames.at(-1);
    if (f?.array === false) f.key = name;
  }

  value(v: string | number | boolean | null): void {
    this.put(leafShape(v, this.frames.length));
  }

  close(): void {
    const f = this.frames.pop();
    if (!f) return;
    this.held -= f.held;
    this.put(f.array === null ? "any" : f.array ? arrayShape(f.items) : objectShape(f.fields));
  }

  /** The shape of the whole value, once it ended. */
  result(): string | null {
    return this.shape;
  }

  private put(shape: string) {
    const f = this.frames.at(-1);
    if (!f) {
      this.shape = shape;
      return;
    }
    if (f.array === null) return;
    let grew = 0;
    if (f.array) {
      if (!f.items.has(shape)) {
        f.items.add(shape);
        grew = shape.length + 1;
      }
    } else {
      const old = f.fields.get(f.key);
      f.fields.set(f.key, shape);
      grew = shape.length - (old === undefined ? -f.key.length - 2 : old.length);
    }
    f.held += grew;
    this.held += grew;
    if (this.held > MAX_STREAM_SHAPE) throw new RangeError("the shape is over the limit");
  }
}

/** A shape string read back as a tree (noise.ts walks it). */
export type Node =
  | { k: "prim"; name: string }
  | { k: "obj"; fields: Map<string, Node> }
  | { k: "arr"; items: Node[] };

/** The shape string of a tree: `parse` undone. */
export function print(n: Node): string {
  if (n.k === "prim") return n.name;
  if (n.k === "arr") return arrayShape(n.items.map(print));
  return objectShape(new Map([...n.fields].map(([k, v]) => [k, print(v)])));
}

export function parse(shape: string): Node {
  let i = 0;
  const node = (): Node => {
    if (shape[i] === "{") {
      i++;
      const fields = new Map<string, Node>();
      while (shape[i] !== "}" && i < shape.length) {
        let key: string;
        if (shape[i] === '"') {
          let j = i + 1;
          while (j < shape.length && shape[j] !== '"') j += shape[j] === "\\" ? 2 : 1;
          key = JSON.parse(shape.slice(i, j + 1)) as string;
          i = j + 1;
        } else {
          const m = /^[^:]+/.exec(shape.slice(i));
          key = m?.[0] ?? "";
          i += key.length;
        }
        i++; // ":"
        fields.set(key, node());
        if (shape[i] === ",") i++;
      }
      i++;
      return { k: "obj", fields };
    }
    if (shape[i] === "[") {
      i++;
      const items: Node[] = [];
      while (shape[i] !== "]" && i < shape.length) {
        items.push(node());
        if (shape[i] === "|") i++;
      }
      i++;
      return { k: "arr", items };
    }
    const m = /^[^,|\]}]+/.exec(shape.slice(i));
    const name = m?.[0] ?? "any";
    i += name.length;
    return { k: "prim", name };
  };
  return node();
}

/** Equal shapes; an empty array matches any array (a list that was empty is data, not form). */
export function same(a: Node, b: Node): boolean {
  if (a.k === "prim" && b.k === "prim") return a.name === b.name;
  if (a.k === "obj" && b.k === "obj") {
    if (a.fields.size !== b.fields.size) return false;
    for (const [key, v] of a.fields) {
      const w = b.fields.get(key);
      if (!w || !same(v, w)) return false;
    }
    return true;
  }
  if (a.k === "arr" && b.k === "arr") {
    if (!a.items.length || !b.items.length) return true;
    return (
      a.items.every((x) => b.items.some((y) => same(x, y))) &&
      b.items.every((y) => a.items.some((x) => same(x, y)))
    );
  }
  return false;
}

/** Do two shapes differ in structure (an empty array is compatible with any array)? */
export function shapesDiffer(before: string, after: string): boolean {
  return before !== after && !same(parse(before), parse(after));
}

function describe(n: Node): string {
  if (n.k === "prim") return n.name;
  if (n.k === "arr") return "array";
  const keys = [...n.fields.keys()];
  return `object {${keys.slice(0, 4).join(", ")}${keys.length > 4 ? ", …" : ""}}`;
}

/** Top-level kind in the portal's language, for the short before/after labels. */
export function shapeLabel(shape: string): string {
  const n = parse(shape);
  if (n.k === "obj") return "object";
  if (n.k === "arr") return "array";
  return n.name;
}

/** One change of a shape in words; `lost` — the name of the field it removed. */
interface Change {
  text: string;
  lost?: string;
}

function changes(a: Node, b: Node, path: string): Change[] {
  const at = path ? `${path}: ` : "";
  if (a.k !== b.k) return [{ text: `${at}${describe(a)} → ${describe(b)}` }];
  if (a.k === "prim" && b.k === "prim") {
    return a.name === b.name ? [] : [{ text: `${at}${a.name} → ${b.name}` }];
  }
  if (a.k === "obj" && b.k === "obj") return fieldChanges([a], [b], path);
  if (a.k === "arr" && b.k === "arr") {
    if (!a.items.length || !b.items.length) return [];
    const [x, y] = [a.items[0], b.items[0]];
    if (a.items.length === 1 && b.items.length === 1 && x && y) return changes(x, y, `${path}[]`);
    if (same(a, b)) return [];
    // Rows of objects whose shapes differ by a value null in some of them —
    // a field renamed is said by the fields of all the rows, not hidden in «object {…} | object {…}».
    const objects = (n: Node[]) => n.every((i) => i.k === "obj") && (n as ObjNode[]);
    const [xs, ys] = [objects(a.items), objects(b.items)];
    const byFields = xs && ys ? fieldChanges(xs, ys, `${path}[]`) : [];
    if (byFields.length) return byFields;
    return [
      {
        text: `${at}items ${a.items.map(describe).join(" | ")} → ${b.items.map(describe).join(" | ")}`,
      },
    ];
  }
  return [];
}

type ObjNode = Extract<Node, { k: "obj" }>;

/**
 * The fields of objects of one place (the rows of a list: several shapes): those gone from every one, those new in every one,
 * and the change of a field that has one shape on each side; one with several shapes on a side (null in some rows) is data.
 */
function fieldChanges(as: ObjNode[], bs: ObjNode[], path: string): Change[] {
  const at2 = (key: string) => (path ? `${path}.${key}` : key);
  const shapesOf = (os: ObjNode[]) => {
    const out = new Map<string, Node[]>();
    for (const o of os) for (const [k, v] of o.fields) out.set(k, [...(out.get(k) ?? []), v]);
    return out;
  };
  const [a, b] = [shapesOf(as), shapesOf(bs)];
  const out: Change[] = [];
  for (const key of a.keys())
    if (!b.has(key)) out.push({ text: `field ${at2(key)} removed`, lost: key });
  for (const key of b.keys()) if (!a.has(key)) out.push({ text: `new field ${at2(key)}` });
  for (const [key, vs] of a) {
    const ws = b.get(key);
    const [v, w] = [one(vs), ws && one(ws)];
    if (v && w) out.push(...changes(v, w, at2(key)));
  }
  return out;
}

/** The shape of a field when all its rows have the same one; null — they differ. */
function one(ns: Node[]): Node | null {
  const [first] = ns;
  return first && ns.every((n) => same(n, first)) ? first : null;
}

/**
 * What differs between two shapes, parsed and diffed once: `text` — short words («array → object {items}», «field assignee removed»,
 * «new field dueDate», «status: string → number»), at most three changes, empty when the shapes do not differ; `lost` —
 * The names of the fields the answer no longer has (`field … removed`), at any depth, in order, each once — what a client
 * that still reads one of them gets undefined for. Not capped like the words.
 */
export function shapeChange(before: string, after: string): { text: string; lost: string[] } {
  const all = changes(parse(before), parse(after), "");
  const shown = all
    .slice(0, 3)
    .map((c) => c.text)
    .join("; ");
  const lost = all.flatMap((c) => (c.lost ? [c.lost] : []));
  return {
    text: all.length > 3 ? `${shown} and ${all.length - 3} more` : shown,
    lost: [...new Set(lost)],
  };
}

/** The words of `shapeChange`. */
export function describeShapeChange(before: string, after: string): string {
  return shapeChange(before, after).text;
}

/** The lost field names of `shapeChange`. */
export function lostFieldsOf(before: string, after: string): string[] {
  return shapeChange(before, after).lost;
}
