// Marks in the branch's changed code, on the search port only (ProxyRegistry.searchView): a served module is handed to the
// hidden page with a call put at the start of each piece of code an edit's lines are in, so that the page can say which of them
// ran after a press. Twinfork does not touch the project: the module is what the dev server answered, changed on its way to a
// page nobody sees; the versions on screen get it as it is. A module that cannot be read surely goes as it came. Pure.
import { SourceMap, type SourceMapping } from "node:module";
import { parseSync } from "oxc-parser";
import { MARK } from "../compare/protocol.js";

/** Lines of a file an edit has (both ends in), and what they are told by when they run. */
export interface MarkedLines {
  id: string;
  from: number;
  to: number;
}

type Node = { type: string; start: number; end: number; [k: string]: unknown };
/** A piece of code that runs or does not as a whole: a function's body, an arm of a condition. */
interface Arm {
  node: Node;
  /** A statement's place, or an expression's: how a call is put before it. */
  as: "block" | "statement" | "statements" | "expression";
}

const INLINE_MAP = /\/\/[#@] sourceMappingURL=data:application\/json[^,]*;base64,([\w+/=]+)\s*$/;

export function withMarks(code: string, lines: readonly MarkedLines[]): string | null {
  const found = INLINE_MAP.exec(code);
  if (!found?.[1] || !lines.length) return null;
  try {
    const json = JSON.parse(Buffer.from(found[1], "base64").toString("utf8"));
    const parsed = parseSync("module.js", code, { sourceType: "module" });
    if (parsed.errors.length) return null;
    const starts = lineStarts(code);
    const map = new SourceMap(json);
    const lineOf = (at: number): number | null => {
      const n = lineAt(starts, at);
      const e = map.findEntry(n, at - (starts[n] as number)) as Partial<SourceMapping>;
      // What the build added (a hot reload's lines) is of no line of the source.
      return e.originalLine === undefined || e.generatedLine !== n ? null : e.originalLine + 1;
    };
    const { arms: all, labels } = armsIn(parsed.program as unknown as Node);
    const arms = all.map((a) => ({
      ...a,
      from: lineOf(a.node.start),
      to: lineOf(a.node.end - 1),
    }));
    const puts: Put[] = [];
    // `case "a":` led to by other labels too: that the code under it ran does not say by which.
    const shared = new Set(labels.map((n) => lineOf(n.start)));
    for (const { id, from, to } of lines) {
      if (from === to && shared.has(from)) continue;
      for (const arm of armsOf(arms, from, to)) puts.push(...callIn(arm, id));
    }
    if (!puts.length) return null;
    return insert(code, found.index, json, starts, puts);
  } catch {
    return null;
  }
}

type Placed = Arm & { from: number | null; to: number | null };

/** What new code the lines begin — the outermost pieces that start in them —, else the innermost piece they are in. */
function armsOf(arms: readonly Placed[], from: number, to: number): Placed[] {
  const within = (a: Placed) => a.from !== null && a.from >= from && a.from <= to;
  const begun = arms.filter(within);
  const outer = begun.filter(
    (a) => !begun.some((b) => b !== a && b.node.start <= a.node.start && b.node.end >= a.node.end),
  );
  if (outer.length) return outer;
  const around = arms
    .filter((a) => a.from !== null && a.to !== null && a.from <= from && a.to >= to)
    .sort((a, b) => a.node.end - a.node.start - (b.node.end - b.node.start))[0];
  return around ? [around] : [];
}

const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string";

function armsIn(program: Node): { arms: Arm[]; labels: Node[] } {
  const out: Arm[] = [];
  const labels: Node[] = [];
  const statement = (v: unknown) => {
    if (isNode(v)) out.push({ node: v, as: v.type === "BlockStatement" ? "block" : "statement" });
  };
  const expression = (v: unknown) => {
    if (isNode(v)) out.push({ node: v, as: "expression" });
  };
  const walk = (n: Node) => {
    if (n.type === "SwitchStatement") {
      const cases = (n.cases as Node[]) ?? [];
      const empty = (c: Node | undefined) => !!c && !(c.consequent as Node[]).length;
      for (const [i, c] of cases.entries())
        if (isNode(c.test) && (empty(c) || empty(cases[i - 1]))) labels.push(c.test);
    }
    if (/^(?:Function(?:Declaration|Expression)|ArrowFunctionExpression)$/.test(n.type)) {
      const body = n.body as Node | null;
      if (body?.type === "BlockStatement" || body?.type === "FunctionBody")
        out.push({ node: body, as: "block" });
      else expression(body);
    } else if (n.type === "IfStatement") {
      statement(n.consequent);
      if (isNode(n.alternate) && n.alternate.type !== "IfStatement") statement(n.alternate);
    } else if (n.type === "ConditionalExpression") {
      expression(n.consequent);
      expression(n.alternate);
    } else if (n.type === "LogicalExpression") expression(n.right);
    else if (n.type === "SwitchCase") {
      const body = (n.consequent as Node[]) ?? [];
      const [first, last] = [body[0], body.at(-1)];
      if (first && last)
        out.push({
          node: { type: "Statements", start: first.start, end: last.end },
          as: "statements",
        });
    } else if (n.type === "CatchClause") statement(n.body);
    for (const v of Object.values(n)) {
      if (isNode(v)) walk(v);
      else if (Array.isArray(v)) for (const x of v) if (isNode(x)) walk(x);
    }
  };
  walk(program);
  return { arms: out, labels };
}

interface Put {
  at: number;
  text: string;
}

function callIn({ node, as }: Arm, id: string): Put[] {
  const call = `globalThis.${MARK}?.(${JSON.stringify(id)})`;
  if (as === "expression")
    return [
      { at: node.start, text: `(${call},` },
      { at: node.end, text: ")" },
    ];
  if (as === "statements") return [{ at: node.start, text: `${call};` }];
  if (as === "statement")
    return [
      { at: node.start, text: `{${call};` },
      { at: node.end, text: "}" },
    ];
  // A directive stays the first thing of its function.
  const body = (Array.isArray(node.body) ? node.body : []) as Node[];
  const said = body
    .filter((s) => s.type === "ExpressionStatement" && typeof s.directive === "string")
    .at(-1);
  return [{ at: said ? said.end : node.start + 1, text: `;${call};` }];
}

/** The module with the calls in it, and its map moved by them: where each element is written is read off the map. */
function insert(
  code: string,
  until: number,
  json: { mappings: string },
  starts: number[],
  puts: Put[],
): string {
  const sorted = puts.map((p, i) => ({ ...p, i })).sort((a, b) => a.at - b.at || a.i - b.i);
  let out = "";
  let from = 0;
  const lines = json.mappings.split(";");
  /** Put on this line so far: the next of it stands that much further. */
  const moved = new Map<number, number>();
  for (const { at, text } of sorted) {
    out += code.slice(from, at) + text;
    from = at;
    const n = lineAt(starts, at);
    const before = moved.get(n) ?? 0;
    lines[n] = movedFrom(lines[n] ?? "", at - (starts[n] as number) + before, text.length);
    moved.set(n, before + text.length);
  }
  const map = Buffer.from(JSON.stringify({ ...json, mappings: lines.join(";") })).toString(
    "base64",
  );
  return `${out}${code.slice(from, until)}//# sourceMappingURL=data:application/json;base64,${map}\n`;
}

/** A line of mappings whose segments from `column` on stand `by` further: the first field of each is counted from the one before. */
function movedFrom(line: string, column: number, by: number): string {
  if (!line) return line;
  const segments = line.split(",");
  let at = 0;
  for (const [i, s] of segments.entries()) {
    const { value, length } = readVlq(s);
    at += value;
    if (at < column) continue;
    segments[i] = writeVlq(value + by) + s.slice(length);
    break;
  }
  return segments.join(",");
}

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function readVlq(s: string): { value: number; length: number } {
  let value = 0;
  let length = 0;
  for (let shift = 0; ; shift += 5) {
    const d = DIGITS.indexOf(s[length++] ?? "A");
    value |= (d & 31) << shift;
    if (!(d & 32)) break;
  }
  return { value: value & 1 ? -(value >> 1) : value >> 1, length };
}

function writeVlq(n: number): string {
  let v = n < 0 ? (-n << 1) | 1 : n << 1;
  let out = "";
  do {
    const d = v & 31;
    v >>>= 5;
    out += DIGITS[v ? d | 32 : d];
  } while (v);
  return out;
}

function lineStarts(code: string): number[] {
  const out = [0];
  for (let i = code.indexOf("\n"); i >= 0; i = code.indexOf("\n", i + 1)) out.push(i + 1);
  return out;
}

/** The line (from 0) an offset is on. */
function lineAt(starts: readonly number[], at: number): number {
  let [a, b] = [0, starts.length - 1];
  while (a < b) {
    const mid = (a + b + 1) >> 1;
    if ((starts[mid] as number) <= at) a = mid;
    else b = mid - 1;
  }
  return a;
}
