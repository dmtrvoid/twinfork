/**
 * Write a file whole: a leaf, no imports of src/. `publish` of src/lockfile.ts is its own (that
 * leaf is read by the tutorial without a build, and its create case is a `link`, which never overwrites).
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Write `path` whole: into `<path>.<pid>.tmp`, then renamed over it, so nobody reads half a file.
 * The folder is made if it is not there. A failed write leaves the old file as it was and no temp.
 */
export function writeAtomic(path: string, data: string, mode?: number) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, data, { mode });
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}
