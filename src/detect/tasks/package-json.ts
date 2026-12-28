// Package manager (install) and package.json `scripts` (service/migrate/seed), at the root
// and across npm/yarn/pnpm workspaces. Framework-agnostic: only script *names* the human chose.
import { parse as parseYaml } from "yaml";
import type { OtherDatabase } from "../../envvars.js";
import { topLevelApps } from "../dirs.js";
import type { Confidence, Detector, Finding, ProjectFiles } from "../types.js";
import { inFolder, reportAt, testCommand } from "./test-command.js";

type PmName = "npm" | "pnpm" | "yarn" | "bun";

interface PmInfo {
  name: PmName;
  /**
   * `<pm> run <script> -- <flag>`: the manager needs `--` before the script's own flags. npm does;
   * pnpm 7+, yarn (1 and berry) and bun pass them on, and pnpm 11 and yarn berry hand a `--` to
   * the script as it is (checked 2026-10-23: pnpm 11.5, yarn 1.22; pnpm 7 changelog).
   */
  dashes?: boolean;
  /**
   * Runs a binary of the project's own `node_modules/.bin` (checked 2026-12-02: npm 10.9, pnpm 11.9, yarn 1.22).
   * `npm exec --no` installs nothing; yarn 1 `exec` drops the arguments, `yarn run <bin>` keeps them.
   */
  exec: string;
  installFinding?: Finding;
}

interface Workspace {
  /** "." for the root, otherwise a relative POSIX path like "apps/web". */
  cwd: string;
  name: string;
  // biome-ignore lint/suspicious/noExplicitAny: parsed, untyped package.json contents
  pkg: any | undefined;
}

const SERVICE_SCRIPTS: Array<{ key: string; confidence: Confidence }> = [
  { key: "dev", confidence: "sure" },
  { key: "start:dev", confidence: "guess" },
  { key: "serve", confidence: "guess" },
  { key: "start", confidence: "guess" },
];

/** `next dev -p 3001`, `vite --port 5174`, `serve --port=8081`: the script fixes the port itself. */
const PORT_FLAG = /(?:^|\s)(-p|--port)(?:\s+|=)(\d{2,5})(?=\s|$|[&;|])/;

/**
 * `vite`, `vite dev`, `vite --host` with no port of its own: Vite reads no PORT variable, so both
 * versions would sit on its default 5173 (and the second on 5174) — the port comes by `--port`.
 * Tested on the last command of a chain (`pnpm run copy:wasm && vite`): the package manager appends
 * the flag to the end of the script, so it reaches the server only when Vite comes last.
 */
const BARE_VITE = /^\s*vite(?!\s+(?:build|preview|optimize)\b)(?=\s|$)/;
const ANY_PORT_FLAG = /(?:^|\s)(?:-p|--port)(?:\s|=|$)/;
const VITE_PORT = 5173;

/** `a && b; vite --host` → `vite --host`: the command the package manager's extra flags land on. */
const lastCommand = (script: string) => script.split(/&&|;/).pop() ?? script;

/** `cross-env PORT=8001 vite dev`, `PORT=3001 next dev`: the script sets the variable over ours. */
const ENV_PORT = /(?:^|\s)PORT=(\d{2,5})(?=\s)/;
/** More than one command: not run past the script, the chain would need a shell of its own. */
const CHAIN = /&&|\|\||[;|&]/;
/** A command found on the PATH, not in `node_modules/.bin`: run as it is (`yarn run node` finds no `node`). */
const SYSTEM = /^(?:node|deno|bun|python3?|php|ruby|go)\s/;

const validPort = (port: number) => port >= 80 && port <= 65535;
const past = (command: string, exec: string) => {
  const own = command.trim().replace(/\s{2,}/g, " ");
  return SYSTEM.test(own) ? own : `${exec} ${own}`;
};

/**
 * `--open` (Vite, vitepress, Parcel, webpack serve, Astro, Nuxt, Angular: checked 2026-12-03) and `--open=<x>` open a
 * browser on the machine of the person who runs the version; a path after a bare `--open` goes with it.
 * `-o` means the same only to the dev servers that spell it so (`ng`, `nuxt`): to others it is an output file.
 */
const OPEN_LONG = /(?:^|\s)--open(?:=\S*|\s+\/\S*)?(?=\s|$)/g;
const OPEN_SHORT = /(?:^|\s)-o(?=\s|$)/g;
const OPEN_SHORT_TOOLS = new Set(["ng", "nuxt", "nuxi", "http-server"]);
const ENV_ASSIGN = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*/;

/** The script with the browser-opening flag cut out, or undefined when it has none. */
export function withoutOpenFlag(script: string): { body: string; removed: string } | undefined {
  const tool = script.replace(ENV_ASSIGN, "").split(/\s+/)[0] ?? "";
  const removed: string[] = [];
  const cut = (re: RegExp, text: string) =>
    text.replace(re, (m) => {
      removed.push(m.trim());
      return " ";
    });
  let body = cut(OPEN_LONG, script);
  if (OPEN_SHORT_TOOLS.has(tool)) body = cut(OPEN_SHORT, body);
  if (!removed.length) return undefined;
  return { body: body.trim().replace(/\s{2,}/g, " "), removed: removed.join(" ") };
}

/**
 * Tools that take their port from PORT themselves (checked 2026-12-03 in their docs: `next dev`/`next start`,
 * Nuxt's `nuxt`/`nuxi` — NUXT_PORT, NITRO_PORT, PORT — and Create React App's `react-scripts`). Others are not assumed to.
 */
const PORT_READERS = new Set(["next", "nuxt", "nuxi", "react-scripts"]);
const CROSS_ENV = /^cross-env\s+(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*/;

/** The script runs one of them as its first command (after `FOO=1` and `cross-env FOO=1`). */
export function readsPort(script: string): boolean {
  const rest = script.replace(ENV_ASSIGN, "").replace(CROSS_ENV, "");
  return PORT_READERS.has(rest.split(/\s+/)[0] ?? "");
}

/** `past`, with the script's own `FOO=1` assignments kept in front of the package manager. */
const pastWithEnv = (command: string, exec: string) => {
  const env = ENV_ASSIGN.exec(command)?.[0] ?? "";
  return `${env}${past(command.slice(env.length), exec)}`;
};

type FlagPort = { flag: string; port: number; dashes: boolean; implied?: boolean; past?: string };

function flagPort(script: string, pm: PmInfo): FlagPort | undefined {
  const dashes = pm.dashes ?? false;
  const single = !CHAIN.test(script);
  const m = PORT_FLAG.exec(script);
  const port = Number(m?.[2]);
  if (m?.[1] && validPort(port)) {
    if (!single) return { flag: m[1], port, dashes };
    const own = script.replace(PORT_FLAG, (all) => all.replace(/\d+$/, () => '"$PORT"'));
    return { flag: m[1], port, dashes, past: past(own, pm.exec) };
  }
  const e = ENV_PORT.exec(script);
  const envPort = Number(e?.[1]);
  if (e && single && validPort(envPort)) {
    return {
      flag: "PORT=",
      port: envPort,
      dashes,
      past: past(script.replace(ENV_PORT, " "), pm.exec),
    };
  }
  const last = lastCommand(script);
  if (BARE_VITE.test(last) && !ANY_PORT_FLAG.test(last)) {
    return { flag: "--port", port: VITE_PORT, dashes, implied: true };
  }
  return undefined;
}

const MIGRATE_SCRIPTS = ["migrate", "db:migrate", "migrate:deploy", "db:deploy"];
const SEED_SCRIPTS = ["seed", "db:seed"];
/** The scripts that generate prisma's client, and what makes one so: it runs `prisma generate`. */
const GENERATE_SCRIPTS = ["db:generate", "prisma:generate"];
const PRISMA_GENERATE = /\bprisma\s+generate\b/;
const PRISMA_SCRIPT = /\bprisma\b/;

/** What `npm init` writes for `scripts.test`: no tests at all. */
const NO_TESTS = /no test specified/i;

/** Root `dev` scripts matching this pattern fan out to workspaces; they aren't a service. */
const ORCHESTRATOR_PATTERN = /turbo|concurrently|(^|\s)-r(\s|$)|--parallel|--filter/;

// biome-ignore lint/suspicious/noExplicitAny: JSON.parse result, validated field by field below
function safeParseJson(text: string | undefined): any | undefined {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function scopelessName(name: string): string {
  if (!name.startsWith("@")) return name;
  const parts = name.split("/");
  return parts[1] ?? name;
}

const NPM_EXEC = "npm exec --no --";

function detectPm(project: ProjectFiles): PmInfo {
  const pkg = safeParseJson(project.read("package.json"));
  const pmField = typeof pkg?.packageManager === "string" ? pkg.packageManager : undefined;
  const declared = pmField ? /^(npm|pnpm|yarn|bun)@(\d+)/.exec(pmField) : null;

  if (project.exists("package-lock.json")) {
    return {
      name: "npm",
      dashes: true,
      exec: NPM_EXEC,
      installFinding: {
        kind: "install",
        command: "npm ci",
        source: "package-lock.json",
        confidence: "sure",
      },
    };
  }
  if (project.exists("pnpm-lock.yaml")) {
    // pnpm before 7 (lockfile 5.3 and older) read flags after the script name as its own
    const lockfile = /^lockfileVersion:\s*'?(\d+)\.(\d+)/m.exec(
      project.read("pnpm-lock.yaml") ?? "",
    );
    const old =
      declared?.[1] === "pnpm"
        ? Number(declared[2]) < 7
        : !!lockfile && Number(lockfile[1]) * 100 + Number(lockfile[2]) < 504;
    return {
      name: "pnpm",
      dashes: old,
      exec: "pnpm exec",
      installFinding: {
        kind: "install",
        command: "pnpm install --frozen-lockfile",
        source: "pnpm-lock.yaml",
        confidence: "sure",
      },
    };
  }
  if (project.exists("yarn.lock")) {
    const berry =
      project.exists(".yarnrc.yml") || (declared?.[1] === "yarn" && Number(declared[2]) >= 2);
    return {
      name: "yarn",
      exec: "yarn run",
      installFinding: {
        kind: "install",
        command: berry ? "yarn install --immutable" : "yarn install --frozen-lockfile",
        source: "yarn.lock",
        confidence: "sure",
      },
    };
  }
  if (project.exists("bun.lock") || project.exists("bun.lockb")) {
    const source = project.exists("bun.lock") ? "bun.lock" : "bun.lockb";
    return {
      name: "bun",
      exec: "bun run",
      installFinding: {
        kind: "install",
        command: "bun install --frozen-lockfile",
        source,
        confidence: "sure",
      },
    };
  }
  if (project.exists("package.json")) {
    return {
      name: "npm",
      dashes: true,
      exec: NPM_EXEC,
      installFinding: {
        kind: "install",
        command: "npm install",
        source: "package.json",
        confidence: "guess",
      },
    };
  }
  return { name: "npm", dashes: true, exec: NPM_EXEC };
}

/** Only the `dir/*` shape is expanded; `**` and other wildcard shapes are skipped, not crashed on. */
function expandWorkspaceGlobs(project: ProjectFiles, patterns: string[]): string[] {
  const dirs = new Set<string>();
  for (const raw of patterns) {
    const pattern = raw.trim();
    if (!pattern || pattern.includes("**")) continue;
    if (pattern.endsWith("/*")) {
      const base = pattern.slice(0, -2);
      for (const child of project.list(base)) {
        const dir = `${base}/${child}`;
        if (project.exists(`${dir}/package.json`)) dirs.add(dir);
      }
      continue;
    }
    if (pattern.includes("*")) continue;
    if (project.exists(`${pattern}/package.json`)) dirs.add(pattern);
  }
  return [...dirs];
}

// biome-ignore lint/suspicious/noExplicitAny: parsed, untyped package.json contents
function getWorkspacePatterns(project: ProjectFiles, rootPkg: any): string[] {
  const patterns: string[] = [];
  const ws = rootPkg?.workspaces;
  if (Array.isArray(ws)) {
    patterns.push(...ws.filter((s: unknown): s is string => typeof s === "string"));
  } else if (ws && Array.isArray(ws.packages)) {
    patterns.push(...ws.packages.filter((s: unknown): s is string => typeof s === "string"));
  }

  const pnpmWorkspaceText = project.read("pnpm-workspace.yaml");
  if (pnpmWorkspaceText !== undefined) {
    try {
      const parsed = parseYaml(pnpmWorkspaceText);
      if (
        parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { packages?: unknown }).packages)
      ) {
        const list = (parsed as { packages: unknown[] }).packages;
        patterns.push(...list.filter((s: unknown): s is string => typeof s === "string"));
      }
    } catch {
      // malformed pnpm-workspace.yaml: no workspaces from this source, don't crash
    }
  }
  return patterns;
}

/**
 * Drivers of a database other than Postgres: in `dependencies` they say what the app
 * talks to. `devDependencies` do not — a test or a tool may need one.
 */
const OTHER_DB_DRIVERS: Record<string, OtherDatabase> = {
  mysql: "MySQL",
  mysql2: "MySQL",
  mariadb: "MariaDB",
  mongodb: "MongoDB",
  mongoose: "MongoDB",
  mssql: "SQL Server",
  tedious: "SQL Server",
  oracledb: "Oracle",
};

function driverFindings(entry: Workspace): Finding[] {
  const deps = entry.pkg?.dependencies;
  if (!deps || typeof deps !== "object") return [];
  return Object.keys(deps).flatMap((name) => {
    const database = OTHER_DB_DRIVERS[name];
    return database
      ? [
          {
            kind: "other-database" as const,
            database,
            by: name,
            source: `${entry.cwd === "." ? "" : `${entry.cwd}/`}package.json#dependencies`,
            confidence: "sure" as const,
          },
        ]
      : [];
  });
}

function scriptSource(cwd: string, key: string): string {
  return cwd === "." ? `package.json#scripts.${key}` : `${cwd}/package.json#scripts.${key}`;
}

/** The root package, the workspaces and the apps beside the root that no workspace declares: each with its `package.json`. */
// biome-ignore lint/suspicious/noExplicitAny: parsed, untyped package.json contents
function packagesOf(project: ProjectFiles, rootPkg: any): Workspace[] {
  const patterns = getWorkspacePatterns(project, rootPkg);
  const workspaceDirs = expandWorkspaceGlobs(project, patterns);

  const rootName = typeof rootPkg?.name === "string" ? scopelessName(rootPkg.name) : "app";
  const entries: Workspace[] = [{ cwd: ".", name: rootName, pkg: rootPkg }];
  // A second app beside the root, declared as no workspace (`play/`), is as real as a workspace.
  const declared = new Set(workspaceDirs);
  for (const dir of topLevelApps(project)) {
    if (!declared.has(dir) && project.exists(`${dir}/package.json`)) workspaceDirs.push(dir);
  }
  for (const dir of workspaceDirs) {
    const pkg = safeParseJson(project.read(`${dir}/package.json`));
    if (!pkg) continue;
    const base = dir.split("/").pop() ?? dir;
    entries.push({ cwd: dir, name: base, pkg });
  }
  return entries;
}

type ServiceFinding = Extract<Finding, { kind: "service" }>;

/** The script `key` of a package as a service: its command, and how its server takes the port. */
function scriptAsService(
  entry: Workspace,
  key: string,
  script: string,
  confidence: ServiceFinding["confidence"],
  pmInfo: PmInfo,
): ServiceFinding {
  // A script that opens a browser, and is one command: its line runs past the script, without the flag.
  const open = withoutOpenFlag(script);
  const cut = open && !CHAIN.test(script) ? open.body : undefined;
  let fixed: FlagPort | undefined = flagPort(cut ?? script, pmInfo);
  if (cut && fixed && !fixed.past) {
    fixed = { ...fixed, past: pastWithEnv(`${cut} ${fixed.flag} "$PORT"`, pmInfo.exec) };
  }
  return {
    kind: "service",
    name: entry.name,
    cwd: entry.cwd,
    command: cut ? pastWithEnv(cut, pmInfo.exec) : `${pmInfo.name} run ${key}`,
    source: scriptSource(entry.cwd, key),
    confidence,
    ...(readsPort(script) ? { readsPort: true } : {}),
    ...(open ? { opensBrowser: { flag: open.removed, removed: !!cut } } : {}),
    ...(fixed ? { flagPort: fixed } : {}),
  };
}

/** The flags that name the package a script is run in: its folder or its name. */
const IN_PACKAGE = new Set([
  "-w",
  "--workspace",
  "--prefix",
  "-C",
  "--dir",
  "--cwd",
  "-F",
  "--filter",
]);

/** `npm run dev -w apps/web` → the package it names (none — the root) and the script; undefined — not one plain script. */
function plainScriptRun(command: string): { at?: string; script: string } | undefined {
  const inFolder = /^cd\s+([\w@./-]+)\s*&&\s*(.+)$/.exec(command.trim());
  const words = (inFolder?.[2] ?? command).trim().split(/\s+/);
  if (!/^(npm|pnpm|yarn|bun)$/.test(words.shift() ?? "")) return undefined;
  let at = inFolder?.[1];
  const rest: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const [flag = "", inline] = (words[i] as string).split("=", 2);
    if (IN_PACKAGE.has(flag)) at = inline ?? words[++i];
    else if (flag === "workspace" && !rest.length) at = words[++i];
    else rest.push(words[i] as string);
  }
  if (rest[0] === "run" || rest[0] === "run-script") rest.shift();
  const [script, ...more] = rest;
  // An argument after the script, a chain, a variable: the line says more than the script does.
  if (!script || more.length || !/^[\w:.-]+$/.test(script)) return undefined;
  return { ...(at ? { at } : {}), script };
}

/**
 * The service behind a line that only runs a script of a package (`npm run dev -w apps/web` of a Procfile): the script
 * says which folder it lives in and how its server takes the port, the line does not.
 */
export function serviceOfScriptRun(
  project: ProjectFiles,
  command: string,
): ServiceFinding | undefined {
  const run = scriptRunIn(project, command);
  if (!run?.entry || run.line === undefined) return undefined;
  return scriptAsService(run.entry, run.script, run.line, "sure", detectPm(project));
}

/** The script of a package a line runs, and its text there; undefined — the line is not one plain script. */
function scriptRunIn(project: ProjectFiles, command: string) {
  const run = plainScriptRun(command);
  if (!run) return undefined;
  const at = run.at?.replace(/^\.\//, "").replace(/\/$/, "") ?? ".";
  const entry = packagesOf(project, safeParseJson(project.read("package.json"))).find(
    (e) => e.cwd === at || (at !== "." && e.pkg?.name === at),
  );
  const line = entry?.pkg?.scripts?.[run.script];
  return { entry, script: run.script, line: typeof line === "string" ? line : undefined };
}

/** Whether the script a line runs is in the project; null — the line runs no plain script. What goes after `--` is the script's. */
export function hasScriptOf(project: ProjectFiles, command: string): boolean | null {
  const run = scriptRunIn(project, command.split(/\s--(?:\s|$)/)[0] as string);
  return run ? run.line !== undefined : null;
}

/**
 * The test script of a package; the files go after it (`--` where the package manager needs it to pass them on). A script that
 * a `pretest` prepares is run by its name only: run past it, it would find nothing prepared.
 */
function testFinding(entry: Workspace, pm: PmInfo, past: boolean): TestFinding | undefined {
  const scripts = entry.pkg?.scripts;
  const script = scripts?.test;
  if (typeof script !== "string" || NO_TESTS.test(script)) return undefined;
  const read = testCommand(script, {
    byName: `${pm.name} run test${pm.dashes ? " --" : ""}`,
    ...(scripts.pretest === undefined ? { exec: pm.exec } : {}),
    past,
  });
  if (!read) return undefined;
  const { command, report } = read;
  return {
    kind: "test",
    command: inFolder(entry.cwd, command),
    ...(report ? { report: reportAt(entry.cwd, report) } : {}),
    source: scriptSource(entry.cwd, "test"),
    confidence: "guess",
  };
}

/**
 * The root's test script only hands the run to packages that have their own (`npm run test -w apps/api`, `turbo run test`): the
 * paths of the files, read from the root, and the runner's flags would not reach the runner behind it.
 */
function handsOverTests(entries: Workspace[]): boolean {
  const script = entries.find((e) => e.cwd === ".")?.pkg?.scripts?.test;
  if (typeof script !== "string") return false;
  const others = entries.filter((e) => e.cwd !== "." && typeof e.pkg?.scripts?.test === "string");
  const at = plainScriptRun(script)?.at?.replace(/^\.\//, "").replace(/\/$/, "");
  if (at) return others.some((e) => e.cwd === at || e.pkg?.name === at);
  return others.length > 0 && (ORCHESTRATOR_PATTERN.test(script) || ALL_WORKSPACES.test(script));
}
type TestFinding = Extract<Finding, { kind: "test" }>;

/** `past` — a command that needs no script of that name (`ScriptRun.past`). */
export function detectTests(project: ProjectFiles, { past = false } = {}): TestFinding[] {
  const entries = packagesOf(project, safeParseJson(project.read("package.json")));
  const handsOver = handsOverTests(entries);
  const pm = detectPm(project);
  return entries.flatMap((entry) =>
    entry.cwd === "." && handsOver ? [] : (testFinding(entry, pm, past) ?? []),
  );
}
const ALL_WORKSPACES = /(^|\s)(--workspaces|-ws|workspaces foreach)(\s|$)/;

export const detectPackageJsonTasks: Detector = (project) => {
  const findings: Finding[] = [];
  const rootPkg = safeParseJson(project.read("package.json"));
  const pmInfo = detectPm(project);
  if (pmInfo.installFinding) findings.push(pmInfo.installFinding);

  const entries = packagesOf(project, rootPkg);

  const serviceFindings: Array<{ finding: Finding; isRoot: boolean }> = [];

  for (const entry of entries) {
    findings.push(...driverFindings(entry));
    const scripts = entry.pkg?.scripts;
    if (!scripts || typeof scripts !== "object") continue;

    for (const { key, confidence } of SERVICE_SCRIPTS) {
      const scriptValue = scripts[key];
      if (typeof scriptValue === "string") {
        serviceFindings.push({
          isRoot: entry.cwd === ".",
          finding: scriptAsService(entry, key, scriptValue, confidence, pmInfo),
        });
        break; // priority chain: dev, else start:dev, else serve, else start
      }
    }

    const generate = GENERATE_SCRIPTS.find(
      (key) => typeof scripts[key] === "string" && PRISMA_GENERATE.test(scripts[key]),
    );
    for (const key of MIGRATE_SCRIPTS) {
      if (typeof scripts[key] === "string") {
        // The migration of a prisma project leaves its client ungenerated (`--skip-generate`, or a root script that
        // only forwards): the project's own generate script runs first, or the seed after it cannot load the client.
        const generated =
          generate && PRISMA_SCRIPT.test(scripts[key]) ? `${pmInfo.name} run ${generate} && ` : "";
        const run = `${generated}${pmInfo.name} run ${key}`;
        findings.push({
          kind: "migrate",
          command: entry.cwd === "." ? run : `cd ${entry.cwd} && ${run}`,
          source: scriptSource(entry.cwd, key),
          confidence: "sure",
        });
      }
    }
    for (const key of SEED_SCRIPTS) {
      if (typeof scripts[key] === "string") {
        const run = `${pmInfo.name} run ${key}`;
        findings.push({
          kind: "seed",
          command: entry.cwd === "." ? run : `cd ${entry.cwd} && ${run}`,
          source: scriptSource(entry.cwd, key),
          confidence: "sure",
        });
      }
    }
  }

  findings.push(...detectTests(project));

  const hasWorkspaceService = serviceFindings.some((s) => !s.isRoot);
  const rootDevScript = rootPkg?.scripts?.dev;
  const rootIsOrchestrator =
    hasWorkspaceService &&
    typeof rootDevScript === "string" &&
    ORCHESTRATOR_PATTERN.test(rootDevScript);

  for (const sf of serviceFindings) {
    if (sf.isRoot && rootIsOrchestrator) continue;
    findings.push(sf.finding);
  }

  return findings;
};
