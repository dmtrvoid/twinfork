// A version's whole Postgres handed to the other version as a copy of its folder: two databases that start as one, down to
// the values no project controls — generated ids, times of creation, the salt of a password. A copy of files needs a server
// that is stopped, so it is made while nothing else is on it: after the seed, before the version's services start.
//
// The copy waits beside the cluster it was made from and is taken by a rename: whole or not there. On a file system that
// clones files (APFS, Btrfs, XFS) it takes a moment and no space of its own.
import { constants, existsSync, renameSync, rmSync } from "node:fs";
import { cp } from "node:fs/promises";
import { pg } from "./postgres.js";
import type { LineSink, PgInstance } from "./types.js";

const copyOf = (dataDir: string) => `${dataDir}.copy`;
const makingOf = (dataDir: string) => `${dataDir}.copy-making`;

/** Make the copy of `inst` for the other version; its server is up again after, whatever became of the copy. */
export async function offerCopy(
  inst: PgInstance,
  log: LineSink,
  signal: AbortSignal,
): Promise<void> {
  dropCopy(inst.dataDir);
  await pg.stop(inst.dataDir, log);
  try {
    await cp(inst.dataDir, makingOf(inst.dataDir), {
      recursive: true,
      mode: constants.COPYFILE_FICLONE,
    });
    renameSync(makingOf(inst.dataDir), copyOf(inst.dataDir));
  } finally {
    if (!signal.aborted) await pg.start(inst, log, signal);
  }
}

/** Put the copy made of the cluster at `from` in the place of the one at `to`, which is not there; false — no copy waits. */
export function takeCopy(from: string, to: string): boolean {
  if (!existsSync(copyOf(from))) return false;
  renameSync(copyOf(from), to);
  return true;
}

/** Nobody takes it: a copy left of the cluster at `dataDir`, whole or half-made. */
export function dropCopy(dataDir: string): void {
  for (const dir of [copyOf(dataDir), makingOf(dataDir)])
    rmSync(dir, { recursive: true, force: true });
}
