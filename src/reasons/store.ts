// The reasons of a pair, kept in `.twinfork/state/reasons/<pair hash>.json` (outside git: the project's code is never
// marked). Who writes the file: the branch's agent, or Twinfork after asking a model (`scripts/explain-branch.ts`).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "../state.js";
import type { ReasonsFile } from "./types.js";

export const reasonsPath = (root: string, hash: string): string =>
  join(stateDir(root, "reasons"), `${hash}.json`);

/** The pair's reasons, or null when nobody explained the branch yet (or the file is not one). */
export function readReasons(root: string, hash: string): ReasonsFile | null {
  const path = reasonsPath(root, hash);
  if (!existsSync(path)) return null;
  try {
    const file = JSON.parse(readFileSync(path, "utf8")) as ReasonsFile;
    return file.version === 1 && Array.isArray(file.reasons) && Array.isArray(file.fragments)
      ? file
      : null;
  } catch {
    return null;
  }
}

export function writeReasons(root: string, hash: string, file: ReasonsFile): string {
  mkdirSync(stateDir(root, "reasons"), { recursive: true });
  const path = reasonsPath(root, hash);
  writeFileSync(path, `${JSON.stringify(file, null, 1)}\n`);
  return path;
}
