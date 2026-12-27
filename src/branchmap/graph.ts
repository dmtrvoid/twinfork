// The import graph of a version's web code: which file imports which, and by what local names.
// Parsed with oxc-parser, resolved with oxc-resolver (tsconfig paths, package exports, the
// `.js` → `.tsx` aliasing TypeScript projects import with). Only files inside the worktree are
// nodes; packages from node_modules are not.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, posix as pathPosix, relative, sep } from "node:path";
import { parseSync } from "oxc-parser";
import { ResolverFactory } from "oxc-resolver";
import { TEXT_FILE, textsLoadedBy } from "./loaded-texts.js";

export const SOURCE_EXT = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".cjs", ".mts", ".cts"];
const STYLE_EXT = [".css", ".scss", ".sass", ".less"];
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".turbo",
  ".git",
  ".twinfork",
  ".vite",
  ".svelte-kit",
  "bower_components",
  "site-packages",
  "venv",
]);
/** A web app larger than this is not walked further: the map gets coarser, never slow. */
export const MAX_FILES = 6000;

export interface ImportEdge {
  /** Repo-relative file it resolves to. */
  to: string;
  /** Local names this import binds (`import { A as B }` → B, default → its name). */
  names: string[];
  dynamic: boolean;
  /** The exports it takes («default» — the default one), one for each of `names`; absent — any (`* as`, `require`). */
  takes?: string[];
  /** A re-export: the name it goes out under («*» — every one, under its own). */
  as?: string;
  /** Of a dynamic import, where it is written (offset): inside a route's element it is that route's. */
  at?: number;
}

export interface GraphNode {
  path: string;
  imports: ImportEdge[];
}

/** Files that test or show the app and are no part of it. */
export const BESIDE_THE_APP = /\.(?:test|spec|stories)\.\w+$/;

export class ImportGraph {
  readonly nodes = new Map<string, GraphNode>();
  private back = new Map<string, Set<string>>();

  add(node: GraphNode) {
    this.nodes.set(node.path, node);
    for (const e of node.imports) {
      const s = this.back.get(e.to) ?? new Set<string>();
      s.add(node.path);
      this.back.set(e.to, s);
    }
  }

  importers(path: string): string[] {
    return [...(this.back.get(path) ?? [])].sort();
  }

  private leading = new Map<string, ReadonlySet<string>>();

  /** The file itself and every file that imports it, through however many others. */
  leadingTo(path: string): ReadonlySet<string> {
    const known = this.leading.get(path);
    if (known) return known;
    const out = new Set([path]);
    for (const p of out) for (const by of this.back.get(p) ?? []) out.add(by);
    this.leading.set(path, out);
    return out;
  }

  /** Every way from the file up to a page goes by `path`, which takes it by a name; what tests it is no way. */
  onlyBy(path: string, file: string): boolean {
    const ways = new Set([file]);
    for (const p of ways) {
      const by = [...(this.back.get(p) ?? [])].filter((f) => !BESIDE_THE_APP.test(f));
      if (!by.length) return false;
      for (const f of by) if (f !== path) ways.add(f);
    }
    return (this.nodes.get(path)?.imports ?? []).every(
      (e) => !ways.has(e.to) || (!e.dynamic && e.names.length > 0),
    );
  }

  /** The file a local name of `path` was imported from. */
  bindingOf(path: string, name: string): string | undefined {
    return this.nodes.get(path)?.imports.find((e) => e.names.includes(name))?.to;
  }

  /** The export a local name of `path` stands for, with its file; `take` null — any of them (`* as`). */
  importOf(path: string, name: string): { to: string; take: string | null } | undefined {
    const e = this.nodes.get(path)?.imports.find((x) => x.names.includes(name));
    return e && { to: e.to, take: e.takes?.[e.names.indexOf(name)] ?? null };
  }
}

const posix = (p: string) => p.split(sep).join("/");

/** Source and style files under `dir` (worktree-relative), skipping build output and deps; `wanted` — files of another kind. */
export function listSources(
  worktree: string,
  dir: string,
  wanted = (name: string) => isSource(name) || STYLE_EXT.some((e) => name.endsWith(e)),
): string[] {
  const out: string[] = [];
  const walk = (abs: string) => {
    if (out.length >= MAX_FILES) return;
    let entries: string[];
    try {
      entries = readdirSync(abs);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
      const p = join(abs, name);
      let st: ReturnType<typeof statSync>;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(p);
      else if (wanted(name)) {
        out.push(posix(relative(worktree, p)));
      }
    }
  };
  walk(join(worktree, dir));
  return out;
}

export const isSource = (name: string) =>
  SOURCE_EXT.some((e) => name.endsWith(e)) && !name.endsWith(".d.ts");

export function makeResolver(): ResolverFactory {
  return new ResolverFactory({
    tsconfig: "auto",
    extensions: [...SOURCE_EXT, ".json", ...STYLE_EXT],
    extensionAlias: {
      ".js": [".ts", ".tsx", ".js", ".jsx"],
      ".jsx": [".tsx", ".jsx"],
      ".mjs": [".mts", ".mjs"],
      ".cjs": [".cts", ".cjs"],
    },
    conditionNames: ["browser", "import", "module", "default"],
    mainFields: ["browser", "module", "main"],
  });
}

/** An import as it is written: the module asked for, and what an edge of the graph keeps of it. */
type ImportSpec = { spec: string } & Omit<ImportEdge, "to">;

/** Static imports, re-exports and literal dynamic imports of one file, with the names they bind. */
export function importsOf(path: string, source: string): ImportSpec[] {
  const out: ImportSpec[] = [];
  if (!isSource(path)) {
    // CSS @import: enough to tie a partial to its sheet.
    for (const m of source.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/g)) {
      if (m[1]) out.push({ spec: m[1], names: [], dynamic: false });
    }
    return out;
  }
  let parsed: ReturnType<typeof parseSync>;
  try {
    parsed = parseSync(path, source);
  } catch {
    return out;
  }
  for (const imp of parsed.module.staticImports) {
    const values = imp.entries.filter((e) => !e.isType);
    const names = values.map((e) => e.localName.value);
    if (imp.entries.length && !names.length) continue; // `import type`
    const takes = values.flatMap((e) =>
      e.importName.kind === "Default" ? ["default"] : (e.importName.name ?? []),
    );
    const known = values.length > 0 && takes.length === values.length;
    out.push({
      spec: imp.moduleRequest.value,
      names,
      dynamic: false,
      ...(known ? { takes } : {}),
    });
  }
  for (const exp of parsed.module.staticExports) {
    for (const e of exp.entries) {
      if (!e.moduleRequest || e.isType) continue;
      const spec = e.moduleRequest.value;
      const from = e.importName.kind === "Name" ? e.importName.name : null;
      const as = e.exportName.kind === "Default" ? "default" : e.exportName.name;
      out.push({
        spec,
        names: [],
        dynamic: false,
        ...(from ? { takes: [from] } : {}),
        as: as ?? "*",
      });
    }
  }
  for (const d of parsed.module.dynamicImports) {
    const text = source.slice(d.moduleRequest.start, d.moduleRequest.end).trim();
    const lit = /^(["'`])([^"'`$]+)\1$/.exec(text);
    if (!lit?.[2]) continue;
    const held = lazyAt(parsed.program as unknown as AstNode, d.start);
    const takes = held && [LAZY_TAKES.exec(source.slice(held.from, held.to))?.[1] ?? "default"];
    out.push({
      spec: lit[2],
      names: held ? [held.name] : [],
      dynamic: true,
      at: d.start,
      ...(takes ? { takes } : {}),
    });
  }
  if (REQUIRE_HINT.test(source)) out.push(...requiresOf(parsed.program as unknown as AstNode));
  return out;
}

/** `.then((m) => ({ default: m.Admin }))`: the export a lazy component is, when it is not the default one. */
const LAZY_TAKES = /\bdefault:\s*\w+\.(\w+)/;

/**
 * The constant of the module a dynamic import stands behind — `const Settings = lazy(() => import("./Settings"))`, Next's
 * `dynamic(…)`, a helper of the project's own: what the call gives is that module's component. Null — none: an import
 * inside a function, or a constant that is itself the function (`const load = () => import(…)`).
 */
function lazyAt(program: AstNode, at: number): { name: string; from: number; to: number } | null {
  for (const st of (program.body as AstNode[]) ?? []) {
    const decl = st.type === "ExportNamedDeclaration" ? (st.declaration as AstNode | null) : st;
    if (decl?.type !== "VariableDeclaration") continue;
    for (const d of (decl.declarations as AstNode[]) ?? []) {
      const init = d.init as AstNode | null;
      const id = d.id as AstNode;
      const [from, to] = [Number(init?.start), Number(init?.end)];
      if (init?.type === "CallExpression" && id.type === "Identifier" && from <= at && at < to)
        return { name: String(id.name), from, to };
    }
  }
  return null;
}

const isFile = (abs: string): boolean => {
  try {
    return statSync(abs).isFile();
  } catch {
    return false;
  }
};

/** A module that may read a file by a literal path. */
const READ_HINT =
  /readFileSync|readFile\(|createReadStream|import\.meta\.url|import\.meta\.dirname|__dirname/;

/** The fs calls a literal path given to them is read from the working directory by. */
const READS = new Set(["readFileSync", "readFile", "createReadStream"]);

/**
 * The files a module reads by a literal path — `new URL("../data/x.csv",
 * import.meta.url)`, `path.join(__dirname, "..", "data", "x.json")` (`resolve`, `import.meta.dirname` alike), relative to
 * the module (`from: "file"`); `readFileSync("data/x.txt")`, `readFile`, `createReadStream` given a relative literal —
 * from the working directory, the service's folder (`from: "cwd"`). Folders and missing files are dropped by the caller.
 */
export function readsOf(
  path: string,
  source: string,
): Array<{ spec: string; from: "file" | "cwd" }> {
  if (!isSource(path) || !READ_HINT.test(source)) return [];
  let program: AstNode;
  try {
    program = parseSync(path, source).program as unknown as AstNode;
  } catch {
    return [];
  }
  const out: Array<{ spec: string; from: "file" | "cwd" }> = [];
  const literal = (n: unknown): string | null =>
    isAst(n) && n.type === "Literal" && typeof n.value === "string" ? n.value : null;
  const here = (n: unknown): boolean => {
    if (!isAst(n)) return false;
    if (n.type === "Identifier") return n.name === "__dirname";
    const object = n.object as AstNode | undefined;
    const prop = (n.property as AstNode | undefined)?.name;
    return n.type === "MemberExpression" && object?.type === "MetaProperty" && prop === "dirname";
  };
  const isMetaUrl = (n: unknown): boolean =>
    isAst(n) &&
    n.type === "MemberExpression" &&
    (n.object as AstNode).type === "MetaProperty" &&
    (n.property as AstNode).name === "url";
  const visit = (n: AstNode) => {
    const args = (n.arguments as AstNode[] | undefined) ?? [];
    if (n.type === "NewExpression" && isMetaUrl(args[1])) {
      const s = literal(args[0]);
      if (s) out.push({ spec: s, from: "file" });
    }
    if (n.type === "CallExpression") {
      const callee = n.callee as AstNode;
      const fn =
        callee.type === "Identifier"
          ? String(callee.name)
          : callee.type === "MemberExpression"
            ? String((callee.property as AstNode).name)
            : "";
      if ((fn === "join" || fn === "resolve") && here(args[0])) {
        const parts = args.slice(1).map(literal);
        if (parts.length && parts.every((p) => p !== null))
          out.push({ spec: (parts as string[]).join("/"), from: "file" });
      }
      const first = literal(args[0]);
      if (READS.has(fn) && first && !first.startsWith("/")) out.push({ spec: first, from: "cwd" });
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === "parent") continue;
      if (Array.isArray(v)) for (const x of v) isAst(x) && visit(x);
      else if (isAst(v)) visit(v);
    }
  };
  visit(program);
  return out;
}

/** A CommonJS module (an Express server often is) imports by `require("…")`. */
const REQUIRE_HINT = /\brequire\(\s*["'`]/;

type AstNode = { type: string; [k: string]: unknown };

const isAst = (v: unknown): v is AstNode =>
  !!v && typeof v === "object" && typeof (v as AstNode).type === "string";

/** The literal `require("x")` calls of a module, with the names they bind: `const a = …`, `const { b, c: d } = …`. */
function requiresOf(program: AstNode): ImportSpec[] {
  const out: ImportSpec[] = [];
  const specOf = (n: unknown): string | null => {
    if (!isAst(n) || n.type !== "CallExpression") return null;
    const callee = n.callee as AstNode;
    const [arg] = (n.arguments as AstNode[]) ?? [];
    if (callee.type !== "Identifier" || callee.name !== "require") return null;
    return arg?.type === "Literal" && typeof arg.value === "string" ? arg.value : null;
  };
  const namesOf = (id: AstNode): string[] => {
    if (id.type === "Identifier") return [String(id.name)];
    if (id.type !== "ObjectPattern") return [];
    return ((id.properties as AstNode[]) ?? []).flatMap((p) => {
      const v = (p.type === "Property" ? p.value : p.argument) as AstNode | undefined;
      return v?.type === "Identifier" ? [String(v.name)] : [];
    });
  };
  /** `const { b, c: d } = require("x")` takes `b` and `c`; a name for the whole of it takes any. */
  const takesOf = (id: AstNode): string[] =>
    id.type !== "ObjectPattern"
      ? []
      : ((id.properties as AstNode[]) ?? []).flatMap((p) =>
          p.type === "Property" ? [String((p.key as AstNode).name)] : [],
        );
  const bound = new Set<AstNode>();
  const visit = (n: AstNode) => {
    if (n.type === "VariableDeclarator") {
      const spec = specOf(n.init);
      if (spec) {
        const names = namesOf(n.id as AstNode);
        const takes = takesOf(n.id as AstNode);
        const known = names.length > 0 && takes.length === names.length;
        out.push({ spec, names, dynamic: false, ...(known ? { takes } : {}) });
        bound.add(n.init as AstNode);
      }
    } else if (!bound.has(n)) {
      const spec = specOf(n);
      if (spec) out.push({ spec, names: [], dynamic: false });
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === "parent") continue;
      if (Array.isArray(v)) for (const x of v) isAst(x) && visit(x);
      else if (isAst(v)) visit(v);
    }
  };
  visit(program);
  return out;
}

/**
 * The graph of every source under `dirs` (worktree-relative) of one version, and of what those import from elsewhere in the
 * repo — a monorepo's shared package: its button is drawn by the app's pages as much as the app's own.
 */
export function buildGraph(dir: string, dirs: string[]): ImportGraph {
  // The resolver answers real paths: /var/… on macOS is /private/var/….
  const worktree = realpathSync(dir);
  const graph = new ImportGraph();
  const resolver = makeResolver();
  const files = new Set(dirs.flatMap((d) => listSources(worktree, d)));
  let listed: Set<string> | undefined;
  const texts = () => {
    listed ??= new Set(listSources(worktree, ".", (name) => TEXT_FILE.test(name)));
    return listed;
  };
  // A set grows while it is walked: what a file leads to is read after it.
  for (const path of files) {
    if (graph.nodes.size >= MAX_FILES) break;
    const abs = join(worktree, path);
    let source: string;
    try {
      source = readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    const imports: ImportEdge[] = [];
    for (const imp of importsOf(path, source)) {
      const r = resolver.resolveFileSync(abs, imp.spec);
      if (!r.path || !existsSync(r.path)) continue;
      const rel = posix(relative(worktree, r.path));
      if (rel.startsWith("..") || rel.split("/").includes("node_modules")) continue;
      imports.push({
        to: rel,
        names: imp.names,
        dynamic: imp.dynamic,
        ...(imp.takes ? { takes: imp.takes } : {}),
        ...(imp.as ? { as: imp.as } : {}),
        ...(imp.at === undefined ? {} : { at: imp.at }),
      });
    }
    // A data file the module reads by a literal path is its dependency too.
    for (const read of readsOf(path, source)) {
      const bases = read.from === "file" ? [pathPosix.dirname(path)] : dirs;
      for (const base of bases) {
        const rel = pathPosix.join(base, read.spec);
        if (rel.startsWith("..") || imports.some((e) => e.to === rel)) continue;
        if (!isFile(join(worktree, rel))) continue;
        imports.push({ to: rel, names: [], dynamic: false });
        break;
      }
    }
    // The texts it loads as text (`?raw`) or by a glob: the resolver knows neither.
    for (const to of textsLoadedBy(path, source, texts))
      if (!imports.some((e) => e.to === to)) imports.push({ to, names: [], dynamic: false });
    graph.add({ path, imports });
    for (const e of imports) if (isSource(e.to)) files.add(e.to);
  }
  return graph;
}
