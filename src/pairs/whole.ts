// Is the work in the branch's folder whole — may «Always show latest» put it in place of the version on screen? A quiet
// folder is not a finished edit: an agent moves a function, thinks for ten seconds, and then fixes the files that import
// it; a snapshot of that moment is a blank page. Read off the code before anything is restarted: every changed JS/TS file
// parses, and what is imported is there — the file, and the name in it.
//
// Only what this work broke counts: a link broken at the tip already is the branch's own. Where the code does not say
// (CommonJS, `export *` of a package, a file git ignores — generated, built), the link is taken as fine: a version held
// back for nothing is worse than one that fails. What only a run shows (a type, a wrong call) is not looked for.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, extname, join, posix, relative, sep } from "node:path";
import { parseSync } from "oxc-parser";
import type { ResolverFactory } from "oxc-resolver";
import { isTestFile } from "../basetests/select.js";
import { isSource, makeResolver, SOURCE_EXT } from "../branchmap/graph.js";
import { textsAt } from "../branchmap/runs-as.js";
import { runGit } from "../git/index.js";
import type { BrokenWork } from "../types.js";

/** Files read between two breaths of the keeper's loop. */
const AT_ONCE = 25;
/** More files than this to read is no edit in progress but a codemod: not judged. */
const MAX_READ = 1500;

interface Link {
  spec: string;
  /** The exports it takes («default» — the default one); empty — the file alone. */
  takes: string[];
}

interface Code {
  /** The parser's first complaint. */
  error?: string;
  links: Link[];
  /** What it exports by name, types too. */
  exports: Set<string>;
  /** `export * from`. */
  stars: string[];
  /** Its exports cannot be told: CommonJS, `export =`. */
  opaque: boolean;
}

const LITERAL = /^(["'`])([^"'`$]+)\1$/;

/** A `.js` file may hold JSX: its own dialect first, then with it. */
function parse(path: string, text: string) {
  const own = parseSync(path, text);
  if (!own.errors.length || !/\.[cm]?js$/.test(path)) return own;
  const jsx = parseSync(path, text, { lang: "jsx" });
  return jsx.errors.length ? own : jsx;
}

function read(path: string, text: string): Code {
  const { module: m, errors } = parse(path, text);
  const code: Code = {
    ...(errors[0] ? { error: errors[0].message } : {}),
    links: [],
    exports: new Set(),
    stars: [],
    opaque: !m.hasModuleSyntax || /^\s*export\s*=/m.test(text) || path.endsWith(".d.ts"),
  };
  for (const i of m.staticImports) {
    const values = i.entries.filter((e) => !e.isType);
    if (i.entries.length && !values.length) continue;
    code.links.push({
      spec: i.moduleRequest.value,
      takes: values.flatMap((e) =>
        e.importName.kind === "Default" ? ["default"] : (e.importName.name ?? []),
      ),
    });
  }
  for (const e of m.staticExports.flatMap((x) => x.entries)) {
    const as = e.exportName.kind === "Default" ? "default" : e.exportName.name;
    if (as) code.exports.add(as);
    if (!e.moduleRequest || e.isType) continue;
    const spec = e.moduleRequest.value;
    if (!as) code.stars.push(spec);
    code.links.push({
      spec,
      takes: e.importName.kind === "Name" && e.importName.name ? [e.importName.name] : [],
    });
  }
  for (const d of m.dynamicImports) {
    const said = LITERAL.exec(text.slice(d.moduleRequest.start, d.moduleRequest.end).trim());
    if (said?.[2]) code.links.push({ spec: said[2], takes: [] });
  }
  return code;
}

const listed = async (dir: string, args: string[], okCodes: number[] = []): Promise<string[]> =>
  (await runGit(dir, args, { okCodes })).stdout.split("\0").filter(Boolean);

/** The files of the folder that say one of `words`. */
const saying = (dir: string, words: Iterable<string>): Promise<string[]> => {
  const each = [...words].flatMap((w) => ["-e", w]);
  if (!each.length) return Promise.resolve([]);
  const where = SOURCE_EXT.map((e) => `*${e}`);
  return listed(dir, ["grep", "--untracked", "-l", "-z", "-w", "-F", ...each, "--", ...where], [1]);
};

/** How an import names a file: `./table/TableView`, a folder's `index` — by the folder. */
const stem = (path: string): string => {
  const name = basename(path, extname(path));
  return name === "index" ? basename(dirname(path)) : name;
};

/** A specifier's file without its extension, from the repository's root; undefined — not a relative one. */
const aimOf = (from: string, spec: string): string | undefined =>
  /^\.\.?(\/|$)/.test(spec) && !/[?#]/.test(spec)
    ? posix.join(posix.dirname(from), spec).replace(/\.[cm]?[jt]sx?$/, "")
    : undefined;

class Folder {
  private codes = new Map<string, Code | null>();
  private resolver: ResolverFactory = makeResolver();
  private reads = 0;
  constructor(
    readonly dir: string,
    /** The resolver answers real paths: /var/… on macOS is /private/var/…. */
    private real = realpathSync(dir),
  ) {}

  /** Null — no such file. */
  async code(path: string): Promise<Code | null> {
    const had = this.codes.get(path);
    if (had !== undefined) return had;
    if (++this.reads % AT_ONCE === 0) await new Promise((r) => setImmediate(r));
    let code: Code | null = null;
    try {
      code = read(path, readFileSync(join(this.dir, path), "utf8"));
    } catch {}
    this.codes.set(path, code);
    return code;
  }

  /** The file of the repository a specifier leads to; null — none is there, undefined — a package or outside. */
  resolve(from: string, spec: string): string | null | undefined {
    const { path } = this.resolver.resolveFileSync(join(this.real, from), spec);
    if (!path) return aimOf(from, spec) === undefined ? undefined : null;
    const rel = relative(this.real, path).split(sep).join("/");
    return rel.startsWith("../") || rel.includes("node_modules/") ? undefined : rel;
  }

  /** Whether the file gives `name`; undefined — the code does not say. */
  async gives(path: string, name: string, seen = new Set<string>()): Promise<boolean | undefined> {
    if (seen.has(path)) return false;
    seen.add(path);
    if (!isSource(path)) return undefined;
    const code = await this.code(path);
    if (!code || code.error || code.opaque) return undefined;
    if (code.exports.has(name)) return true;
    // `export *` passes everything on but the default.
    if (name === "default") return false;
    for (const spec of code.stars) {
      const to = this.resolve(path, spec);
      const given = to ? await this.gives(to, name, seen) : undefined;
      if (given !== false) return given;
    }
    return false;
  }

  /** Git leaves it out: a generated or built file, not the work — the review's version makes its own. */
  async ignored(...paths: string[]): Promise<boolean> {
    const { code } = await runGit(this.dir, ["check-ignore", "--", ...paths], {
      okCodes: [1],
    });
    return code === 0;
  }
}

/** What the work not committed in `dir` (on top of `tip`) broke, the first thing found; undefined — it is whole. */
export async function brokenWork(dir: string, tip: string): Promise<BrokenWork | undefined> {
  const [differ, fresh] = await Promise.all([
    listed(dir, ["diff", "--name-only", "--no-renames", "-z", tip, "--"]),
    listed(dir, ["ls-files", "-o", "--exclude-standard", "-z"]),
  ]);
  const work = [...new Set([...differ, ...fresh])].filter((p) => !p.startsWith(".twinfork/"));
  const changed = work.filter((p) => isSource(p) && !isTestFile(p));
  if (!changed.length || changed.length > MAX_READ) return undefined;
  const folder = new Folder(dir);
  const was = new Map<string, Code>();
  const texts = await textsAt(
    dir,
    changed.map((p) => `${tip}:${p}`),
    false,
  );
  changed.forEach((p, i) => {
    const text = texts[i];
    if (text != null) was.set(p, read(p, text));
  });

  // What the work took away: names by themselves; a file, a default export, an `export *` — by the file's own name.
  const lost = new Set<string>();
  const files = new Set<string>();
  for (const path of changed) {
    const before = was.get(path);
    const now = await folder.code(path);
    if (now?.error && !before?.error) return { file: path, why: "syntax", said: now.error };
    if (!before) continue;
    for (const name of before.exports) {
      if (now?.exports.has(name)) continue;
      if (name === "default") files.add(stem(path));
      else lost.add(name);
    }
    if (!now || before.stars.some((s) => !now.stars.includes(s))) files.add(stem(path));
  }
  // The work's own files first: the one being edited is the one to name.
  const says = await saying(dir, [...lost, ...files]);
  const readers = [...new Set([...changed, ...says.filter((p) => !isTestFile(p))])];
  if (readers.length > MAX_READ) return undefined;

  const gone = new Set(
    work.filter((p) => !existsSync(join(dir, p))).map((p) => p.replace(/\.[^./]+$/, "")),
  );
  for (const path of readers) {
    const code = await folder.code(path);
    if (!code || code.error) continue;
    // An unchanged file imports what it did; a changed one — what it did not import before is this work's.
    const before = changed.includes(path) ? (was.get(path)?.links ?? []) : code.links;
    for (const link of code.links) {
      const same = before.filter((l) => l.spec === link.spec);
      const to = folder.resolve(path, link.spec);
      if (to === undefined) continue;
      if (to === null) {
        const aim = aimOf(path, link.spec) as string;
        const bare = aim.replace(/\.[^./]+$/, "");
        const taken = [aim, bare, `${aim}/index`].some((a) => gone.has(a));
        if (!taken && (same.length || (await folder.ignored(aim, `${aim}.ts`)))) continue;
        return { file: path, why: "file", from: link.spec };
      }
      for (const name of link.takes) {
        if ((await folder.gives(to, name)) !== false) continue;
        const old = same.some((l) => l.takes.includes(name));
        if (old && !lost.has(name) && !files.has(stem(to))) continue;
        if (await folder.ignored(to)) continue;
        return { file: path, why: "name", name, from: to };
      }
    }
  }
  return undefined;
}
