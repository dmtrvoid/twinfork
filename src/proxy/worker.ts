// The app's Service Worker and the version's pages. A worker that answers navigations asks for the page itself, or takes
// it from its cache: the agent goes only into a page the browser asks for, so it never came, and the comparison stood
// paused for the rest of the review. A page kept in the cache is also the one of an older commit. So the pages go past
// the worker, to the server; everything else of it — the cache of files and data, push, a mock of the API — works as it is.
import { Transform, type TransformCallback } from "node:stream";

/** Path the proxy serves `PAGES_PAST_WORKER` at, for a worker that is a module. */
export const WORKER_SCRIPT_PATH = "/__twinfork/worker.js";

/**
 * Runs before the app's own code: listeners of a worker's `fetch` are called in the order they were added, and a navigation
 * nobody answered is the browser's.
 */
export const PAGES_PAST_WORKER = `self.addEventListener("fetch", (e) => { if (e.request.mode === "navigate") e.stopImmediatePropagation(); });`;

/** Blanks, comments and directives a script may begin with. */
const LEAD = String.raw`^(?:\s|;|//[^\n]*\n|/\*[\s\S]*?\*/|"use strict"|'use strict')*`;
/** Begins with a static import: a module. Its imports run before any of its code, ours has to be the first of them. */
const MODULE = new RegExp(String.raw`${LEAD}import(?:\s*["'{*]|\s+[\w$])`);
const STRICT = /^(?:\s|;|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use strict["']/;

/** The worker's script with `PAGES_PAST_WORKER` in front, on its first line: the lines of the app's keep their numbers. */
export function pagesPastWorker(script: string): string {
  if (MODULE.test(script)) return `import ${JSON.stringify(WORKER_SCRIPT_PATH)};${script}`;
  return `${STRICT.test(script) ? '"use strict";' : ""}${PAGES_PAST_WORKER}${script}`;
}

/** The worker's script on its way to the browser (latin1 round-trips any bytes). */
export class WorkerInjection extends Transform {
  private held: Buffer[] = [];

  override _transform(chunk: Buffer, _enc: BufferEncoding, done: TransformCallback) {
    this.held.push(chunk);
    done();
  }

  override _flush(done: TransformCallback) {
    const text = Buffer.concat(this.held).toString("latin1");
    done(null, Buffer.from(pagesPastWorker(text.replace(/^ï»¿/, "")), "latin1"));
  }
}
