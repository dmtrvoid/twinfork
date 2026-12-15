// `twinfork update [--check] [--skip]`: look for a newer version and replace this install with it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UPDATE } from "../text/update-words.js";
import { pending, type UpdateCache } from "./check.js";
import { commandLine, type InstallCommand, installCommand, installKind } from "./install.js";
import { isNewer } from "./semver.js";

/** What the command touches outside itself, so a test runs it without npm and without a network. */
export interface UpdateIo {
  log(line: string): void;
  installed: string;
  packageRoot: string;
  /** `npm root -g`; null — npm did not say. A function: only an install needs it. */
  globalRoot(): string | null;
  refresh(): Promise<UpdateCache>;
  readCache(): UpdateCache | null;
  skip(version: string): void;
  /** Stop the reviews of the current repository (nothing to do outside one). */
  stopReviews(): Promise<void>;
  /** Run npm; its output goes to the terminal; the exit code. */
  run(c: InstallCommand): Promise<number | null>;
}

export async function updateCommand(
  opts: { check: boolean; skip: boolean },
  io: UpdateIo,
): Promise<number> {
  if (opts.skip) {
    const latest = pending(io.installed, io.readCache());
    if (!latest) {
      io.log(UPDATE.nothingToSkip);
      return 0;
    }
    io.skip(latest);
    io.log(UPDATE.skipped(latest));
    return 0;
  }
  const cache = await io.refresh();
  if (!cache.latest) {
    io.log(UPDATE.offline);
    return 1;
  }
  const latest = cache.latest;
  if (!isNewer(latest, io.installed)) {
    io.log(UPDATE.upToDate(io.installed));
    return 0;
  }
  io.log(UPDATE.line(io.installed, latest));
  if (opts.check) return 0;

  const kind = installKind(io.packageRoot, io.globalRoot());
  if (kind.kind === "npx") {
    io.log(UPDATE.npx(latest));
    return 0;
  }
  const command = installCommand(kind, latest);
  if (!command) {
    io.log(UPDATE.source);
    return 1;
  }
  io.log(UPDATE.stopping);
  await io.stopReviews();
  io.log(`> ${commandLine(command)}`);
  const code = await io.run(command);
  if (code !== 0) {
    io.log(UPDATE.installFailed(code));
    return 1;
  }
  // The package folder is replaced in place: its package.json is what the next run will be.
  const got = folderVersion(io.packageRoot);
  if (got !== latest) {
    io.log(UPDATE.wrongVersion(got, latest));
    return 1;
  }
  io.log(UPDATE.done(latest));
  io.log(UPDATE.plugin);
  return 0;
}

function folderVersion(root: string): string {
  try {
    return String(
      (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version?: unknown })
        .version,
    );
  } catch {
    return "unknown";
  }
}
