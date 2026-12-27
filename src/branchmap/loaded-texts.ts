// The text files (`.md`, `.txt`, …) the app's code loads: `import text from "./a.md?raw"`, `import.meta.glob("./content/*.md")`,
// an `.mdx` imported as a component. What the app loads is on its pages, so such a file is no documentation. Pure: a
// module's text and the text files of its version in, those it loads out — for the diff of two commits and for the import graph.
import { posix } from "node:path";
import { parseSync } from "oxc-parser";
import { matchesGlob } from "../basetests/glob.js";
import { only } from "./markup.js";

const EXT = "(mdx?|markdown|rst|txt|adoc)";
export const TEXT_FILE = new RegExp(`\\.${EXT}$`, "i");
/** What the text of a module that may load one has, as an extended regular expression: `git grep` reads it too. */
export const LOADS_TEXT = `\\.${EXT}|import\\.meta\\.glob`;
const HINT = new RegExp(LOADS_TEXT, "i");
/** Code that is not JS from its first line: its script is. */
const SCRIPT_INSIDE = /\.(?:vue|svelte|astro)$/;

type Node = { type: string; [k: string]: unknown };
const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string";

/** One import or one glob as it is written; `!` before a pattern — but these. */
interface Asked {
  paths: string[];
  glob: boolean;
}

/** Of `texts`, the text files of the version, those the module `path` loads; not asked for of a module that loads none. */
export function textsLoadedBy(
  path: string,
  source: string,
  texts: () => ReadonlySet<string>,
): string[] {
  if (!HINT.test(source)) return [];
  const out = new Set<string>();
  for (const { paths, glob } of askedIn(path, source)) {
    const found = (p: string) => filesAt(path, p, glob, texts());
    const but = new Set(paths.filter((p) => p.startsWith("!")).flatMap((p) => found(p.slice(1))));
    for (const p of paths)
      if (!p.startsWith("!")) for (const f of found(p)) if (!but.has(f)) out.add(f);
  }
  return [...out];
}

function askedIn(path: string, source: string): Asked[] {
  let program: Node;
  try {
    const [name, code] = SCRIPT_INSIDE.test(path)
      ? [`${path}.ts`, scriptOf(source)]
      : [path, source];
    program = parseSync(name, code).program as unknown as Node;
  } catch {
    return [];
  }
  const out: Asked[] = [];
  const module = (n: unknown) => {
    const spec = textOf(n);
    if (spec === null) return;
    const file = spec.replace(/\?.*$/, "");
    if (TEXT_FILE.test(file)) out.push({ paths: [file], glob: isTemplate(n) });
  };
  const visit = (n: Node) => {
    if (/^(?:Import|ExportNamed|ExportAll)Declaration$|^ImportExpression$/.test(n.type))
      module(n.source);
    if (n.type === "CallExpression") {
      const callee = n.callee as Node;
      const [arg] = n.arguments as Node[];
      if (callee.type === "Identifier" && callee.name === "require") module(arg);
      if (isMetaGlob(callee)) {
        const said = arg?.type === "ArrayExpression" ? (arg.elements as unknown[]) : [arg];
        out.push({ paths: said.map(textOf).filter((p) => p !== null), glob: true });
      }
    }
    for (const v of Object.values(n))
      for (const x of Array.isArray(v) ? v : [v]) if (isNode(x)) visit(x);
  };
  visit(program);
  return out;
}

/** The script of a Vue or Svelte file, the code between the `---` of an Astro one. */
const scriptOf = (source: string): string =>
  `${/^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? ""}\n${only(source, "script")}`;

const isMetaGlob = (callee: Node): boolean =>
  callee.type === "MemberExpression" &&
  (callee.object as Node).type === "MetaProperty" &&
  (callee.property as Node).name === "glob";

const isTemplate = (n: unknown): boolean =>
  isNode(n) && n.type === "TemplateLiteral" && (n.expressions as Node[]).length > 0;

/** A literal's text; of a template that begins with a folder (`./posts/${name}.md`) — with `*` for what is put in. */
function textOf(n: unknown): string | null {
  if (!isNode(n)) return null;
  if (n.type === "Literal") return typeof n.value === "string" ? n.value : null;
  if (n.type !== "TemplateLiteral") return null;
  const parts = (n.quasis as Array<{ value: { cooked: string } }>).map((q) => q.value.cooked);
  return isTemplate(n) && !/[^/]\//.test(parts[0] ?? "") ? null : parts.join("*");
}

/**
 * The text files at a path as the module `from` writes it. Not a relative one — from the app's root (`/content/a.md`) or by
 * an alias (`@/content/a.md`, `$lib/a.md`): both name a folder above the module, the nearest that has such a file.
 */
function filesAt(from: string, path: string, glob: boolean, texts: ReadonlySet<string>): string[] {
  const at = (p: string): string[] => {
    if (!glob) return texts.has(p) ? [p] : [];
    // A `/` before both: a pattern with none is read as a name in any folder.
    const patterns = withoutBraces(`/${p}`);
    return [...texts].filter((t) => patterns.some((one) => matchesGlob(`/${t}`, one)));
  };
  let dir = posix.dirname(from);
  if (/^\.\.?\//.test(path)) return at(posix.join(dir, path));
  const alias = /^[@~$#]([^/]*)\/(.*)$/s.exec(path);
  const names = alias ? [`${alias[1]}/${alias[2]}`, alias[2] ?? ""] : [path];
  for (;;) {
    for (const name of names) {
      const found = at(posix.join(dir, name));
      if (found.length) return found;
    }
    if (dir === ".") return [];
    dir = posix.dirname(dir);
  }
}

/** `*.{md,mdx}` — `*.md` and `*.mdx`. */
function withoutBraces(pattern: string): string[] {
  const m = /^(.*?)\{([^{}]*)\}(.*)$/s.exec(pattern);
  if (!m) return [pattern];
  return (m[2] ?? "").split(",").flatMap((one) => withoutBraces(`${m[1]}${one}${m[3]}`));
}
