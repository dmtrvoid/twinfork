// Where a Server Component's code is: React 19 in dev keeps the
// component that wrote an element's JSX on the server as the element's owner, its place a frame of the server's own bundle —
// `about://React/Server/file:///…/.next/dev/server/chunks/ssr/x.js?0:129:276`. The page cannot read that file; the version's
// proxy can: the source map beside the chunk names the file the place is in (`src/app/layout.tsx`). Only files inside the
// version's own folder are read, and only a chunk's map: nothing else of the disk reaches the page.
import { readFile, realpath, stat } from "node:fs/promises";
import { SourceMap } from "node:module";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { SERVER_FRAME } from "../compare/protocol.js";

/** A place in the original source: its path from the version's folder («/src/app/layout.tsx», as a dev server serves it), 1-based line and column. */
export interface SourcePlace {
  file: string;
  line: number;
  column: number;
}

/** Maps kept: a dev server's chunks of the pages opened; past it the oldest goes. */
const MAPS_KEPT = 16;
/** A map larger than this is not read (a dev chunk's is a few MB at most). */
const MAP_MAX_BYTES = 64 * 1024 * 1024;

/** The chunk a server frame names (the bundler's query after it dropped), as a path on disk; null — not a server frame of a file. */
export function chunkPath(frameFile: string): string | null {
  const file = frameFile.replace(SERVER_FRAME, "").replace(/\?[^/]*$/, "");
  if (!file.startsWith("file://") || !/\.(?:c|m)?js$/.test(file)) return null;
  try {
    return fileURLToPath(file);
  } catch {
    return null;
  }
}

const inside = (path: string, root: string) => path === root || path.startsWith(root + sep);

export class ServerSources {
  /** Parsed maps by file, a promise each: requests that come together parse a map once. */
  private maps = new Map<string, { mtime: number; map: Promise<SourceMap | null> }>();
  private real: Promise<string> | null = null;

  /** `root` — the version's folder: its worktree, where its dev server writes its chunks. */
  constructor(private root: string) {}

  /** The original place of `line`:`column` (1-based) of the chunk a server frame names; null — none known. */
  async place(frameFile: string, line: number, column: number): Promise<SourcePlace | null> {
    const chunk = chunkPath(frameFile);
    if (!chunk || !(line >= 1 && column >= 1)) return null;
    try {
      this.real ??= realpath(this.root);
      const [root, path] = await Promise.all([this.real, realpath(chunk)]);
      if (!inside(path, root)) return null;
      const o = (await this.mapOf(`${path}.map`))?.findOrigin(line, column);
      if (!o || !("fileName" in o) || !o.fileName.startsWith("file://")) return null;
      // A source outside the version's folder names nothing of the project; inside — its path from there, the same in
      // base and the branch, no machine's folder in it.
      const source = fileURLToPath(o.fileName);
      if (!inside(source, root)) return null;
      return {
        file: `/${relative(root, source).split(sep).join("/")}`,
        line: o.lineNumber,
        column: o.columnNumber,
      };
    } catch {
      return null;
    }
  }

  private async mapOf(file: string): Promise<SourceMap | null> {
    const s = await stat(file);
    if (!s.isFile() || s.size > MAP_MAX_BYTES) return null;
    const have = this.maps.get(file);
    if (have?.mtime === s.mtimeMs) return have.map;
    const map = readFile(file, "utf8").then((t) => new SourceMap(JSON.parse(t)));
    this.maps.delete(file);
    if (this.maps.size >= MAPS_KEPT) this.maps.delete(this.maps.keys().next().value as string);
    this.maps.set(file, { mtime: s.mtimeMs, map });
    return map;
  }
}
