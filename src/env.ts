// Environment of every command of one version. Order: the inherited environment, the
// project's .env files (read, never written), then computed values.
// Any localhost address pointing at the user's own instance is redirected to ours, so a
// review can never write into the user's database or call the user's API.
//
// .env files, lowest priority first, for the root and then for the service's folder:
//   .env, .env.local, .env.development, .env.development.local
// A file git tracks is the version's code and is read from its worktree: Vite and Next put the
// process's environment above their own files, so a value of the main checkout here would hide the
// branch's. An untracked one (gitignored secrets) exists only in the main checkout and is read there.
// Where a file is read from does not change its place in the order.
// This is Vite's order (mode beats .env.local). Next puts .env.local above .env.development;
// the two differ only for a key set in both files, and Twinfork does not know the framework.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseEnv } from "node:util";
import { isAgentSessionVar } from "./adapters/registry.js";
import type { Config, ServiceConfig } from "./config/schema.js";
import { TEMPLATE, templateProblem } from "./config/template.js";
import { pinDatabaseAddresses, refuseLocalPostgres } from "./db-address.js";
import { otherDatabases } from "./detect/other-db.js";
import { fsProject } from "./detect/types.js";
import { DOTENV_FILES, dbPart, parseListen } from "./envvars.js";
import { runGitSync, trackedIn } from "./git/index.js";
import type { Env } from "./proc.js";
import { LOOPBACK, LOOPBACK_SOURCE } from "./text/loopback.js";
import { credentialsOf, portsOf, withSchemeOf } from "./text/pg-url.js";

export interface SideRuntime {
  /** The version's worktree: its tracked .env files are read there. Not made yet: the person's own files alone. */
  dir: string;
  /** Service name → port assigned to this version. */
  ports: Record<string, number>;
  /** Service name → port of its proxy, where the browser opens it; missing in older state. */
  proxyPorts?: Record<string, number>;
  /** Services that serve pages: a URL of theirs is the browser's address — the proxy. */
  web?: string[];
  dbPort?: number;
  /** Postgres URL of this version's own server, with the user and password it lets in. */
  dbUrl?: string;
  /** Value of TWINFORK_PAIR, e.g. "1a2b3c4d-base". */
  tag: string;
}

/**
 * Inherited variables that describe the Twinfork invocation, not the project: npm's and the
 * shell's own — and an agent session's when its hook started the pair keeper (each adapter says
 * which are its own, src/adapters/types.ts).
 */
const INVOCATION = /^(npm_|INIT_CWD$|PWD$|OLDPWD$|_$)/;
const dropped = (name: string) => INVOCATION.test(name) || isAgentSessionVar(name);

function readDotenv(path: string): Record<string, string> {
  try {
    return parseEnv(readFileSync(path, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

/** The .env values by folder (`.`, a service's `cwd`), later files over earlier ones. Not to be written to. */
type Dotenvs = (folder: string) => Record<string, string>;

/** A folder's files are read once: one environment asks for the same folder many times (its own values, every port). */
function dotenvsBy(fileOf: (path: string) => string | undefined): Dotenvs {
  const read = new Map<string, Record<string, string>>();
  return (folder) => {
    let out = read.get(folder);
    if (!out) {
      out = {};
      for (const f of DOTENV_FILES) {
        const file = fileOf(posix.join(folder, f));
        if (file) Object.assign(out, readDotenv(file));
      }
      read.set(folder, out);
    }
    return out;
  };
}

/** What the person's own checkout says, every file of it: where their dev servers and database listen. */
const userDotenvs = (mainRoot: string): Dotenvs => dotenvsBy((path) => join(mainRoot, path));

/** Where a .env file of `folders` may be, relative to the root: each once. */
const dotenvPaths = (folders: string[]): string[] => [
  ...new Set(folders.flatMap((folder) => DOTENV_FILES.map((f) => posix.join(folder, f)))),
];

/**
 * The checkout each .env file of `folders` is read from for one version; a file that says nothing for
 * it is not in the map. Tracked in the version — the version's own; tracked only in the main checkout —
 * another commit's, none of this version's; untracked — the person's, in the main checkout. A tracked
 * link whose target git does not carry leads nowhere in the worktree: its values are the person's too.
 */
function dotenvHomes(
  mainRoot: string,
  versionDir: string,
  folders: string[],
): Map<string, "version" | "main"> {
  const paths = dotenvPaths(folders);
  const inMain = paths.filter((p) => existsSync(join(mainRoot, p)));
  const inVersion = paths.filter((p) => existsSync(join(versionDir, p)));
  const versions = trackedIn(versionDir, [...new Set([...inMain, ...inVersion])]);
  const mains = trackedIn(mainRoot, inMain);
  const homes = new Map<string, "version" | "main">();
  for (const p of inVersion) if (versions.has(p)) homes.set(p, "version");
  for (const p of inMain) {
    if (!homes.has(p) && (versions.has(p) || !mains.has(p))) homes.set(p, "main");
  }
  return homes;
}

/** Where a project's .env files are: its root and each service's folder. */
export const foldersOf = (config: Config) => [
  ".",
  ...Object.values(config.services).map((s) => s.cwd),
];

/** What one version's commands read. */
function versionDotenvs(
  mainRoot: string,
  config: Config,
  versionDir: string,
  folder = ".",
): Dotenvs {
  const homes = dotenvHomes(mainRoot, versionDir, [...foldersOf(config), folder]);
  return dotenvsBy((path) => {
    const home = homes.get(path);
    return home && join(home === "version" ? versionDir : mainRoot, path);
  });
}

/**
 * The .env files of `folders` (`.`, a service's `cwd`) that reach the version's commands from the main
 * checkout and are not in its worktree — gitignored ones like `.env.local`. They are not copied (decision
 * 2026-10-22): their variables reach the commands through the environment, but a service that reads
 * the file itself does not find it. Paths relative to the root, each once.
 */
export function dotenvsOutside(mainRoot: string, versionDir: string, folders: string[]): string[] {
  return [...dotenvHomes(mainRoot, versionDir, folders)]
    .filter(([path, home]) => home === "main" && !existsSync(join(versionDir, path)))
    .map(([path]) => path);
}

/** A tracked .env file of the main checkout with changes that are not committed. */
export interface UncommittedDotenv {
  path: string;
  /** Where one's own value does reach the versions: the `.local` file beside it that stands over it; absent — none. */
  own?: string;
}

/**
 * The tracked .env files of `folders` whose changes in the main checkout are not committed, staged or
 * not: a tracked file is read from the version's worktree, so no version gets them. Paths relative to
 * the root. One git command says there are none, whatever the number of files; `commits` — the
 * versions', asked only when there is something to say.
 */
export function uncommittedDotenvs(
  mainRoot: string,
  folders: string[],
  commits: string[],
): UncommittedDotenv[] {
  const inside = dotenvPaths(folders).filter((p) => !p.startsWith("../"));
  const listed = (args: string[]) =>
    runGitSync(mainRoot, ["--literal-pathspecs", ...args, "--", ...inside])
      .stdout.split("\0")
      .filter(Boolean);
  // each entry is «XY path»
  const changed = listed([
    "status",
    "--porcelain",
    "--untracked-files=no",
    "--no-renames",
    "-z",
  ]).map((entry) => entry.slice(3));
  if (!changed.length) return [];
  // A value put in a file git tracks, here or in a version's commit, would stay here like the edit.
  const tracked = trackedIn(mainRoot, inside);
  for (const commit of commits) {
    for (const p of listed(["ls-tree", "-r", "-z", "--name-only", commit])) tracked.add(p);
  }
  return changed.map((path) => {
    const own = DOTENV_FILES.slice(DOTENV_FILES.indexOf(posix.basename(path)) + 1)
      .filter((f) => f.endsWith(".local"))
      .map((f) => posix.join(posix.dirname(path), f))
      .find((p) => !tracked.has(p));
    return own ? { path, own } : { path };
  });
}

/**
 * The service whose environment the commands before the services (install, migrate, seed) run
 * in: the one that owns the database — its folder's .env sets the database variable, or its
 * config env passes {{db.url}} on. None: the root environment alone.
 */
export function databaseService(
  mainRoot: string,
  config: Config,
  /** The version's worktree, as `SideRuntime.dir`. */
  versionDir: string,
): string | undefined {
  if (!config.database) return undefined;
  // Asked before every command of a step: the files are looked at only when a service's own config does not say it.
  let dotenvs: Dotenvs | undefined;
  const dbEnv = config.database.env;
  return Object.entries(config.services).find(([, s]) => {
    if (Object.values(s.env).some((v) => v.includes("{{db.url}}"))) return true;
    if (s.cwd === ".") return false;
    dotenvs ??= versionDotenvs(mainRoot, config, versionDir);
    return dotenvs(s.cwd)[dbEnv] !== undefined;
  })?.[0];
}

/**
 * `host:port` of this machine inside any value (a URL, `host:port`): the host is a whole name, from
 * the one sheet. An `http(s)://` right before it is kept apart: such a URL is what a browser opens.
 */
const LOCAL = new RegExp(`(?<![\\w.-])(https?://)?(${LOOPBACK_SOURCE}):(\\d{2,5})\\b`, "gi");

/** Where the user's port goes in this version: the upstream, and for a URL of a web service its proxy. */
export interface Target {
  upstream: number;
  proxy?: { port: number; service: string };
}

/**
 * The user's ports in one value → this version's: every `host:port` of this machine at a port of
 * `redirect` goes to its upstream; a URL (`http(s)://`) of a service that serves pages is where the
 * browser opens it — that service's proxy (CORS origins, auth callbacks, links in mail). `proxied`:
 * `<service> :<proxy port>` of each proxy the value now names.
 */
export function redirectPorts(
  value: string,
  redirect: Map<number, Target>,
): { value: string; proxied: string[] } {
  const proxied = new Set<string>();
  const out = value.replace(LOCAL, (m, scheme: string | undefined, host, p) => {
    const to = redirect.get(Number(p));
    if (!to) return m;
    const proxy = scheme ? to.proxy : undefined;
    if (proxy) proxied.add(`${proxy.service} :${proxy.port}`);
    return `${scheme ?? ""}${host}:${proxy?.port ?? to.upstream}`;
  });
  return { value: out, proxied: [...proxied] };
}

/** The user's own ports of the database (where the sample and the root .env files say it listens). */
function userDbPorts(config: Config, declared: Dotenvs[]): number[] {
  const { database } = config;
  if (!database) return [];
  const ports = [database.url, ...declared.map((d) => d(".")[database.env])].flatMap((v) =>
    v ? portsOf(v) : [],
  );
  return [...new Set(ports)];
}

/**
 * The user's port → where it goes in this version: the database's ports, then every service's. `declared` —
 * whose .env files say which port is whose, a later one over an earlier: the person's checkout (their
 * servers run there), then the version's own (a branch may move a port, and its values name the new one).
 */
function portRedirects(
  config: Config,
  rt: SideRuntime,
  declared: Dotenvs[],
  dbPorts: readonly number[],
): Map<number, Target> {
  const redirect = new Map<number, Target>();
  if (rt.dbPort) for (const p of dbPorts) redirect.set(p, { upstream: rt.dbPort });
  for (const dotenvs of declared) {
    for (const [name, s] of Object.entries(config.services)) {
      const theirs = userPortOf(dotenvs, s);
      const ours = targetOf(rt, name);
      if (theirs && ours) redirect.set(theirs, ours);
    }
  }
  return redirect;
}

/** Where a service is in this version; undefined — it has no port here. */
function targetOf(rt: SideRuntime, name: string): Target | undefined {
  const upstream = rt.ports[name];
  const proxy = rt.web?.includes(name) ? rt.proxyPorts?.[name] : undefined;
  return upstream
    ? { upstream, proxy: proxy ? { port: proxy, service: name } : undefined }
    : undefined;
}

/** The service's own ports alone, the one the config was written with among them, whatever the .env files say now. */
function ownRedirects(
  rt: SideRuntime,
  declared: Dotenvs[],
  name: string,
  s: ServiceConfig,
): Map<number, Target> {
  const to = targetOf(rt, name);
  const ports = [s.userPort, ...declared.map((d) => userPortOf(d, s))];
  return new Map(to ? ports.flatMap((p) => (p ? [[p, to] as const] : [])) : []);
}

/**
 * Where a service sits for the user (their own dev server): its `portEnv` as the service folder's
 * .env files say it, else the root's (a port, or `:8080`, `host:8080`), else what `init` was told.
 */
function userPortOf(dotenvs: Dotenvs, s: ServiceConfig): number | undefined {
  const own = dotenvs(s.cwd)[s.portEnv] ?? dotenvs(".")[s.portEnv];
  return (own ? parseListen(own)?.port : undefined) ?? s.userPort;
}

/** The user's own port of each config service (the first one wins a shared port) → its name. */
export function userPortMap(mainRoot: string, config: Config): Map<number, string> {
  const dotenvs = userDotenvs(mainRoot);
  const ports = new Map<number, string>();
  for (const [name, s] of Object.entries(config.services)) {
    const port = userPortOf(dotenvs, s);
    if (port !== undefined && !ports.has(port)) ports.set(port, name);
  }
  return ports;
}

/**
 * The config service that serves a page the user opened on their own dev server (a task's
 * `pageUrl`): the one whose own port — by the same rule the environment redirects it — is the URL's.
 * Null — the URL is not local, has no port of a service, or is no URL. `ports` — a map built once for
 * many URLs.
 */
export function serviceOfUserUrl(
  mainRoot: string,
  config: Config,
  url: string,
  ports = userPortMap(mainRoot, config),
): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!LOOPBACK.test(u.hostname)) return null;
  return ports.get(Number(u.port || (u.protocol === "https:" ? 443 : 80))) ?? null;
}

export function renderTemplate(value: string, config: Config, rt: SideRuntime): string {
  return value.replace(TEMPLATE, (whole, name: string, what: string, shift?: string) => {
    const problem = templateProblem(whole, name, what, shift, Object.keys(config.services));
    if (problem) throw new Error(problem);
    if (name === "db" && what === "url" && shift === undefined) {
      if (!rt.dbUrl) throw new Error(`${whole}: the config has no database`);
      return rt.dbUrl;
    }
    const port = rt.ports[name];
    if (port === undefined) throw new Error(`${whole}: unknown service "${name}"`);
    if (what === "url") return `http://localhost:${port}`;
    return String(port + Number(shift ?? 0));
  });
}

export function buildEnv(
  mainRoot: string,
  config: Config,
  rt: SideRuntime,
  service?: string,
  /** A line for the step journal: what the environment did to the project's own values. */
  note?: (line: string) => void,
  /** The folder a command runs in, where it is no service's: its files are read by the command, so they are answered for too. */
  folder = ".",
): Record<string, string> {
  const env: Env = {};
  for (const [k, v] of Object.entries(process.env)) if (!dropped(k)) env[k] = v;

  const dotenvs = versionDotenvs(mainRoot, config, rt.dir, folder);
  const rootDotenv = dotenvs(".");
  Object.assign(env, rootDotenv);
  const svc = service ? config.services[service] : undefined;
  const svcDotenv = {
    ...(svc && svc.cwd !== "." ? dotenvs(svc.cwd) : {}),
    ...(folder !== "." ? dotenvs(folder) : {}),
  };
  Object.assign(env, svcDotenv);

  // The user's ports → ours: the project DB, and every service's port as the .env declares it.
  const declared = [userDotenvs(mainRoot), dotenvs];
  const userPorts = userDbPorts(config, declared);
  const redirect = portRedirects(config, rt, declared, userPorts);
  const put = (k: string, v: string, to: Map<number, Target>) => {
    const { value, proxied } = redirectPorts(v, to);
    env[k] = value;
    if (proxied.length) note?.(`${k} → proxy of ${proxied.join(", ")}, as the browser sees it`);
  };
  for (const [k, v] of Object.entries(env)) if (v && redirect.size) put(k, v, redirect);

  // Computed values win.
  if (config.database && rt.dbUrl) env[config.database.env] = rt.dbUrl;
  for (const [name, s] of Object.entries(config.services)) {
    const port = rt.ports[name];
    // A port variable that is an address (ADDR=":{{api.port}}") keeps its shape for the others.
    const shaped = s.env[s.portEnv];
    if (port !== undefined && s.portEnv !== svc?.portEnv) {
      env[s.portEnv] = shaped ? renderTemplate(shaped, config, rt) : String(port);
    }
  }
  if (svc && service) {
    env[svc.portEnv] = String(rt.ports[service]);
    // The config's values are the person's choice, but the service's own address (as `init` writes it): it is this version's.
    const own = ownRedirects(rt, declared, service, svc);
    for (const [k, v] of Object.entries(svc.env)) put(k, renderTemplate(v, config, rt), own);
  }
  // The database variable in the scheme of the project's own value: a driver's (`postgresql+asyncpg`,
  // `jdbc:`) is what the app's library parses, and the config keeps none.
  if (config.database && rt.dbUrl && env[config.database.env] === rt.dbUrl) {
    const dbEnv = config.database.env;
    env[dbEnv] = withSchemeOf(rt.dbUrl, svcDotenv[dbEnv] ?? rootDotenv[dbEnv]);
  }
  env.TWINFORK_PAIR = rt.tag;
  // corepack, asked for a package manager by a project that names none, writes its own choice into the version's package.json
  // (`pnpm --version` is enough), and every later pnpm obeys that line instead of what the project asks.
  env.COREPACK_ENABLE_AUTO_PIN ??= "0";

  // Last word: whatever the .env files, the shell and the config said, nothing leads to a
  // Postgres other than this version's own (rule 3).
  if (config.database && rt.dbPort) {
    // whoever the server lets in (its own password) goes with every address
    const auth = rt.dbUrl ? credentialsOf(rt.dbUrl) : undefined;
    const notes = pinDatabaseAddresses(
      env as Record<string, string>,
      rt.dbPort,
      userPorts,
      auth?.password ? auth : undefined,
    );
    for (const line of notes) note?.(line);
  } else if (!config.database) {
    // Nothing to redirect to, but a local Postgres address in the project's own values would
    // work in the person's database: the step stops. The person's shell is not checked — except
    // the other half of an address the project spells half of (its PGPORT, the shell's PGHOST).
    const own = new Set([...Object.keys(rootDotenv), ...Object.keys(svcDotenv)]);
    for (const k of Object.keys(svc?.env ?? {})) own.add(k);
    const halves = new Set([...own].map((k) => dbPart(k)?.prefix));
    for (const k of Object.keys(env)) {
      const prefix = dbPart(k)?.prefix;
      if (prefix && halves.has(prefix)) own.add(k);
    }
    const project: Record<string, string> = {};
    for (const k of own) if (env[k] !== undefined) project[k] = env[k];
    refuseLocalPostgres(
      project,
      () => otherDatabases([fsProject(mainRoot), fsProject(rt.dir)], config).length > 0,
    );
  }

  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined) out[k] = v;
  return out;
}
