// «From now on accept such edits by themselves» was a setting of the
// repository in Twinfork's state folder (`.twinfork/state/settings/refactoring.json`). There is no such setting — one press on it made a branch that loses a
// page of a schedule ready to merge. The keeper only puts the file away as it starts; nobody reads it as «on» (what it accepted goes back to the
// decisions as each review loads: `takeBackByItself`, refactoring.ts).
import { rmSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "../state.js";

/** Where the old setting lived. */
export const selfAcceptFile = (root: string) =>
  join(stateDir(root, "settings"), "refactoring.json");

/** Put the old setting away: true — there was one. */
export function dropSelfAccept(root: string): boolean {
  try {
    rmSync(selfAcceptFile(root));
    return true;
  } catch {
    return false;
  }
}
