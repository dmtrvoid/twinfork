// Env files: .env.example (and siblings) win over .env, since .env may hold real secrets.
// Only database URLs, ports and local-service URLs are ever lifted out of a value; of a database other
// than Postgres only its kind and the variable's name, never the value.
import { parseEnv } from "node:util";
import {
  DATABASE_URL_NAME,
  DOTENV_FILES,
  INFRA_PORT_NAMES,
  isHelperPortName,
  isListenName,
  otherDatabaseOf,
  parseListen,
} from "../../envvars.js";
import { LOOPBACK_SOURCE } from "../../text/loopback.js";
import { parsePgUrl } from "../../text/pg-url.js";
import { topLevelApps } from "../dirs.js";
import type { Confidence, Detector, Finding, ProjectFiles } from "../types.js";

const EXAMPLE_FILES = [".env.example", ".env.sample", ".env.template", ".env.local.example"];
/** The real files, highest priority first: the first file that sets a name decides. */
const ENV_FILES = [...DOTENV_FILES].reverse();

const NAMED_DIRS = ["backend", "frontend", "web", "api", "server", "client"];
const WILDCARD_PARENTS = ["apps", "packages", "services"];

function join(dir: string, file: string): string {
  return dir === "." ? file : `${dir}/${file}`;
}

/** Directories to search: root, named app dirs, and one level of apps/*, packages/*, services/*. */
function candidateDirs(project: ProjectFiles): string[] {
  const dirs = ["."];
  for (const name of NAMED_DIRS) {
    if (project.exists(name)) dirs.push(name);
  }
  for (const parent of WILDCARD_PARENTS) {
    for (const child of project.list(parent)) {
      dirs.push(`${parent}/${child}`);
    }
  }
  for (const app of topLevelApps(project)) {
    if (!dirs.includes(app)) dirs.push(app);
  }
  return dirs;
}

interface EnvVar {
  value: string;
  line: number;
}

/** util.parseEnv gives the final values; we re-scan lines to find where each key was set. */
function parseWithLines(content: string): Map<string, EnvVar> {
  const parsed = parseEnv(content);
  const lines = content.split(/\r?\n/);
  const result = new Map<string, EnvVar>();
  for (const [key, value] of Object.entries(parsed)) {
    let line = 1;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i] ?? "";
      const trimmed = raw.trimStart();
      if (trimmed === "" || trimmed.startsWith("#")) continue;
      const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=/.exec(trimmed);
      if (match?.[1] === key) line = i + 1;
    }
    result.set(key, { value: value ?? "", line });
  }
  return result;
}

function isPortNumber(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return n >= 1 && n <= 65535 ? n : undefined;
}

const LOCAL_URL = new RegExp(`^https?://${LOOPBACK_SOURCE}:(\\d+)(?:/[^\\s]*)?$`, "i");

function findingsForVar(
  name: string,
  value: string,
  path: string,
  line: number,
  cwd: string,
  confidence: Confidence,
): Finding[] {
  const source = `${path}:${line}`;
  const findings: Finding[] = [];

  // parsePgUrl also reads the short JDBC form (`jdbc:postgresql:app`), which POSTGRES_URL does not.
  if (parsePgUrl(value)) {
    findings.push({ kind: "database-env", name, url: value, source, confidence: "sure" });
  } else if (value === "" && DATABASE_URL_NAME.test(name)) {
    findings.push({ kind: "database-env", name, source, confidence: "guess" });
  }

  const isPortName = name === "PORT" || name.endsWith("_PORT");
  if (isHelperPortName(name)) {
    // a helper server's port, not a server to ask about: each version gets its own (detect/index.ts)
    findings.push({ kind: "helper-port-env", name, cwd, source, confidence: "sure" });
  } else if (isPortName && !INFRA_PORT_NAMES.has(name)) {
    const port = isPortNumber(value);
    if (port !== undefined) {
      findings.push({ kind: "port-env", name, defaultPort: port, cwd, source, confidence: "sure" });
    }
  }
  // ADDR=:8080, HTTP_ADDR=0.0.0.0:3000, LISTEN=localhost:9000 — the port is in the address.
  if (isListenName(name)) {
    const listen = parseListen(value);
    if (listen?.address) {
      findings.push({
        kind: "port-env",
        name,
        defaultPort: listen.port,
        listenHost: listen.host,
        cwd,
        source,
        confidence: "sure",
      });
    }
  }

  const localMatch = LOCAL_URL.exec(value);
  if (localMatch?.[1]) {
    findings.push({
      kind: "local-url-env",
      name,
      port: Number(localMatch[1]),
      cwd,
      source,
      confidence: "sure",
    });
  }

  // Values from the real .env are unvetted; downgrade anything "sure" to "guess".
  if (confidence === "guess") {
    return findings.map((f) => (f.confidence === "sure" ? { ...f, confidence: "guess" } : f));
  }
  return findings;
}

/**
 * A database other than Postgres a variable names. Read in every file, not only in the
 * one that wins for the name: an example's postgres:// does not make the real .env's mysql:// safe.
 */
function otherDatabaseFindings(name: string, value: string, path: string, line: number): Finding[] {
  const database = otherDatabaseOf(name, value);
  return database
    ? [
        {
          kind: "other-database",
          database,
          by: name,
          source: `${path}:${line}`,
          confidence: "sure",
        },
      ]
    : [];
}

export const detectDotenv: Detector = (project) => {
  const findings: Finding[] = [];

  for (const dir of candidateDirs(project)) {
    const seen = new Set<string>();

    for (const file of EXAMPLE_FILES) {
      const path = join(dir, file);
      const content = project.read(path);
      if (content === undefined) continue;
      const vars = parseWithLines(content);
      for (const [name, { value, line }] of vars) {
        findings.push(...otherDatabaseFindings(name, value, path, line));
        if (seen.has(name)) continue;
        seen.add(name);
        findings.push(...findingsForVar(name, value, path, line, dir, "sure"));
      }
    }

    for (const file of ENV_FILES) {
      const envPath = join(dir, file);
      const envContent = project.read(envPath);
      if (envContent === undefined) continue;
      const vars = parseWithLines(envContent);
      for (const [name, { value, line }] of vars) {
        findings.push(...otherDatabaseFindings(name, value, envPath, line));
        if (seen.has(name)) continue;
        seen.add(name);
        findings.push(...findingsForVar(name, value, envPath, line, dir, "guess"));
      }
    }
  }

  return findings;
};
