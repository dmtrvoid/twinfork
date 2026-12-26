// May the branch start from a copy of base's database? Yes, unless the branch changed how the data comes to be: an old
// migration, the seed or something the seed reads. Its new migrations run on the copy, as they will on the project's own data.
//
// The answer has to be safe one way: a wrong «yes» shows the branch on data it would not have made, a wrong «no» only
// leaves the two databases as different as two seeds make them. So what cannot be told is a «no», with its reason.
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, normalize } from "node:path";
import { isTestFile, type NameStatus } from "../basetests/select.js";
import { isMigrationCode } from "../branchmap/edit-schema.js";
import { isSource } from "../branchmap/graph.js";
import type { Config } from "../config/schema.js";
import { reachedFrom } from "./tests-graph.js";

/** Why the branch fills its own database; undefined — it takes the copy. */
export type OwnData = string | undefined;

/** What the commands of the config come down to: the lines the package scripts behind them hold, and the files they run. */
export interface CommandParts {
  lines: string[];
  files: string[];
  /** The `package.json` files whose scripts were read. */
  packages: string[];
  /** Everything that runs was found: no script is missing, some file is named. */
  sure: boolean;
}

const MAX_DEPTH = 6;
const RUNNERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const NOT_SCRIPTS = new Set(["exec", "dlx", "x", "install", "ci", "i", "add"]);
/** `-C apps/api`, `--prefix apps/api`: the script is of the package in that folder. */
const IN_FOLDER = new Set(["-C", "--prefix", "--dir", "--cwd"]);
/** `-w`, `--filter`: the package is named, by its folder or by its name — only a folder is followed, a name is «not sure». */
const IN_PACKAGE = new Set(["-w", "--workspace", "--filter", "-F", "workspace"]);

interface Package {
  scripts?: Record<string, string>;
  prisma?: { seed?: string };
}

const packageAt = (dir: string, cwd: string): Package | undefined => {
  try {
    return JSON.parse(readFileSync(join(dir, cwd, "package.json"), "utf8")) as Package;
  } catch {
    return undefined;
  }
};

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** The command as the shell reads it, one part per program. */
const partsOf = (command: string) =>
  command
    .split(/&&|\|\||[;|\n]/)
    .map((part) =>
      (part.match(/"[^"]*"|'[^']*'|[^\s"']+/g) ?? []).map((w) => w.replace(/^(["'])(.*)\1$/, "$2")),
    )
    .filter((words) => words.length > 0);

export function commandParts(dir: string, commands: readonly (string | null)[]): CommandParts {
  const out: CommandParts = { lines: [], files: [], packages: [], sure: true };

  const script = (cwd: string, name: string, depth: number) => {
    const pkg = packageAt(dir, cwd);
    out.packages.push(normalize(join(cwd, "package.json")));
    const text = pkg?.scripts?.[name];
    if (typeof text !== "string" || depth >= MAX_DEPTH) {
      out.sure = false;
      return;
    }
    for (const n of [`pre${name}`, name, `post${name}`]) {
      const line = pkg?.scripts?.[n];
      if (typeof line === "string") read(line, cwd, depth + 1);
    }
  };

  /** `prisma db seed` runs what the project's Prisma config names. */
  const prismaSeed = (cwd: string, depth: number) => {
    const named = packageAt(dir, cwd)?.prisma?.seed;
    if (named) {
      out.packages.push(normalize(join(cwd, "package.json")));
      return read(named, cwd, depth + 1);
    }
    for (const ext of ["ts", "mts", "js", "mjs"]) {
      const path = normalize(join(cwd, `prisma.config.${ext}`));
      if (!existsSync(join(dir, path))) continue;
      out.files.push(path);
      const seed = /\bseed\s*:\s*(["'`])([^"'`]+)\1/.exec(
        readFileSync(join(dir, path), "utf8"),
      )?.[2];
      if (seed) return read(seed, cwd, depth + 1);
    }
    out.sure = false;
  };

  const read = (command: string, from: string, depth: number) => {
    let cwd = from;
    for (const all of partsOf(command)) {
      const words = [...all];
      while (words[0] && /^\w+=/.test(words[0])) words.shift();
      const [tool = "", ...rest] = words;
      if (tool === "cd") {
        cwd = normalize(join(cwd, rest[0] ?? "."));
        continue;
      }
      out.lines.push(all.join(" "));
      if (
        rest.some((w, i) => w === "db" && rest[i + 1] === "seed") &&
        all.join(" ").includes("prisma")
      ) {
        prismaSeed(cwd, depth);
        continue;
      }
      const files = rest.filter((w) => /[./]/.test(w) && isFile(join(dir, cwd, w)));
      if (isFile(join(dir, cwd, tool))) files.push(tool);
      if (RUNNERS.has(tool)) {
        let at = cwd;
        const left: string[] = [];
        for (let i = 0; i < rest.length; i++) {
          const [flag = "", inline] = (rest[i] as string).split("=", 2);
          if (IN_FOLDER.has(flag)) at = normalize(join(cwd, inline ?? rest[++i] ?? ""));
          else if (IN_PACKAGE.has(flag)) {
            const named = inline ?? rest[i + 1] ?? "";
            // `pnpm -w run x`: the root's own script, the flag takes no name
            if (inline === undefined && named === "run") continue;
            if (inline === undefined) i++;
            if (packageAt(dir, join(cwd, named))) at = normalize(join(cwd, named));
            else out.sure = false;
          } else if (!flag.startsWith("-")) left.push(rest[i] as string);
        }
        const run = left[0] === "run" || left[0] === "run-script" ? left[1] : left[0];
        if (run && !NOT_SCRIPTS.has(run)) {
          script(at, run, depth);
          continue;
        }
      }
      out.files.push(...files.map((f) => normalize(join(cwd, f))));
    }
  };

  for (const c of commands) if (c) read(c, ".", 0);
  if (!out.files.length) out.sure = false;
  return out;
}

/** The command makes the database empty: run on the copy, it would leave the branch without data. */
const EMPTIES = /\breset\b|\bfresh\b|\bdrop\b|--force-reset/i;
const MIGRATIONS = /(^|\/)(migrations?|migrate)\//i;
/** The journal a tool keeps beside its migrations: every new one is written there. */
const JOURNAL = /\.(json|toml|lock|sum)$/i;
/** Data a seed may read from the disk. */
const DATA_FILE = /\.(json|jsonl|ndjson|csv|tsv|sql|ya?ml|xml|txt)$/i;
const READS_FOLDER = /\breaddir|\bglob\b|\bopendir/;
/** Code the walk of imports cannot follow. */
const HIDDEN = /\bchild_process\b|\bimport\s*\(\s*[^"'`\s)]/;
/** What no seed runs: pages, styles, pictures, words about the project. */
const NOT_OF_A_SEED =
  /\.(tsx|jsx|vue|svelte|astro|html?|css|scss|sass|less|mdx?|svg|png|jpe?g|gif|webp|avif|ico|woff2?)$/i;

const oldMigration = (f: NameStatus) =>
  f.status !== "A" &&
  (/\.sql$/i.test(f.path) || isMigrationCode(f.path) || MIGRATIONS.test(f.path)) &&
  !JOURNAL.test(f.path);

export interface DataQuestion {
  /** The branch's worktree, its dependencies installed. */
  dir: string;
  config: Pick<Config, "migrate" | "seed">;
  /** What differs between base's code and the branch's. */
  changed: readonly NameStatus[];
  /** A file's text on base; null — none there. */
  onBase(path: string): Promise<string | null>;
}

export async function ownData({ dir, config, changed, onBase }: DataQuestion): Promise<OwnData> {
  if (!changed.length) return undefined;
  const paths = new Set(changed.map((f) => f.path));
  const old = changed.find(oldMigration);
  if (old) return `the branch changed a migration base has run (${old.path})`;

  const migrate = commandParts(dir, [config.migrate]);
  if (migrate.lines.some((l) => EMPTIES.test(l))) return "`migrate` empties the database";
  const seed = commandParts(dir, [config.seed]);
  const own = [...migrate.files, ...seed.files].find((f) => paths.has(f));
  if (own) return `the branch changed how the data is made (${own})`;
  for (const path of new Set([...migrate.packages, ...seed.packages])) {
    if (paths.has(path) && (await scriptsMoved(dir, path, await onBase(path))))
      return `the branch changed the scripts that make the data (${path})`;
  }
  if (!config.seed) return undefined;

  const reached = reachedFrom(dir, seed.files);
  const code = [...reached.keys()].find((f) => paths.has(f));
  if (code) return `the branch changed what the seed runs (${code})`;
  const texts = [...reached.values()];
  const folders = texts.some((t) => READS_FOLDER.test(t));
  const data = [...paths].find(
    (p) =>
      DATA_FILE.test(p) &&
      basename(p) !== "package.json" &&
      (folders || /seed|fixture/i.test(p) || texts.some((t) => t.includes(basename(p)))),
  );
  if (data) return `the branch changed data the seed may read (${data})`;

  const followed =
    seed.sure &&
    seed.files.every((f) => isSource(f) || JOURNAL.test(f)) &&
    !texts.some((t) => HIDDEN.test(t)) &&
    // A package of the repository read built: its sources are not on the way.
    ![...reached.keys()].some((f) => /(^|\/)(dist|build|out)\//.test(f));
  if (followed) return undefined;
  const maybe = changed.find(
    (f) =>
      !NOT_OF_A_SEED.test(f.path) &&
      !isTestFile(f.path) &&
      !(f.status === "A" && MIGRATIONS.test(f.path)) &&
      !(JOURNAL.test(f.path) && MIGRATIONS.test(f.path)),
  );
  return (
    maybe && `Twinfork cannot tell whether the seed uses what the branch changed (${maybe.path})`
  );
}

/** The scripts of a `package.json`, or the seed Prisma reads there, are not as they were on base. */
async function scriptsMoved(dir: string, path: string, base: string | null): Promise<boolean> {
  const now = packageAt(dir, dirname(path));
  let was: Package | undefined;
  try {
    was = JSON.parse(base ?? "") as Package;
  } catch {
    return true;
  }
  const said = (p: Package | undefined) => JSON.stringify([p?.scripts, p?.prisma?.seed]);
  return said(was) !== said(now);
}
