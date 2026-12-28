// The commands a scenario may run (`commands:` of .twinfork/config.yml): the branch's agent proposes one in its scenario, the
// person says yes once in the card of the change, and it is written here, into the config of the main folder. A branch's own files
// allow nothing. The keeper runs a command only when it stands here to the letter (src/pairs/command-step.ts).
import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { folderOf, type ProjectCommand, sameCommand } from "../compare/steps.js";
import { writeAtomic } from "../fs-atomic.js";
import { configPath } from "../state.js";
import { loadConfig, parseConfig } from "./load.js";
import type { Config } from "./schema.js";

export const allows = (config: Pick<Config, "commands">, command: ProjectCommand): boolean =>
  !!config.commands?.some((c) => sameCommand(c, command));

/** The person's yes to `commands`, written into the project's config; the rest of the file, its comments too, stays as it is. */
export function allowCommands(mainRoot: string, commands: readonly ProjectCommand[]): void {
  const config = loadConfig(mainRoot);
  const more = commands.filter((c) => !allows(config, c));
  if (!more.length) return;
  const path = configPath(mainRoot);
  const doc = parseDocument(readFileSync(path, "utf8"));
  for (const command of more) {
    const cwd = folderOf(command);
    const line = { run: command.run, ...(cwd !== "." ? { cwd } : {}) };
    if (doc.get("commands")) doc.addIn(["commands"], doc.createNode(line));
    else doc.set("commands", doc.createNode([line]));
  }
  const text = doc.toString({ lineWidth: 0 });
  // A file it would leave unreadable is not written.
  parseConfig(text, path);
  writeAtomic(path, text);
}
