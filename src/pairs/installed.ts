// Whether a version's packages are the ones the last install left: a round changes the code far more often than the list of
// packages, and `npm ci` of the same list takes both versions off the screen for seconds each time (2026-12-26: seven
// rounds in five minutes, 6.6 s of install in each). In doubt the install runs: a stale package is worse than a wait.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { git } from "../git/index.js";

/** The package manager's own install and nothing else: `npm ci && npm run build` builds what the code changes. */
const PLAIN =
  /^(?:npm (?:ci|install|i)|pnpm (?:install|i)|yarn(?: install)?|bun (?:install|i))(?: --?[\w=.-]+)*$/;
/** What an install reads: the lists of packages, the managers' settings, patches; a Prisma schema — its client is made of it. */
const READ =
  /(?:^|\/)(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|bun\.lockb?|bunfig\.toml|\.npmrc|\.yarnrc(?:\.yml)?|\.pnpmfile\.c?js|\.node-version|\.nvmrc|[^/]+\.(?:patch|prisma))$/;
/** Scripts of the project an install runs: what they read is anyone's guess. */
const OWN_SCRIPTS = [
  "preinstall",
  "install",
  "postinstall",
  "preprepare",
  "prepare",
  "postprepare",
];
/** A package copied from a folder of the project: the code in it changes with no list changing. */
const COPIED = /"(?:file|link|portal):/;

/**
 * What an install of this version's commit is made from; undefined — it cannot be told, or nothing is installed: run it.
 * Kept on the version once its install passed (`SideState.installed`) and compared before the next one.
 */
export async function installStamp(dir: string, command: string): Promise<string | undefined> {
  if (!PLAIN.test(command.trim()) || !existsSync(join(dir, "node_modules"))) return undefined;
  const listed = (await git(dir, ["ls-tree", "-r", "-z", "HEAD"])).split("\0");
  const read = listed.filter((l) => READ.test(l.slice(l.indexOf("\t") + 1)));
  for (const l of read) {
    const path = l.slice(l.indexOf("\t") + 1);
    if (!/(?:^|\/)package\.json$/.test(path)) continue;
    const text = await git(dir, ["show", `HEAD:${path}`]);
    if (COPIED.test(text)) return undefined;
    try {
      const { scripts } = JSON.parse(text) as { scripts?: Record<string, string> };
      if (OWN_SCRIPTS.some((s) => scripts?.[s])) return undefined;
    } catch {
      return undefined;
    }
  }
  return createHash("sha1")
    .update([command.trim(), process.version, ...read].join("\n"))
    .digest("hex");
}
