// How this copy of the package was installed, and the one command that replaces it with another version.
import { realpathSync } from "node:fs";
import { basename, dirname } from "node:path";

export type InstallKind =
  /** `npm install -g`: the package folder sits in npm's global `node_modules`. */
  | { kind: "global" }
  /** A dependency of a project: `<project>/node_modules/twinfork`. */
  | { kind: "local"; projectRoot: string }
  /** Run by `npx twinfork` from npm's temporary cache: `npx` fetches what it needs itself. */
  | { kind: "npx" }
  /** A clone (`npm link` too): nothing npm could replace. */
  | { kind: "source" };

/** `packageRoot` is the folder of this package, `globalRoot` — `npm root -g` (null: not known). */
export function installKind(packageRoot: string, globalRoot: string | null): InstallKind {
  const root = real(packageRoot);
  if (root.split("/").includes("_npx")) return { kind: "npx" };
  const modules = dirname(root);
  if (basename(modules) !== "node_modules") return { kind: "source" };
  if (globalRoot && real(globalRoot) === modules) return { kind: "global" };
  return { kind: "local", projectRoot: dirname(modules) };
}

export interface InstallCommand {
  command: "npm";
  args: string[];
  cwd?: string;
}

/** An exact version, never a tag: a pre-release is not what `npm install twinfork` picks by itself. */
export function installCommand(kind: InstallKind, version: string): InstallCommand | null {
  const spec = `twinfork@${version}`;
  if (kind.kind === "global") return { command: "npm", args: ["install", "-g", spec] };
  if (kind.kind === "local") {
    // `npm install <spec>` of a package already in package.json keeps its section (dependencies or devDependencies)
    return { command: "npm", args: ["install", spec], cwd: kind.projectRoot };
  }
  return null;
}

/** The command as a person would type it. */
export const commandLine = (c: InstallCommand) =>
  `${c.cwd ? `cd ${c.cwd} && ` : ""}${c.command} ${c.args.join(" ")}`;

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
