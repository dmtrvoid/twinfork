// The record of whose writes a pair's databases hold (data-ledger.ts), next to those databases: a keeper started anew goes on with
// it. Gone with the pair's folder. No word of it is worth a failure: a record that cannot be read is «not known», one that could
// not be written stays as it was — what grew since is then somebody's.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "../fs-atomic.js";
import { type LedgerRecord, ledgerSchema } from "./data-ledger.js";

const fileOf = (pairDir: string) => join(pairDir, "ledger.json");

export function readLedger(pairDir: string): LedgerRecord | null {
  try {
    return ledgerSchema.parse(JSON.parse(readFileSync(fileOf(pairDir), "utf8")));
  } catch {
    return null;
  }
}

export function writeLedger(pairDir: string, record: LedgerRecord): void {
  // The pair is removed, its folder with it: not to be made anew by the last word of its observer.
  if (!existsSync(pairDir)) return;
  try {
    writeAtomic(fileOf(pairDir), JSON.stringify(record));
  } catch {
    // Said above.
  }
}
