// docker-compose: only turns a postgres-image service into a database-url. App services stay
// in Docker — Twinfork never runs them, so they are not reported here.
import { parseEnv } from "node:util";
import { parse as parseYaml } from "yaml";
import type { Detector, Finding, ProjectFiles } from "../types.js";

const COMPOSE_FILES = ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"];

const POSTGRES_IMAGE = /^(postgres(?::|$)|postgis\/|bitnami\/postgresql)/i;

// ${VAR}, ${VAR-default}, ${VAR:-default}, and bare $VAR.
const VAR_REF =
  /\$\{([A-Za-z_][A-Za-z0-9_]*)(:?-)([^}]*)\}|\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g;

type DotenvMap = Record<string, string | undefined>;

function interpolate(value: string, dotenv: DotenvMap): string {
  return value.replace(VAR_REF, (_match, braceName, sep, fallback, plainBrace, bareName) => {
    const name: string | undefined = braceName ?? plainBrace ?? bareName;
    if (!name) return _match;
    const fromEnv = dotenv[name];
    if (sep === ":-") return fromEnv && fromEnv !== "" ? fromEnv : (fallback ?? "");
    if (sep === "-") return fromEnv !== undefined ? fromEnv : (fallback ?? "");
    return fromEnv ?? "";
  });
}

function readRootDotenv(project: ProjectFiles): DotenvMap {
  const content = project.read(".env");
  return content === undefined ? {} : parseEnv(content);
}

interface ComposeService {
  image?: unknown;
  environment?: unknown;
  ports?: unknown;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function environmentToMap(environment: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  if (Array.isArray(environment)) {
    for (const entry of environment) {
      if (typeof entry !== "string") continue;
      const eq = entry.indexOf("=");
      if (eq === -1) continue;
      map[entry.slice(0, eq)] = entry.slice(eq + 1);
    }
  } else if (isRecord(environment)) {
    for (const [key, value] of Object.entries(environment)) {
      map[key] = value === undefined || value === null ? "" : String(value);
    }
  }
  return map;
}

/** Host port published for container port 5432, if any. */
function findHostPort(ports: unknown, dotenv: DotenvMap): string | undefined {
  if (!Array.isArray(ports)) return undefined;
  for (const entry of ports) {
    if (typeof entry === "string") {
      const resolved = interpolate(entry, dotenv);
      const parts = resolved.split(":");
      const containerRaw = parts[parts.length - 1] ?? "";
      const containerPort = containerRaw.split("/")[0];
      if (containerPort !== "5432") continue;
      if (parts.length >= 2) return parts[parts.length - 2];
      continue;
    }
    if (isRecord(entry)) {
      const target = entry.target !== undefined ? String(entry.target) : undefined;
      if (target !== "5432") continue;
      if (entry.published !== undefined) return interpolate(String(entry.published), dotenv);
    }
  }
  return undefined;
}

function databaseUrl(service: ComposeService, dotenv: DotenvMap): string | undefined {
  const hostPort = findHostPort(service.ports, dotenv);
  if (!hostPort) return undefined;

  const env = environmentToMap(service.environment);
  const user = interpolate(env.POSTGRES_USER ?? "postgres", dotenv);
  const password = interpolate(env.POSTGRES_PASSWORD ?? "", dotenv);
  const db = env.POSTGRES_DB !== undefined ? interpolate(env.POSTGRES_DB, dotenv) : user;

  const auth = password === "" ? user : `${user}:${password}`;
  return `postgres://${auth}@localhost:${hostPort}/${db}`;
}

export const detectCompose: Detector = (project) => {
  const findings: Finding[] = [];
  const dotenv = readRootDotenv(project);

  for (const file of COMPOSE_FILES) {
    const content = project.read(file);
    if (content === undefined) continue;

    let doc: unknown;
    try {
      doc = parseYaml(content);
    } catch {
      continue;
    }
    if (!isRecord(doc) || !isRecord(doc.services)) continue;

    for (const [name, raw] of Object.entries(doc.services)) {
      if (!isRecord(raw)) continue;
      const service = raw as ComposeService;
      const image = typeof service.image === "string" ? service.image : undefined;
      if (!image || !POSTGRES_IMAGE.test(image)) continue;

      const url = databaseUrl(service, dotenv);
      if (!url) continue;

      findings.push({
        kind: "database-url",
        url,
        source: `${file}#services.${name}`,
        confidence: "sure",
      });
    }
  }

  return findings;
};
