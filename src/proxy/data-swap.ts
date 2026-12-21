// The data files the branch changed, answered with their values moved (src/data/perturb.ts) — on the
// branch's probe port only (ProxyRegistry.probeView), never on the port of the frame on screen. Twinfork does not touch the
// project: the file is read from the branch's worktree and its moved copy goes to the browser, as the
// answer rules of a scenario reshape an API answer (src/proxy/answers.ts).

import { readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { jsonModule, perturb, type SwapVariant, topKeys } from "../data/perturb.js";
import type { Json } from "../data/types.js";

/** A data file the probe port answers for: the path the browser asks, and the file in the branch's worktree. */
export interface SwapFile {
  url: string;
  file: string;
  /** The file as the repository names it (`apps/web/src/config/vat.json`). */
  path: string;
}

/** Only JSON for now: YAML and the like are a bundler's own transform. */
export const isDataFile = (path: string): boolean =>
  /\.json$/i.test(path) &&
  // Twinfork's own files (`.twinfork/scenarios/*.json`), an editor's, a tool's: no app reads a dot folder's file as its data.
  !/(^|\/)\./.test(path) &&
  !/(^|\/)(package(-lock)?|tsconfig[^/]*|composer)\.json$/i.test(path);

/** Where the dev server of a service in the folder `cwd` gives a file of the repository; null — it is not under the folder. */
export function servedAt(path: string, cwd: string): string | null {
  const folder = posix.normalize(cwd).replace(/\/+$/, "");
  const root = folder === "." ? "" : `${folder}/`;
  return path.startsWith(root) ? `/${path.slice(root.length)}` : null;
}

/**
 * The files the probe port of a web service answers for, of the branch's changed `paths` (repository-relative): data files
 * under the service's folder `cwd`, each at the address the dev server serves it — its path under the folder, and for a file
 * of `public/` the path without it (Vite and most dev servers serve `public/` at the root).
 */
export function swapFilesOf(paths: string[], cwd: string, dir: string): SwapFile[] {
  const out: SwapFile[] = [];
  for (const path of paths) {
    const at = isDataFile(path) ? servedAt(path, cwd) : null;
    if (at === null) continue;
    const rel = at.slice(1);
    if (rel.startsWith("node_modules/")) continue;
    const file = join(dir, path);
    out.push({ url: `/${rel}`, file, path });
    if (rel.startsWith("public/")) out.push({ url: `/${rel.slice("public/".length)}`, file, path });
  }
  return out;
}

/** What the probe port sends for a data file: a module of the bundler, or the file's JSON itself. */
export interface Swapped {
  type: string;
  body: string;
}

/**
 * The swap of one pair: its data files and how their values move now. One object for every probe proxy of the pair, read per
 * request; the portal sets the variant before it loads the hidden frame (one probe load at a time).
 */
export class DataSwap {
  private files = new Map<string, SwapFile>();
  /** Each file as last read, by its modification time: a probe load asks it once per variant, not once per request. */
  private read = new Map<string, { mtime: number; value: Json }>();
  variant: SwapVariant = { kind: "same" };

  setFiles(files: SwapFile[]) {
    this.files = new Map(files.map((f) => [f.url, f]));
  }

  /**
   * The answer to a GET of `pathname` when it is a data file of the pair; null — not one (or it does not read as JSON: the
   * dev server answers as always). `?import` or a script's fetch — the module (`import cfg from "./x.json"` in Vite); else the
   * JSON (`fetch("/config.json")`).
   */
  answer(pathname: string, search: string, dest: string | undefined): Swapped | null {
    const f = this.files.get(pathname);
    if (!f) return null;
    const value = this.valueOf(f.file);
    if (value === undefined) return null;
    const moved = perturb(value, this.variant);
    const asModule = new URLSearchParams(search).has("import") || dest === "script";
    return asModule
      ? { type: "text/javascript; charset=utf-8", body: jsonModule(moved) }
      : { type: "application/json; charset=utf-8", body: JSON.stringify(moved) };
  }

  /** The file's JSON as it is on disk now; undefined — it does not read as JSON. */
  private valueOf(file: string): Json | undefined {
    try {
      const mtime = statSync(file).mtimeMs;
      const had = this.read.get(file);
      if (had?.mtime === mtime) return had.value;
      const value = JSON.parse(readFileSync(file, "utf8")) as Json;
      this.read.set(file, { mtime, value });
      return value;
    } catch {
      return undefined;
    }
  }
}

/** The top-level keys of the files worth telling apart, each once; a file that does not read gives none. */
export function keysOf(files: SwapFile[]): string[] {
  const out = new Set<string>();
  for (const f of new Map(files.map((x) => [x.path, x])).values()) {
    try {
      for (const k of topKeys(JSON.parse(readFileSync(f.file, "utf8")))) out.add(k);
    } catch {}
  }
  return [...out];
}
