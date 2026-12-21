// macOS hands file events out late: a watcher opened after a write still hears it.
//
// FSEvents numbers every change of the disk in one order and delivers it when fseventsd gets to it, seconds
// later under load. A stream opened «since now» before fseventsd got there hears the write anyway — 9 791 of
// 20 000 files written before the stream opened were heard, the last 8 s after it (measured 2026-12-18). A dev
// server in watch mode started right after `npm install` (`tsx watch`, chokidar on fsevents) takes the
// install's own writes to its `node_modules` for edits and restarts again and again, answering 500 meanwhile.
//
// The barrier: a mark written in a folder of its own, then waited for. Its event comes after every event of the
// disk written before it, so once it is heard nothing written earlier is still on the way, and a watcher
// opened after that hears only what changes later. A mark written while Node (re)opens its stream — several
// watchers of one process set at once — is never heard: a new mark follows every `MARK_EVERY_MS` until one is. Elsewhere (inotify on Linux) a watch hears only what
// happens after it is set: nothing to wait for.
import { mkdtempSync, rmSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Longer than this, the version starts anyway: a late event costs a restart, not the version. */
export const SETTLE_LIMIT_MS = 120_000;
/** Another mark after this long without hearing one: the stream may have missed it. */
const MARK_EVERY_MS = 500;

export type Settled =
  | { kind: "settled"; ms: number }
  | { kind: "timeout"; ms: number }
  | { kind: "not-needed" };

/**
 * Wait until the file events of everything written so far have been delivered. `near` — a folder on the
 * same disk as the writes, where a small folder of the barrier's own is made and removed.
 */
export async function fileEventsSettled(
  near: string,
  {
    limitMs = SETTLE_LIMIT_MS,
    signal,
    platform = process.platform,
  }: { limitMs?: number; signal?: AbortSignal; platform?: NodeJS.Platform } = {},
): Promise<Settled> {
  if (platform !== "darwin") return { kind: "not-needed" };
  const started = Date.now();
  if (signal?.aborted) return { kind: "timeout", ms: 0 };
  const dir = mkdtempSync(join(near, ".twinfork-settle-"));
  try {
    return await new Promise<Settled>((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      let marks = 0;
      const mark = () => writeFileSync(join(dir, `mark-${++marks}`), "");
      const again = setInterval(mark, MARK_EVERY_MS);
      let over = false;
      const done = (kind: "settled" | "timeout") => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        clearInterval(again);
        watcher.close();
        signal?.removeEventListener("abort", aborted);
        resolve({ kind, ms: Date.now() - started });
      };
      const aborted = () => done("timeout");
      const watcher = watch(dir, { recursive: true }, (_event, file) => {
        if (file?.startsWith("mark-")) done("settled");
      });
      timer = setTimeout(() => done("timeout"), limitMs);
      signal?.addEventListener("abort", aborted, { once: true });
      mark();
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
