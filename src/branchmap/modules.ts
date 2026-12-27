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
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { pathname } from "../text/address.js";

const posix = (p: string) => p.split(sep).join("/");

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

  constructor(private opts: ModuleMapperOptions) {
    this.root = existsSync(opts.worktree) ? realpathSync(opts.worktree) : opts.worktree;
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
    if (path.startsWith("/@") || path.startsWith("/node_modules/")) return null;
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
