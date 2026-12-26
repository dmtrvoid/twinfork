// The main checkout a folder belongs to, by the files git keeps and with no git process: for what runs at every prompt of every
// repository on the machine. Everybody else asks git (`repoInfo`).
import { readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

/** Null — no repository, or not a checkout Twinfork reviews (bare, a submodule). */
export function mainRootByFiles(cwd: string): string | null {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    const dotGit = join(dir, ".git");
    const is = statSync(dotGit, { throwIfNoEntry: false });
    if (is?.isDirectory()) return dir;
    if (is) return ofWorktree(dir, dotGit);
    if (dir === dirname(dir)) return null;
  }
}

/** A worktree's `.git` names its entry in the repository, and the entry names the repository's git directory. */
function ofWorktree(dir: string, dotGit: string): string | null {
  try {
    const entry = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, "utf8"))?.[1];
    if (!entry) return null;
    const at = resolve(dir, entry);
    const common = resolve(at, readFileSync(join(at, "commondir"), "utf8").trim());
    return basename(common) === ".git" ? dirname(common) : null;
  } catch {
    return null; // a submodule has no `commondir`; an entry that is gone is no repository
  }
}
