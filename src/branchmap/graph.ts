// The import graph of a version's web code: which file imports which, and by what local names.
// Parsed with oxc-parser, resolved with oxc-resolver (tsconfig paths, package exports, the
// `.js` → `.tsx` aliasing TypeScript projects import with). Only files inside the worktree are
// nodes; packages from node_modules are not.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, posix as pathPosix, relative, sep } from "node:path";
import { parseSync } from "oxc-parser";
import { ResolverFactory } from "oxc-resolver";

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
]);
/** A web app larger than this is not walked further: the map gets coarser, never slow. */
export const MAX_FILES = 6000;

export interface ImportEdge {
  /** Repo-relative file it resolves to. */
  to: string;
  /** Local names this import binds (`import { A as B }` → B, default → its name). */
  names: string[];
  dynamic: boolean;
  /** The exports it takes («default» — the default one); absent — any (`* as`, a re-export, `require`). */
  takes?: string[];
}

export interface GraphNode {
  path: string;
  imports: ImportEdge[];
}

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

  /** The file a local name of `path` was imported from. */
  bindingOf(path: string, name: string): string | undefined {
    return this.nodes.get(path)?.imports.find((e) => e.names.includes(name))?.to;
  }
}

const posix = (p: string) => p.split(sep).join("/");

/** Source and style files under `dir` (worktree-relative), skipping build output and deps. */
export function listSources(worktree: string, dir: string): string[] {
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
      else if (isSource(name) || STYLE_EXT.some((e) => name.endsWith(e))) {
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

/** Static imports, re-exports and literal dynamic imports of one file, with the names they bind. */
export function importsOf(
  path: string,
  source: string,
): Array<{ spec: string; names: string[]; dynamic: boolean; takes?: string[] }> {
  const out: Array<{ spec: string; names: string[]; dynamic: boolean; takes?: string[] }> = [];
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
      if (e.moduleRequest && !e.isType)
        out.push({ spec: e.moduleRequest.value, names: [], dynamic: false });
    }
  }
  for (const d of parsed.module.dynamicImports) {
    const text = source.slice(d.moduleRequest.start, d.moduleRequest.end).trim();
    const lit = /^(["'`])([^"'`$]+)\1$/.exec(text);
    if (lit?.[2]) out.push({ spec: lit[2], names: [], dynamic: true });
  }
  if (REQUIRE_HINT.test(source)) out.push(...requiresOf(parsed.program as unknown as AstNode));
  return out;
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
function requiresOf(program: AstNode): Array<{ spec: string; names: string[]; dynamic: boolean }> {
  const out: Array<{ spec: string; names: string[]; dynamic: boolean }> = [];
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
  const bound = new Set<AstNode>();
  const visit = (n: AstNode) => {
    if (n.type === "VariableDeclarator") {
      const spec = specOf(n.init);
      if (spec) {
        out.push({ spec, names: namesOf(n.id as AstNode), dynamic: false });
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

/** The graph of every source under `dirs` (worktree-relative) of one version. */
export function buildGraph(dir: string, dirs: string[]): ImportGraph {
  // The resolver answers real paths: /var/… on macOS is /private/var/….
  const worktree = realpathSync(dir);
  const graph = new ImportGraph();
  const resolver = makeResolver();
  const files = [...new Set(dirs.flatMap((d) => listSources(worktree, d)))];
  for (const path of files) {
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
    graph.add({ path, imports });
  }
  return graph;
}
