// Which lines of a module an answer of the server is made by, when its route stands in another file: from the names the route's
// handler uses, by the imports, to what of the module goes out under them — a function, and the constants and functions of the
// module it reads, however far. Every doubt is «not known» (null): then any line of the module may be a part of the answer, and
// nothing is said to be.
import { wholeWordRe } from "../text/regex.js";
import { type Module, moduleOf } from "./export-uses.js";
import type { ImportGraph } from "./graph.js";
import { lineFinder } from "./scopes.js";

export interface Range {
  from: number;
  to: number;
}

type Statement = Module["statements"][number];

/** What goes out of a module by `module.exports = …` alone: a name of this file's, no export is called so. */
export const WHOLE = "module.exports";
const WHOLE_SET = /^module\.exports\s*=[^=]/;

/** A name's value changed in place, or given anew: who does it is a part of what its readers make. */
const writesTo = (name: string): RegExp => {
  const n = name.replace(/\$/g, "\\$");
  return new RegExp(
    `(?<![\\w$.])${n}(?:\\s*(?:\\.[\\w$]+|\\[[^\\]]*\\])*\\s*(?:[-+*/%&|^?]{0,3}=(?![=>])|\\+\\+|--)|(?:\\.[\\w$]+)*\\.(?:push|pop|shift|unshift|splice|sort|reverse|fill|set|add|delete|clear)\\()|Object\\.assign\\(\\s*${n}(?![\\w$])|delete\\s+${n}[.[]`,
  );
};

/** An import, `const { a } = require("./b")` among them: what it brings runs where it came from. */
const brings = (s: Statement): boolean =>
  !!s.brings || /^(?:const|let|var)\s[^=]+=\s*require\(/.test(s.text);

const says = (s: Pick<Statement, "text">, names: readonly string[]) =>
  names.some((n) => wholeWordRe(n).test(s.text));

/** The statements of a module that run with those of `from`: what they name of the module's own, and what writes to it, however far. */
function withAll(module: Module, from: readonly Statement[]): Set<Statement> {
  const out = new Set(from);
  for (const s of out)
    for (const other of module.statements)
      if (says(s, other.binds) || (other.binds.length && writes(other, s))) out.add(other);
  return out;
}

const writes = (by: Statement, to: Statement) => to.binds.some((n) => writesTo(n).test(by.text));

/**
 * What the module runs of them as it loads (`Article.belongsTo(User)`): a part of what they make, and the way to nothing more —
 * one `router` is named by every route of the file.
 */
const atLoad = (module: Module, run: ReadonlySet<Statement>): Statement[] => {
  const names = [...run].flatMap((s) => s.binds);
  return module.statements.filter((s) => !s.binds.length && !s.brings && says(s, names));
};

/** The statements `take` goes out by; null — it is not known which. */
function exported(module: Module, take: string): Statement[] | null {
  if (take === WHOLE) {
    const whole = module.statements.filter((s) => WHOLE_SET.test(s.text));
    return whole.length ? whole : null;
  }
  const local = module.exports.find((e) => e.as === take)?.local;
  const found = module.statements.filter((s) => local !== undefined && s.binds.includes(local));
  return found.length ? found : null;
}

const rangesOf = (text: string, statements: Iterable<Statement>): Range[] => {
  const lineOf = lineFinder(text);
  return [...statements].map((s) => ({ from: lineOf(s.start), to: lineOf(s.end - 1) }));
};

/** The lines of the module at `path` that run when these exports of it are used; null — not known. */
export function linesOfExports(
  path: string,
  text: string,
  takes: readonly string[],
): Range[] | null {
  const module = moduleOf(path, text);
  if (!module) return null;
  const from: Statement[] = [];
  for (const take of takes) {
    const found = exported(module, take);
    if (!found) return null;
    from.push(...found);
  }
  const run = withAll(module, from);
  return rangesOf(text, [...run, ...atLoad(module, run)]);
}

/** The lines of constants the code `body` of the module at `path` reads, itself and through one another. */
export function constantsRead(path: string, text: string, body: string): Range[] {
  const module = moduleOf(path, text);
  if (!module) return [];
  // What holds a function is read by its functions' names (the caller does): the rest of it is not this code's.
  const plain = module.statements.filter((s) => s.binds.length && !s.brings && !s.runs);
  const read = plain.filter((s) => says({ text: body }, s.binds));
  const out = new Set(read);
  for (const s of out) for (const o of plain) if (!out.has(o) && says(s, o.binds)) out.add(o);
  return rangesOf(text, out);
}

/**
 * The exports of `target` the code `text` of the file `path` comes to, by imports, through the files between. Null — not known: a
 * name for the whole of a module with many exports used as a whole, a file that is not read, or no name at all.
 */
export function exportsReached(
  graph: ImportGraph,
  read: (path: string) => string | null,
  path: string,
  text: string,
  target: string,
): string[] | null {
  const out = new Set<string>();
  const seen = new Set<string>();
  let known = true;
  /** Code of a file: every import it names leads on. */
  const follow = (file: string, code: string) => {
    for (const edge of graph.nodes.get(file)?.imports ?? []) {
      if (edge.as !== undefined) continue;
      for (const [i, name] of edge.names.entries()) {
        if (!wholeWordRe(name).test(code)) continue;
        const take = edge.takes?.[i];
        if (take !== undefined) into(edge.to, [take]);
        else into(edge.to, membersOf(name, code));
      }
    }
  };
  const into = (file: string, takes: readonly string[] | null) => {
    if (file === target && !takes) known = false;
    for (const take of takes ?? [""]) {
      const key = `${file}␟${take}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (file === target) {
        out.add(take);
        continue;
      }
      const source = read(file);
      const module = source === null ? null : moduleOf(file, source);
      if (!module) continue;
      // Passed on under this name from another module, or under every name of it.
      for (const e of graph.nodes.get(file)?.imports ?? [])
        if (e.as === "*") into(e.to, takes && [take]);
        else if (e.as !== undefined && (!takes || e.as === take)) into(e.to, e.takes ?? null);
      // Brought here and given away under this name.
      const local = module.exports.find((e) => e.as === take)?.local;
      const from = local === undefined ? undefined : graph.importOf(file, local);
      if (from) {
        into(from.to, [from.take ?? WHOLE]);
        continue;
      }
      const found = takes ? exported(module, take) : null;
      // Not known which of it: any of it.
      for (const s of found ? withAll(module, found) : module.statements)
        if (!brings(s)) follow(file, s.text);
    }
  };
  const module = moduleOf(path, read(path) ?? "");
  follow(path, text);
  // What the code names of its own file leads on as well.
  const named = module?.statements.filter((s) => s.binds.length && says({ text }, s.binds)) ?? [];
  if (module) for (const s of withAll(module, named)) if (!brings(s)) follow(path, s.text);
  return known && out.size ? [...out].sort() : null;
}

/** `articles.feed`, `articles.list`: what is taken of a module named as a whole; the whole itself, called or handed on — WHOLE. */
function membersOf(name: string, code: string): string[] | null {
  const n = name.replace(/\$/g, "\\$");
  const all = [
    ...code.matchAll(new RegExp(`(?<![\\w$.])${n}(?![\\w$])(?:\\s*\\.\\s*([\\w$]+))?`, "g")),
  ];
  return [...new Set(all.map((m) => m[1] ?? WHOLE))];
}
