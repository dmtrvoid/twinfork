// Merges detector findings into a draft config plus the questions init must ask.
// Pure: no I/O, so the whole merge is tested on fixtures.
import type { Config, ServiceConfig } from "../config/schema.js";
import {
  isGenericPort,
  isLinkableAddressName,
  isServiceAddressName,
  serviceOfPort,
} from "../envvars.js";
import { HELPER_PORT_OFFSET } from "../text/held-port-words.js";
import { topLevelApps } from "./dirs.js";
import { guessE2e } from "./e2e.js";
import { detectEnv } from "./env/index.js";
import { detectStaticSite } from "./static-site.js";
import { detectTasks } from "./tasks/index.js";
import { detectTests } from "./tasks/package-json.js";
import type { Finding, ProjectFiles } from "./types.js";

/** E2e specs are not the unit command's — out of every run, said where they came from. */
function e2eExclude(project: ProjectFiles): Finding[] {
  const e2e = guessE2e(project, topLevelApps(project));
  return e2e.exclude.length
    ? [
        {
          kind: "test-exclude",
          patterns: e2e.exclude,
          source: e2e.sources.join(", "),
          confidence: "sure",
        },
      ]
    : [];
}

export function detectAll(project: ProjectFiles): Finding[] {
  return [
    ...detectTasks(project),
    ...detectEnv(project),
    ...detectStaticSite(project),
    ...e2eExclude(project),
  ];
}

/** The config's `test` as these findings give it; none — no script says a test command. */
function testOf(findings: Finding[]): Config["test"] | undefined {
  const test = ofKind(findings, "test")[0];
  if (!test) return undefined;
  const exclude = ofKind(findings, "test-exclude")[0];
  return {
    command: test.command,
    ...(test.report ? { report: test.report } : {}),
    ...(exclude ? { exclude: exclude.patterns } : {}),
  };
}

/** How the project's tests run, as `init` would write it; `past` — a command that needs no `test` script where it can. */
export const detectTest = (
  project: ProjectFiles,
  opts: { past?: boolean } = {},
): Config["test"] | undefined => testOf([...detectTests(project, opts), ...e2eExclude(project)]);

type Of<K extends Finding["kind"]> = Extract<Finding, { kind: K }>;

/** Something only a human can tell. Its answer goes back into draftConfig under `id`. */
export interface Question {
  /** "database-url", "service:<PORT_VAR>", "port:<service>" or "login". */
  id: string;
  prompt: string;
  /**
   * What `init --yes` answers. Absent: no sensible answer exists — the config cannot be written
   * without a person, and `--yes` says so instead of writing a hole.
   */
  default?: { answer: string; meaning: string };
}

/**
 * Question id → the human's answer; an empty answer skips the question. `origin:<NAME>` answers an
 * unlinked origin (Draft.unlinkedOrigins): the start command of the server on its port.
 */
export type Answers = Record<string, string>;

const ANSWERED = "answered in init";

export interface Draft {
  config: Config;
  /** Top-level key or "services.<name>" → where the value came from. */
  sources: Record<string, string[]>;
  questions: Question[];
  /**
   * Origin variables (`API_ORIGIN`) that the code of a service falls back to a local address for,
   * while no service of the config listens on that port: the version would talk to the person's
   * own instance. `init --yes` stops on them (it has nobody to ask); an interactive `init` just
   * shows the config.
   */
  unlinkedOrigins: UnlinkedOrigin[];
  /** Signs of a database other than Postgres: `init` refuses migrate and seed by them. */
  otherDatabases: Of<"other-database">[];
}

/** The env value that points a service at another one's address. */
export const linkTo = (service: string): string => `{{${service}.url}}`;

/** The service an env value points at (`linkTo`'s inverse); undefined for any other value. */
export function linkTarget(value: string): string | undefined {
  return /^\{\{([\w-]+)\.url\}\}$/.exec(value)?.[1];
}

/** The answer id of an unlinked origin: the start command of the server on its port. */
export const originId = (name: string): string => `origin:${name}`;

/** Every question's default as an answer — what `init --yes` takes for what is not answered. */
export function defaultAnswers(questions: readonly Question[]): Answers {
  return Object.fromEntries(
    questions.flatMap((q) => (q.default ? [[q.id, q.default.answer]] : [])),
  );
}

export interface UnlinkedOrigin {
  name: string;
  port: number;
  source: string;
  /** The services that read the variable. */
  services: string[];
}

const rank = (f: Finding) => (f.confidence === "sure" ? 0 : 1);
const byConfidence = <T extends Finding>(list: T[]) => [...list].sort((a, b) => rank(a) - rank(b));

function ofKind<K extends Finding["kind"]>(findings: Finding[], kind: K): Of<K>[] {
  return byConfidence(findings.filter((f): f is Of<K> => f.kind === kind));
}

/** `npm run dev` + `-p` → `npm run dev -- -p "$PORT"` (npm and pnpm < 7 need the `--`; the others pass the flag on). */
const withPortFlag = (command: string, f: { flag: string; dashes: boolean }, portEnv: string) =>
  `${command}${f.dashes ? " --" : ""} ${f.flag} "$${portEnv}"`;

/**
 * The sample address `init --yes` takes when the project names no database: the pair's server is
 * its own and the password is never saved, so only the user and the database name are read from
 * it — the database is named after the project.
 */
export function defaultDatabaseUrl(project: string): string {
  const name = project
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `postgres://postgres@localhost:5432/${name || "app"}`;
}

/** `API_ORIGIN`, `VITE_API_URL` → `api`: the name of the server a front falls back to. */
const originService = (name: string) =>
  name
    .replace(/^(?:VITE|NEXT_PUBLIC|REACT_APP|PUBLIC|NUXT_PUBLIC)_/, "")
    .replace(/_(?:ORIGIN|URL|BASE)$/, "") || "api";

export function draftConfig(findings: Finding[], answers: Answers = {}, project = "app"): Draft {
  const sources: Record<string, string[]> = {};
  const note = (key: string, f: Finding | undefined) => {
    if (f) addSource(sources, key, f.confidence === "guess" ? `${f.source} [guess]` : f.source);
  };
  const questions: Question[] = [];

  const install = ofKind(findings, "install")[0];
  note("install", install);

  // The test command, only where a script says one (a config without `test` reads as before).
  const testFinding = ofKind(findings, "test")[0];
  note("test", testFinding);
  const testExclude = testFinding ? ofKind(findings, "test-exclude")[0] : undefined;
  if (testExclude) note("test.exclude", testExclude);
  const test = testOf(findings);

  const pick = (kind: "migrate" | "seed") => {
    const all = ofKind(findings, kind);
    const [first, ...rest] = all;
    note(kind, first);
    for (const r of rest) note(kind, { ...r, source: `alternative: ${r.command} (${r.source})` });
    return first?.command ?? null;
  };

  // Database: the variable name from .env files, the sample URL from wherever it is known.
  const dbEnv = ofKind(findings, "database-env").sort((a, b) => Number(!a.url) - Number(!b.url))[0];
  const dbUrl = dbEnv?.url ? dbEnv : ofKind(findings, "database-url")[0];
  let database: Config["database"] = null;
  if (dbEnv || dbUrl) {
    note("database", dbEnv);
    if (dbUrl !== dbEnv) note("database", dbUrl);
    const found = dbEnv?.url ?? (dbUrl as Of<"database-url"> | undefined)?.url;
    const env = dbEnv?.name ?? "DATABASE_URL";
    const answered = answers["database-url"];
    database = { env, url: found ?? answered ?? "" };
    if (!found && answered) addSource(sources, "database", ANSWERED);
    if (!found && answered === undefined) {
      questions.push({
        id: "database-url",
        prompt: `Sample DB URL for ${env} (postgres://user@localhost:5432/db — no password needed, it will not be saved)`,
        default: {
          answer: defaultDatabaseUrl(project),
          meaning: `${defaultDatabaseUrl(project)} (the review database is a server of its own)`,
        },
      });
    }
  }

  // Services: a Procfile wins over package.json-style dev scripts; Procfile.dev is the dev manifest (`foreman -f`
  // runs that file alone), so Procfile beside it names no server. A Makefile target only when nothing else does.
  const serviceFindings = ofKind(findings, "service");
  const inFile = (file: string) => serviceFindings.filter((f) => f.source.startsWith(`${file}:`));
  const procDev = inFile("Procfile.dev");
  const fromProcfile = procDev.length ? procDev : inFile("Procfile");
  const fromMake = (f: Of<"service">) => /^(Makefile|justfile|Justfile)/.test(f.source);
  let chosen = fromProcfile.length ? fromProcfile : serviceFindings.filter((f) => !fromMake(f));
  if (!chosen.length) chosen = serviceFindings.filter(fromMake).slice(0, 1);
  // Declared dev servers are enough: guesses (a bare `start`, `make dev`) only fill a void.
  if (chosen.some((f) => f.confidence === "sure")) {
    chosen = chosen.filter((f) => f.confidence === "sure");
  }
  const seen = new Set<string>();
  chosen = chosen.filter((f) => {
    const key = `${f.cwd}|${f.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  for (const f of ofKind(findings, "background")) {
    const said = "a background process by its name, not a web server: not started in a review";
    note("services", { ...f, source: `${f.source} (${said})` });
  }

  const portEnvs = ofKind(findings, "port-env");
  const usedPortEnvs = new Set<Of<"port-env">>();
  const services: Record<string, ServiceConfig> = {};
  const defaultPorts = new Map<string, number>();
  const unknownPort: string[] = [];
  for (const f of chosen) {
    const name = uniqueName(services, f.name);
    const port =
      portEnvs.find((p) => !usedPortEnvs.has(p) && serviceOfPort(p.name) === name) ??
      portEnvs.find((p) => !usedPortEnvs.has(p) && p.cwd === f.cwd && p.name === "PORT") ??
      portEnvs.find((p) => !usedPortEnvs.has(p) && p.cwd === f.cwd && isGenericPort(p.name));
    if (port) usedPortEnvs.add(port);
    // The script fixes its port by a flag: the command is rewritten to take it from our variable.
    const portEnv = port && port.listenHost === undefined ? port.name : "PORT";
    // A port spelled in code is a guess: it fills an emptiness, it does not overrule the script's own flag.
    const userPort =
      port?.confidence === "sure"
        ? (port.defaultPort ?? f.flagPort?.port)
        : (f.flagPort?.port ?? port?.defaultPort);
    if (userPort) defaultPorts.set(name, userPort);
    const env: Record<string, string> = {};
    // ADDR=:8080 — the service reads an address, so the port goes into the same shape.
    if (port?.listenHost !== undefined) env[port.name] = `${port.listenHost}:{{${name}.port}}`;
    // The script set PORT itself and the assignment is dropped: the tool still reads PORT, ours.
    if (f.flagPort?.flag === "PORT=" && portEnv !== "PORT") env.PORT = `{{${name}.port}}`;
    const past = f.flagPort?.past?.replace('"$PORT"', () => `"$${portEnv}"`);
    services[name] = {
      command: past ?? (f.flagPort ? withPortFlag(f.command, f.flagPort, portEnv) : f.command),
      cwd: f.cwd,
      portEnv: port?.name ?? "PORT",
      ...(userPort ? { userPort } : {}),
      health: "/",
      env,
    };
    note(`services.${name}`, f);
    note(`services.${name}`, port);
    if (f.flagPort) {
      addSource(
        sources,
        `services.${name}`,
        f.flagPort.implied
          ? `the script reads no PORT (default port ${f.flagPort.port}): command adds ${f.flagPort.flag} "$${portEnv}"`
          : `the script sets port ${f.flagPort.port} with ${f.flagPort.flag === "PORT=" ? `PORT=${f.flagPort.port}` : `flag ${f.flagPort.flag}`}: command rewritten, port taken from $${portEnv}`,
      );
    }
    if (f.opensBrowser) {
      addSource(
        sources,
        `services.${name}`,
        f.opensBrowser.removed
          ? `the script opens a browser (${f.opensBrowser.flag}): command runs its line without it`
          : `the script opens a browser (${f.opensBrowser.flag}) and Twinfork cannot cut it out of a compound line: every version would open one, edit the command`,
      );
    }
    // Nothing says the server reads the variable: a server that ignores it takes its default port, and the branch
    // fails on the one the base holds. Init cannot read the server's own port flag, so it says what it does not know.
    if (!port && !f.flagPort && !f.readsPort) {
      addSource(
        sources,
        `services.${name}`,
        'port not confirmed: nothing says the server reads PORT; if it takes a port flag, put --port "$PORT" in the command',
      );
    }
    if (!userPort) unknownPort.push(name);
  }

  // A port variable nobody listens on means a server we could not find: ask for its command.
  for (const p of portEnvs) {
    if (usedPortEnvs.has(p)) continue;
    if (Object.values(services).some((s) => s.portEnv === p.name)) continue;
    const inServiceDir = chosen.some((f) => f.cwd === p.cwd && p.cwd !== ".");
    if (inServiceDir) continue;
    const id = `service:${p.name}`;
    const command = answers[id];
    if (command === undefined) {
      questions.push({
        id,
        prompt: `Found port variable ${p.name} (${p.source}) but not what listens on it. Start command for this server (Enter to skip)`,
        default: {
          answer: "",
          meaning: `service not added: ${p.name} (${p.source}) names a port, but no script that listens on it was found`,
        },
      });
    } else if (command) {
      const name = uniqueName(services, serviceOfPort(p.name) || p.cwd.split("/").pop() || "app");
      const env: Record<string, string> = {};
      if (p.listenHost !== undefined) env[p.name] = `${p.listenHost}:{{${name}.port}}`;
      services[name] = {
        command,
        cwd: p.cwd,
        portEnv: p.name,
        ...(p.defaultPort ? { userPort: p.defaultPort } : {}),
        health: "/",
        env,
      };
      if (p.defaultPort) defaultPorts.set(name, p.defaultPort);
      addSource(sources, `services.${name}`, `${ANSWERED} (port from ${p.name})`);
    }
  }

  writeOwnAddresses(findings, services, defaultPorts, sources);

  // A service whose port is nowhere: silence would send everything that talks to it to the
  // user's own instance (rule 3). Worth a question when another service or an address could point at it.
  const referenced =
    Object.keys(services).length > 1 || ofKind(findings, "local-url-env").length > 0;
  for (const name of referenced ? unknownPort : []) {
    const svc = services[name];
    if (!svc || svc.userPort) continue;
    const id = `port:${name}`;
    const answer = answers[id];
    if (answer === undefined) {
      questions.push({
        id,
        prompt: `Which port does service ${name} listen on for you (number; Enter — unknown, Twinfork assigns one via ${svc.portEnv})`,
        default: { answer: "", meaning: "port unknown" },
      });
    } else if (/^\d{1,5}$/.test(answer.trim()) && Number(answer) >= 1 && Number(answer) <= 65535) {
      svc.userPort = Number(answer);
      defaultPorts.set(name, svc.userPort);
      addSource(sources, `services.${name}`, `${ANSWERED} (port ${svc.userPort})`);
    }
  }

  // The server a front falls back to, named by the person (`origin:<NAME>`, the one question of a
  // first run): it listens on that port for them, so the review gives it a port of its own in PORT.
  for (const f of ofKind(findings, "local-url-env")) {
    const command = answers[originId(f.name)]?.trim();
    if (!command || [...defaultPorts.values()].includes(f.port)) continue;
    const name = uniqueName(services, originService(f.name));
    services[name] = { command, cwd: ".", portEnv: "PORT", userPort: f.port, health: "/", env: {} };
    defaultPorts.set(name, f.port);
    addSource(sources, `services.${name}`, `${ANSWERED} (serves ${f.name} → localhost:${f.port})`);
  }

  // Nothing starts a server, but the repository is a site of plain files: Twinfork serves the folder itself.
  const site = Object.keys(services).length ? undefined : ofKind(findings, "static-site")[0];
  if (site) {
    services.site = { static: site.dir, cwd: ".", portEnv: "PORT", health: "/", env: {} };
    addSource(
      sources,
      "services.site",
      `${site.source} (plain files, no server: Twinfork serves them)`,
    );
  }
  const siteRoutes = site ? ["/", ...site.pages.map((p) => `/${p}`)] : [];

  const unlinkedOrigins = linkLocalUrls(findings, services, defaultPorts, sources);
  shiftHelperPorts(findings, services, sources);

  const routes = dedupe([...ofKind(findings, "route").map((f) => f.path), ...siteRoutes]);

  let login: Config["login"] = null;
  if (answers.login === undefined) {
    questions.push({
      id: "login",
      prompt: "Test user to log into the app: login_page_path user password (Enter — none)",
      default: { answer: "", meaning: "no login" },
    });
  } else {
    const [path, user, password] = answers.login.trim().split(/\s+/);
    if (path && user && password !== undefined) login = { path, user, password };
  }

  return {
    config: {
      version: 1,
      install: install?.command ?? null,
      database,
      migrate: pick("migrate"),
      seed: pick("seed"),
      ...(test ? { test } : {}),
      services,
      routes: routes.length ? routes : ["/"],
      login,
    },
    sources,
    questions,
    unlinkedOrigins,
    otherDatabases: ofKind(findings, "other-database"),
  };
}

/**
 * A helper server's port variable (`OPENPENCIL_DEV_MCP_PORT`) → the service's port shifted, `{{web.port+10000}}`: each
 * version's helper on a port of its own. The service is the one of the variable's folder, else the one whose folder
 * holds it (the root holds every folder); a value already there stays.
 */
function shiftHelperPorts(
  findings: Finding[],
  services: Record<string, ServiceConfig>,
  sources: Record<string, string[]>,
) {
  for (const f of ofKind(findings, "helper-port-env")) {
    const within = (cwd: string) => cwd === "." || f.cwd === cwd || f.cwd.startsWith(`${cwd}/`);
    const [name, svc] =
      Object.entries(services)
        .filter(([, s]) => within(s.cwd))
        .sort(([, a], [, b]) => b.cwd.length - a.cwd.length)[0] ?? [];
    if (!name || !svc || svc.env[f.name] !== undefined) continue;
    svc.env[f.name] = `{{${name}.port+${HELPER_PORT_OFFSET}}}`;
    addSource(
      sources,
      `services.${name}`,
      `${f.name} (${f.source}): the port of a helper server every version would take — each gets its own, ${name}'s port +${HELPER_PORT_OFFSET}`,
    );
  }
}

/** VITE_API_URL=http://localhost:3001 next to web, where api defaults to 3001 → {{api.url}}. */
function linkLocalUrls(
  findings: Finding[],
  services: Record<string, ServiceConfig>,
  defaultPorts: Map<string, number>,
  sources: Record<string, string[]>,
): UnlinkedOrigin[] {
  const unlinked: UnlinkedOrigin[] = [];
  for (const f of ofKind(findings, "local-url-env")) {
    // `NODE_ENV === "development" ? ["http://localhost:5173"]` is not an address of a service.
    if (!isLinkableAddressName(f.name)) continue;
    const target = [...defaultPorts].find(([, port]) => port === f.port)?.[0];
    const own = ownServer(f, services);
    const readers: string[] = [];
    for (const [name, svc] of Object.entries(services)) {
      if (name === target || name === own) continue;
      if (f.cwd !== "." && f.cwd !== svc.cwd) continue;
      readers.push(name);
      if (!target) continue;
      svc.env[f.name] = linkTo(target);
      addSource(sources, `services.${name}`, `${f.name}: ${f.source}`);
    }
    // Nobody listens there: only a name of an address (`_ORIGIN`, `_URL`, `_BASE`) is a question for the person.
    if (!target && readers.length && isServiceAddressName(f.name)) {
      unlinked.push({ name: f.name, port: f.port, source: f.source, services: readers });
    }
  }
  return unlinked;
}

/**
 * The app's own address goes into the config as the person's (`http://localhost:3000`): a pair turns it into the address the
 * browser has the page at, its proxy (src/env.ts). `{{app.url}}` is the server's port, and a sign-in that checks where the
 * page is against it refuses. The address names the server's port where nothing else does.
 */
function writeOwnAddresses(
  findings: Finding[],
  services: Record<string, ServiceConfig>,
  defaultPorts: Map<string, number>,
  sources: Record<string, string[]>,
) {
  for (const f of ofKind(findings, "local-url-env")) {
    const name = ownServer(f, services);
    const svc = name && services[name];
    // An env file, read first, says the path; the code's fallback after it does not.
    if (!svc || svc.env[f.name] !== undefined) continue;
    svc.env[f.name] = `http://localhost:${f.port}${f.path ?? ""}`;
    svc.userPort = f.port;
    defaultPorts.set(name, f.port);
    addSource(
      sources,
      `services.${name}`,
      `${f.name}, its own address, each version gets its own: ${f.source}`,
    );
  }
}

/**
 * An address the app knows itself by (`BASE_URL`, `APP_URL`, `SITE_URL`, `NEXTAUTH_URL`…) in the folder of the one server
 * found there, whose port is not known to be another, is that server: not asked — the answer would add a second service with
 * the same command.
 */
const OWN_ADDRESS =
  /^(?:NEXT_PUBLIC_|VITE_|PUBLIC_)?(?:BASE|APP|SITE|WEB|PUBLIC)_URL$|^(?:NEXTAUTH|AUTH)_URL$/;
function ownServer(
  f: { name: string; port: number; cwd: string },
  services: Record<string, ServiceConfig>,
): string | undefined {
  if (!OWN_ADDRESS.test(f.name)) return undefined;
  const here = Object.entries(services).filter(([, s]) => s.cwd === f.cwd);
  const [one] = here;
  if (here.length !== 1 || !one) return undefined;
  const [name, svc] = one;
  return svc.userPort === undefined || svc.userPort === f.port ? name : undefined;
}

function addSource(sources: Record<string, string[]>, key: string, source: string) {
  const list = sources[key] ?? [];
  list.push(source);
  sources[key] = list;
}

function uniqueName(existing: Record<string, unknown>, raw: string): string {
  const base =
    raw
      .toLowerCase()
      .replace(/^@[^/]+\//, "")
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^[^a-z]+|-+$/g, "") || "app";
  let name = base;
  for (let i = 2; name in existing; i++) name = `${base}-${i}`;
  return name;
}

function dedupe<T>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = JSON.stringify(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
