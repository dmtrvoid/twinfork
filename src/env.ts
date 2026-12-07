// Environment of every command of one version. Order: the inherited environment, the
// project's .env files (read from the main checkout, never written), then computed values.
// Any localhost address pointing at the user's own instance is redirected to ours, so a
// review can never write into the user's database or call the user's API.
//
// .env files, lowest priority first, for the root and then for the service's folder (the
// worktree has none of the gitignored ones, so they are read from the main checkout):
//   .env, .env.local, .env.development, .env.development.local
// This is Vite's order (mode beats .env.local). Next puts .env.local above .env.development;
// the two differ only for a key set in both files, and Twinfork does not know the framework.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseEnv } from "node:util";
import { isAgentSessionVar } from "./adapters/registry.js";
import type { Config, ServiceConfig } from "./config/schema.js";
import { TEMPLATE, templateProblem } from "./config/template.js";
import { pinDatabaseAddresses, refuseLocalPostgres } from "./db-address.js";
import { DOTENV_FILES, dbPart, parseListen } from "./envvars.js";
import type { Env } from "./proc.js";
import { LOOPBACK, LOOPBACK_SOURCE } from "./text/loopback.js";
import { credentialsOf, portsOf, withSchemeOf } from "./text/pg-url.js";

export interface SideRuntime {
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

/** The values of one folder's .env files, later files over earlier ones. */
export function readDotenvs(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of DOTENV_FILES) Object.assign(out, readDotenv(join(dir, f)));
  return out;
}

/**
 * The .env files of `folders` (`.`, a service's `cwd`) that the project's main checkout has and the
 * version's worktree does not — gitignored ones like `.env.local`. They are not copied (decision
 * 2026-10-22): their variables reach the commands through the environment, but a service that reads
 * the file itself does not find it. Paths relative to the root, each once.
 */
export function dotenvsOutside(mainRoot: string, versionDir: string, folders: string[]): string[] {
  const out = new Set<string>();
  for (const folder of folders) {
    for (const f of DOTENV_FILES) {
      const path = posix.join(folder, f);
      if (existsSync(join(mainRoot, path)) && !existsSync(join(versionDir, path))) out.add(path);
    }
  }
  return [...out];
}

/**
 * The service whose environment the commands before the services (install, migrate, seed) run
 * in: the one that owns the database — its folder's .env sets the database variable, or its
 * config env passes {{db.url}} on. None: the root environment alone.
 */
export function databaseService(mainRoot: string, config: Config): string | undefined {
  if (!config.database) return undefined;
  const dbEnv = config.database.env;
  return Object.entries(config.services).find(
    ([, s]) =>
      Object.values(s.env).some((v) => v.includes("{{db.url}}")) ||
      (s.cwd !== "." && readDotenvs(join(mainRoot, s.cwd))[dbEnv] !== undefined),
  )?.[0];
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

/** The user's own ports of the database (where the sample and the root .env say it listens). */
function userDbPorts(config: Config, rootDotenv: Record<string, string>): number[] {
  if (!config.database) return [];
  const ports = [config.database.url, rootDotenv[config.database.env]].flatMap((v) =>
    v ? portsOf(v) : [],
  );
  return [...new Set(ports)];
}

/** The user's port → where it goes in this version: the database's ports, then every service's. */
function portRedirects(
  mainRoot: string,
  config: Config,
  rt: SideRuntime,
  rootDotenv: Record<string, string>,
): Map<number, Target> {
  const redirect = new Map<number, Target>();
  if (rt.dbPort) {
    for (const p of userDbPorts(config, rootDotenv)) redirect.set(p, { upstream: rt.dbPort });
  }
  for (const [name, s] of Object.entries(config.services)) {
    const theirs = userPortOf(mainRoot, s, rootDotenv);
    const ours = rt.ports[name];
    const proxy = rt.web?.includes(name) ? rt.proxyPorts?.[name] : undefined;
    if (theirs && ours) {
      redirect.set(theirs, {
        upstream: ours,
        proxy: proxy ? { port: proxy, service: name } : undefined,
      });
    }
  }
  return redirect;
}

/**
 * Where a service sits for the user (their own dev server): its `portEnv` as the service folder's
 * .env files say it, else the root's (a port, or `:8080`, `host:8080`), else what `init` was told.
 */
function userPortOf(
  mainRoot: string,
  s: ServiceConfig,
  rootDotenv: Record<string, string>,
): number | undefined {
  const own = readDotenvs(join(mainRoot, s.cwd))[s.portEnv] ?? rootDotenv[s.portEnv];
  return (own ? parseListen(own)?.port : undefined) ?? s.userPort;
}

/** The user's own port of each config service (the first one wins a shared port) → its name. */
export function userPortMap(mainRoot: string, config: Config): Map<number, string> {
  const rootDotenv = readDotenvs(mainRoot);
  const ports = new Map<number, string>();
  for (const [name, s] of Object.entries(config.services)) {
    const port = userPortOf(mainRoot, s, rootDotenv);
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
): Record<string, string> {
  const env: Env = {};
  for (const [k, v] of Object.entries(process.env)) if (!dropped(k)) env[k] = v;

  const rootDotenv = readDotenvs(mainRoot);
  Object.assign(env, rootDotenv);
  const svc = service ? config.services[service] : undefined;
  const svcDotenv = svc && svc.cwd !== "." ? readDotenvs(join(mainRoot, svc.cwd)) : {};
  Object.assign(env, svcDotenv);

  // The user's ports → ours: the project DB, and every service's port as the .env declares it.
  const redirect = portRedirects(mainRoot, config, rt, rootDotenv);
  for (const [k, v] of Object.entries(env)) {
    if (!v || !redirect.size) continue;
    const { value, proxied } = redirectPorts(v, redirect);
    env[k] = value;
    if (proxied.length) note?.(`${k} → proxy of ${proxied.join(", ")}, as the browser sees it`);
  }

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
    for (const [k, v] of Object.entries(svc.env)) env[k] = renderTemplate(v, config, rt);
  }
  // The database variable in the scheme of the project's own value: a driver's (`postgresql+asyncpg`,
  // `jdbc:`) is what the app's library parses, and the config keeps none.
  if (config.database && rt.dbUrl && env[config.database.env] === rt.dbUrl) {
    const dbEnv = config.database.env;
    env[dbEnv] = withSchemeOf(rt.dbUrl, svcDotenv[dbEnv] ?? rootDotenv[dbEnv]);
  }
  env.TWINFORK_PAIR = rt.tag;

  // Last word: whatever the .env files, the shell and the config said, nothing leads to a
  // Postgres other than this version's own (rule 3).
  if (config.database && rt.dbPort) {
    const userPorts = userDbPorts(config, rootDotenv);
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
    refuseLocalPostgres(project);
  }

  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined) out[k] = v;
  return out;
}
