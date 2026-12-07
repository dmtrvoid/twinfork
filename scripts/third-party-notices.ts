// Third-party notices of what the build ships. `vite build` folds React, Radix, lucide and the rest into
// the portal bundle and bippy into the agent bundle, and minifying drops their copyright lines. This plugin
// finds, from the modules that really are in the bundle, the npm packages behind them and writes
// THIRD_PARTY_NOTICES.txt next to the bundle (so it goes into the tarball with `dist`): name, version, the
// `license` field and the text of the package's own LICENSE / COPYING / NOTICE file. A package that ships no
// licence text is named with a line saying so, never dropped. Output is sorted and has no absolute paths.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

export const NOTICES_FILE = "THIRD_PARTY_NOTICES.txt";

const NODE_MODULES = "/node_modules/";

/** A package found behind a module: its name and the folder it sits in (used to read the files, never printed). */
export interface PackageRef {
  name: string;
  dir: string;
}

/**
 * The package behind a module id: the LAST `node_modules/` segment decides (a nested copy is its own package),
 * a scope takes two path parts. Plugin prefixes (`\0`) and query strings (`?commonjs-es-import`) are ignored.
 * `null` for a module of the project itself.
 */
export function packageOfModule(rawId: string): PackageRef | null {
  const id = rawId.replace(/^\0/, "").split("?")[0]?.replaceAll("\\", "/") ?? "";
  const at = id.lastIndexOf(NODE_MODULES);
  if (at < 0) return null;
  const rest = id.slice(at + NODE_MODULES.length).split("/");
  const name = rest[0]?.startsWith("@") ? `${rest[0]}/${rest[1] ?? ""}` : rest[0];
  if (!name || name.endsWith("/")) return null;
  return { name, dir: id.slice(0, at + NODE_MODULES.length) + name };
}

/** The packages of a list of module ids, by folder: a nested copy is its own package. */
export function packagesOfModules(ids: Iterable<string>): Map<string, PackageRef> {
  const byDir = new Map<string, PackageRef>();
  for (const id of ids) {
    const pkg = packageOfModule(id);
    if (pkg) byDir.set(pkg.dir, pkg);
  }
  return byDir;
}

/** Bare package names a CSS file imports (`@import "tailwindcss"`, `"tw-animate-css"`, `"pkg/sub.css"`). */
export function cssImportedPackages(css: string): string[] {
  const names = new Set<string>();
  for (const m of css.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']/g)) {
    const spec = m[1] as string;
    if (/^(\.|\/|[a-z][a-z0-9+.-]*:)/i.test(spec)) continue;
    const parts = spec.split("/");
    names.add(spec.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] as string));
  }
  return [...names].sort();
}

export interface PackageNotice {
  name: string;
  version: string;
  license: string;
  /** Texts of the licence / notice files of the package, in file-name order; empty when it ships none. */
  texts: { file: string; text: string }[];
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

interface PackageJson {
  version?: unknown;
  license?: unknown;
  licenses?: unknown;
}

function licenseField(pkg: PackageJson): string {
  const one = (v: unknown): string | undefined =>
    typeof v === "string"
      ? v
      : typeof (v as { type?: unknown })?.type === "string"
        ? String((v as { type: string }).type)
        : undefined;
  const single = one(pkg.license);
  if (single) return single;
  if (Array.isArray(pkg.licenses)) {
    const all = pkg.licenses.map(one).filter((v): v is string => !!v);
    if (all.length) return all.join(" OR ");
  }
  return "not declared";
}

/** Reads a package folder: its `package.json` and licence files. No `package.json` fails the build: nothing is dropped. */
export function readPackageNotice(ref: PackageRef): PackageNotice {
  const manifest = join(ref.dir, "package.json");
  if (!existsSync(manifest))
    throw new Error(`${ref.name} is in the bundle but has no package.json`);
  const pkg = JSON.parse(readFileSync(manifest, "utf8")) as PackageJson;
  const files = readdirSync(ref.dir, { withFileTypes: true })
    .filter((e) => e.isFile() && LICENSE_FILE.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, "en"));
  return {
    name: ref.name,
    version: typeof pkg.version === "string" ? pkg.version : "unknown",
    license: licenseField(pkg),
    texts: files.map((file) => ({ file, text: readFileSync(join(ref.dir, file), "utf8").trim() })),
  };
}

/** A block of notices for code copied or adapted into our own source: the words are written by hand and checked by a test. */
export interface SourceNotice {
  title: string;
  /** Where in this repository the code is. */
  where: string;
  text: string;
}

const RULE = "=".repeat(78);
const THIN = "-".repeat(78);

/** The text of the notices file: a heading, every package, then the code copied into the source. Deterministic. */
export function renderNotices(
  packages: readonly PackageNotice[],
  sources: readonly SourceNotice[] = [],
): string {
  const sorted = [...packages].sort(
    (a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version, "en"),
  );
  const out: string[] = [
    "Third-party notices",
    "",
    "The Twinfork bundle in this folder contains the following third-party software.",
    "Their licences are reproduced below as their authors ship them.",
  ];
  for (const p of sorted) {
    out.push("", RULE, `${p.name} ${p.version}`, `License: ${p.license}`, THIN);
    if (p.texts.length === 0) {
      out.push(`This package ships no licence text; its package.json declares the licence above.`);
    }
    p.texts.forEach((t, i) => {
      if (i > 0) out.push("", THIN);
      out.push(...(p.texts.length > 1 ? [`[${t.file}]`, ""] : []), t.text);
    });
  }
  if (sources.length) {
    out.push("", RULE, "Code copied or adapted into Twinfork's own source", RULE);
    for (const s of sources) out.push("", s.title, `Used in: ${s.where}`, THIN, s.text);
  }
  return `${out.join("\n")}\n`;
}

/** A licence text quoted in a source file header: the leading comment marker of each line removed. */
export function licenseFromHeader(source: string, from: string, to: string): string {
  const lines = source.split("\n");
  const start = lines.findIndex((l) => l.includes(from));
  if (start < 0) throw new Error(`no line with “${from}” in the header`);
  const end = lines.findIndex((l, i) => i >= start && l.includes(to));
  if (end < 0) throw new Error(`no line with “${to}” after it`);
  return lines
    .slice(start, end + 1)
    .map((l) => l.replace(/^\/\/ ?/, "").trimEnd())
    .join("\n");
}

export interface NoticesOptions {
  /** Hand-written blocks for code copied into the source that this particular bundle contains. */
  sources?: () => SourceNotice[];
}

interface BundleLike {
  [file: string]: { type: string; modules?: Record<string, { renderedLength: number }> };
}

/** Folder to look a bare CSS import up from: the nearest `node_modules/<name>` above `from`. */
function findInstalled(name: string, from: string): PackageRef | undefined {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return { name, dir: candidate };
    if (dirname(dir) === dir) return undefined;
  }
}

/** A Vite / Rollup plugin: writes THIRD_PARTY_NOTICES.txt into the output folder of its build. */
export function thirdPartyNotices(options: NoticesOptions = {}) {
  return {
    name: "twinfork-third-party-notices",
    generateBundle(
      this: {
        getModuleIds(): IterableIterator<string>;
        emitFile(f: { type: "asset"; fileName: string; source: string }): void;
      },
      _output: unknown,
      bundle: BundleLike,
    ) {
      const ids = new Set<string>();
      for (const item of Object.values(bundle)) {
        if (item.type !== "chunk") continue;
        // A module tree-shaken out of every chunk is listed with nothing rendered: not shipped.
        for (const [id, info] of Object.entries(item.modules ?? {})) {
          if (info.renderedLength > 0) ids.add(id);
        }
      }
      const refs = packagesOfModules(ids);
      // CSS is processed by its own tool, so the packages it inlines (tailwindcss' preflight, tw-animate-css)
      // are no modules of the bundle: read them from the `@import`s of the project's own CSS.
      for (const id of this.getModuleIds()) {
        const file = id.split("?")[0] as string;
        if (!file.endsWith(".css") || !isAbsolute(file) || packageOfModule(file)) continue;
        for (const name of cssImportedPackages(readFileSync(file, "utf8"))) {
          const ref = findInstalled(name, dirname(file));
          if (!ref) throw new Error(`a stylesheet imports ${name}, which is not installed`);
          refs.set(ref.dir, ref);
        }
      }
      const notices = [...refs.values()].map(readPackageNotice);
      this.emitFile({
        type: "asset",
        fileName: NOTICES_FILE,
        source: renderNotices(notices, options.sources?.() ?? []),
      });
    },
  };
}

/**
 * Code copied or adapted into our own source, per bundle. `pseudo.ts` carries the MIT text of
 * storybook-addon-pseudo-states in its header, and that header is where the text here comes from. The shadcn/ui
 * components carry no header: its copyright line was read from the project's LICENSE.md, the rest is the MIT text.
 */
export function agentSourceNotices(root: string): SourceNotice[] {
  const header = readFileSync(join(root, "src/agent/pseudo.ts"), "utf8");
  return [
    {
      title: "storybook-addon-pseudo-states 10.6.1 (parts adapted), MIT License",
      where: "src/agent/pseudo.ts (forcing :hover, :focus and :active from script)",
      text: licenseFromHeader(header, "The MIT License (MIT)", "THE SOFTWARE."),
    },
  ];
}

const MIT_TEXT = [
  "Permission is hereby granted, free of charge, to any person obtaining a copy",
  'of this software and associated documentation files (the "Software"), to deal',
  "in the Software without restriction, including without limitation the rights",
  "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell",
  "copies of the Software, and to permit persons to whom the Software is",
  "furnished to do so, subject to the following conditions:",
  "",
  "The above copyright notice and this permission notice shall be included in all",
  "copies or substantial portions of the Software.",
  "",
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,",
  "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE",
  "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER",
  "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,",
  "OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE",
  "SOFTWARE.",
].join("\n");

export function portalSourceNotices(): SourceNotice[] {
  return [
    {
      title: "shadcn/ui (components derived from it), MIT License, https://github.com/shadcn-ui/ui",
      where: "src/portal/app/components/ui/ (the “new-york” style components over radix-ui)",
      text: `MIT License\n\nCopyright (c) 2023 shadcn\n\n${MIT_TEXT}`,
    },
  ];
}
