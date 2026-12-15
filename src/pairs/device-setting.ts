// The device the canvas shows the versions on is the repository's setting, kept by Twinfork in its own state folder
// (`.twinfork/state/settings/device.json`), as the mode of the unit tests (`tests-mode.ts`): a project that is a phone
// app opens on a phone every time, and another project does not inherit it. Never the project's code, never
// `.twinfork/config.yml`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type DeviceChoice, parseChoice } from "../compare/device-choice.js";
import { writeAtomic } from "../fs-atomic.js";
import { stateDir } from "../state.js";

const fileOf = (root: string) => join(stateDir(root, "settings"), "device.json");

/** The choice set for the repository; desktop when none is, or the file cannot be read. */
export function readDevice(root: string): DeviceChoice {
  try {
    return parseChoice(readFileSync(fileOf(root), "utf8"));
  } catch {
    return parseChoice(null);
  }
}

export function writeDevice(root: string, choice: DeviceChoice): void {
  writeAtomic(fileOf(root), `${JSON.stringify(choice, null, 2)}\n`);
}
