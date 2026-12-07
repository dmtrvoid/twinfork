// What a version of the pair listens on and runs in, as the keeper knows it: the ports of its services,
// of their proxies and of its database, and its worktree — the values a page or an answer may print about its own
// environment, which are on the other version's own the other values (src/text/own.ts masks them).
import { realpathSync } from "node:fs";
import type { Own } from "../text/own.js";
import { type SideState, versionPorts } from "../types.js";

const real = new Map<string, string>();

/** A folder as the process sees it: macOS keeps temp folders behind a link (`/var` → `/private/var`), `process.cwd()` says the real one. */
function realFolder(dir: string): string {
  let r = real.get(dir);
  if (r === undefined) {
    try {
      r = realpathSync(dir);
    } catch {
      r = dir;
    }
    real.set(dir, r);
  }
  return r;
}

/** The environment of one version: every port the pair holds for it, and the folder it runs in. */
export function ownOf(side: Pick<SideState, "dir" | "ports" | "proxyPorts" | "dbPort">): Own {
  const ports = new Set(versionPorts(side).map((held) => held.port));
  return {
    ports: [...ports].filter((p) => Number.isInteger(p) && p > 0).sort((a, b) => a - b),
    dirs: [...new Set([side.dir, realFolder(side.dir)])],
  };
}

/** The same environment: the agent's config is kept as it was, and the masking compiled once for it is kept too. */
export function sameOwn(a: Own | undefined, b: Own): boolean {
  return (
    !!a &&
    a.ports.length === b.ports.length &&
    a.ports.every((p, i) => p === b.ports[i]) &&
    a.dirs.length === b.dirs.length &&
    a.dirs.every((d, i) => d === b.dirs[i])
  );
}
