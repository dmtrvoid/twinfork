// A loaded URL path → the source file of the version it came from. A Vite dev server serves each
// source file at its own path (`/src/App.tsx`, `/@fs/<absolute>`); a bundler's chunk names its
// sources in its source map (`webpack://_N_E/./src/x.tsx`, `[project]/apps/web/src/x.tsx`).
import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
} from "node:fs";
import {
  dirname,
  isAbsolute,
  join,
  normalize,
  posix as posixPath,
  relative,
  resolve,
  sep,
} from "node:path";
import { git } from "../git/index.js";
import { pathname } from "../text/address.js";

/** The dev server's own code and packages: no file of the project. */
const isTool = (path: string) => path.startsWith("/@") || path.startsWith("/node_modules/");

const posix = (p: string) => p.split(sep).join("/");

/** A file only a dev server gives as it is written: its address is its path from the folder the server runs in. */
const AS_WRITTEN = /\.(?:tsx|jsx|m?ts|vue|svelte|astro)$/;

export interface ModuleMapperOptions {
  /** Worktree of the version. */
  worktree: string;
  /** Folder of the web service in it (`pagesFolder`). */
  webDir: string;
  /**
   * Text at a path of the version's dev server (for chunks and their maps); null if it has none.
   * Throws when the server could not be asked (not up yet, gone): that answer is not kept.
   */
  fetchText?(path: string): Promise<string | null>;
}

export class ModuleMapper {
  private cache = new Map<string, string[]>();
  private root: string;
  /** The addresses of files served as written, and whether `folders` counts them already. */
  private asWritten = new Map<string, boolean>();
  /** The folders of the repo every one of them can be a path from; undefined — not looked for. */
  private folders?: Set<string>;
  private tracked?: Promise<Map<string, string[]>>;
  /** The folder the dev server runs in, where it is not the configured one (`learn`). */
  private runsIn: string | null = null;

  constructor(private opts: ModuleMapperOptions) {
    this.root = existsSync(opts.worktree) ? realpathSync(opts.worktree) : opts.worktree;
  }

  /**
   * The folder the dev server runs in, told by what it serves: the config names none (`cwd`), and the command goes into it
   * itself (`cd web && vite`). Looked for once an address stands for no file of the configured folder: the one folder of the
   * repo all the addresses are paths from. Several, or none, — not known, and those addresses stand for no file, as before.
   */
  async learn(paths: readonly string[]): Promise<void> {
    for (const path of paths.map(pathname))
      if (AS_WRITTEN.test(path) && !isTool(path) && !this.asWritten.has(path))
        this.asWritten.set(path, false);
    const left = [...this.asWritten].flatMap(([path, counted]) => (counted ? [] : [path]));
    if (!left.length || (!this.folders && left.every((path) => this.configured(path)))) return;
    const tracked = await this.trackedFiles();
    for (const path of left) {
      this.asWritten.set(path, true);
      const file = decodeURIComponent(path);
      const from = (tracked.get(posixPath.basename(file)) ?? []).flatMap((f) =>
        `/${f}`.endsWith(file) ? [f.slice(0, -file.length) || "."] : [],
      );
      // In no folder: made by a tool, out of git. It says nothing.
      if (from.length)
        this.folders = new Set(this.folders ? from.filter((f) => this.folders?.has(f)) : from);
    }
    const only = this.folders?.size === 1 ? ([...this.folders][0] as string) : null;
    if (only === this.runsIn) return;
    this.runsIn = only;
    this.cache.clear();
  }

  /** The version's files in git by their names; not kept when git could not say. */
  private trackedFiles(): Promise<Map<string, string[]>> {
    this.tracked ??= git(this.root, ["ls-files", "-z"]).then(
      (out) => {
        const by = new Map<string, string[]>();
        for (const f of out.split("\0").filter(Boolean)) {
          const name = posixPath.basename(f);
          by.set(name, [...(by.get(name) ?? []), f]);
        }
        return by;
      },
      () => {
        this.tracked = undefined;
        return new Map();
      },
    );
    return this.tracked;
  }

  /** Repo-relative files a loaded path stands for (none for packages and tool code). */
  async files(path: string): Promise<string[]> {
    const clean = pathname(path);
    const hit = this.cache.get(clean);
    if (hit) return hit;
    const direct = this.direct(clean);
    let out: string[];
    try {
      out = direct ? [direct, ...this.builtFrom(direct)] : await this.fromSourceMap(clean);
    } catch {
      return []; // the server could not be asked: the next report asks again
    }
    this.cache.set(clean, out);
    return out;
  }

  /** The repo-relative file at a worktree-absolute or service-relative path, if it is one of ours. */
  private inside(abs: string): string | null {
    const rel = posix(relative(this.root, normalize(abs)));
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
    if (rel.split("/").includes("node_modules")) return null;
    return existsSync(join(this.root, rel)) ? rel : null;
  }

  private direct(path: string): string | null {
    // `/@fs/<absolute>`, behind the app's `base` when it has one (`/docs/@fs/…`: a VitePress site, Vite `base`).
    const fs = path.indexOf("/@fs/");
    if (fs >= 0) return this.inside(decodeURIComponent(path.slice(fs + 4)));
    if (isTool(path)) return null;
    // Known to run elsewhere: a file of the same path in the configured folder is another one.
    return this.runsIn === null
      ? this.configured(path)
      : this.inside(join(this.root, this.runsIn, decodeURIComponent(path)));
  }

  /** The file an address stands for by the service's folder of the config, else by the repo's root. */
  private configured(path: string): string | null {
    const p = decodeURIComponent(path);
    return this.inside(join(this.root, this.opts.webDir, p)) ?? this.inside(join(this.root, p));
  }

  /**
   * The sources of a built file the worktree holds (a workspace package served from its `dist/`: the page loads the
   * bundle, not the `.vue` or `.ts` file that was changed). Its source map names them relative to the map's folder.
   * A file with no map comment — every ordinary source file — has none.
   */
  private builtFrom(file: string): string[] {
    if (!/\.[cm]?js$/.test(file)) return [];
    const abs = join(this.root, file);
    try {
      const fd = openSync(abs, "r");
      let tail: string;
      try {
        const size = fstatSync(fd).size;
        const len = Math.min(size, 4000);
        const buf = Buffer.alloc(len);
        readSync(fd, buf, 0, len, size - len);
        tail = buf.toString("utf8");
      } finally {
        closeSync(fd);
      }
      const ref = /\/\/[#@] sourceMappingURL=(\S+)\s*$/.exec(tail)?.[1];
      if (!ref || ref.startsWith("data:")) return [];
      const mapFile = resolve(dirname(abs), decodeURIComponent(ref));
      const parsed = JSON.parse(readFileSync(mapFile, "utf8")) as {
        sources?: string[];
        sourceRoot?: string;
      };
      const out = new Set<string>();
      for (const s of parsed.sources ?? []) {
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || s.includes("node_modules")) continue;
        const f = this.inside(
          resolve(dirname(mapFile), (parsed.sourceRoot ?? "") + (s.split("?")[0] ?? "")),
        );
        if (f && f !== file) out.add(f);
      }
      return [...out].sort();
    } catch {
      return [];
    }
  }

  private async fromSourceMap(path: string): Promise<string[]> {
    const fetchText = this.opts.fetchText;
    if (!fetchText || !/\.m?js$/.test(path)) return [];
    const js = await fetchText(path);
    if (js === null) return [];
    const ref = /\/\/[#@] sourceMappingURL=(\S+)\s*$/.exec(js.slice(-4000))?.[1];
    let map: string | null = null;
    if (ref?.startsWith("data:")) {
      const comma = ref.indexOf(",");
      const body = ref.slice(comma + 1);
      map = ref.slice(0, comma).endsWith(";base64")
        ? Buffer.from(body, "base64").toString("utf8")
        : decodeURIComponent(body);
    } else {
      map = await fetchText(ref ? new URL(ref, `http://x${path}`).pathname : `${path}.map`);
    }
    if (!map) return [];
    let sources: string[] = [];
    let sourceRoot = "";
    try {
      const parsed = JSON.parse(map) as { sources?: string[]; sourceRoot?: string };
      sources = parsed.sources ?? [];
      sourceRoot = parsed.sourceRoot ?? "";
    } catch {
      return [];
    }
    const out = new Set<string>();
    for (const s of sources) {
      const f = this.source(sourceRoot + s, path);
      if (f) out.add(f);
    }
    return [...out].sort();
  }

  /** A source map entry → a repo file: strip the bundler's scheme, try the service and the repo. */
  private source(entry: string, chunk: string): string | null {
    if (entry.includes("node_modules")) return null;
    let s = entry.replace(/^webpack:\/\/[^/]*\//, "").replace(/^\[project\]\//, "");
    s = s.replace(/^file:\/\//, "").split("?")[0] ?? "";
    if (isAbsolute(s)) return this.inside(s);
    const dir = chunk.split("/").slice(0, -1).join("/");
    return (
      this.inside(join(this.root, this.opts.webDir, s)) ??
      this.inside(join(this.root, s)) ??
      this.inside(join(this.root, this.opts.webDir, dir, s))
    );
  }
}
