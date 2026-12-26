// The accepts of the changes a branch is told as, as an earlier version kept them: a file of their own beside the
// review, `.twinfork/state/reasons/<pair hash>.accepted.json`, with the keys alone. Read into the review's draft once
// (`ReviewStore.load`), and gone from then on.
import { readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { branchHash, stateDir } from "../state.js";
import type { ChangeWord } from "./types.js";

const pathOf = (root: string, branch: string): string =>
  join(stateDir(root, "reasons"), `${branchHash(branch)}.accepted.json`);

/** What the file says; none — [] (and for one that does not read). When each was said is not in it: at its last change. */
export function readAcceptsFile(root: string, branch: string): ChangeWord[] {
  try {
    const path = pathOf(root, branch);
    const { keys } = JSON.parse(readFileSync(path, "utf8")) as { keys?: unknown };
    const at = statSync(path).mtime.toISOString();
    return Array.isArray(keys)
      ? keys.flatMap((key) => (typeof key === "string" ? [{ key, type: "accept", at }] : []))
      : [];
  } catch {
    return [];
  }
}

export const dropAcceptsFile = (root: string, branch: string): void =>
  rmSync(pathOf(root, branch), { force: true });
