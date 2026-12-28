// Contract between detectors and init. A detector reads language-neutral files and reports
// what it saw; init merges findings and asks the human about gaps. Detectors never guess
// silently: a weak signal is reported with confidence "guess".
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import type { OtherDatabase } from "../envvars.js";

export type Confidence = "sure" | "guess";

interface Base {
  /** Where it came from, e.g. "package.json#scripts.dev", "Makefile:seed", ".env.example:3". */
  source: string;
  confidence: Confidence;
}

export type Finding = Base &
  (
    | { kind: "install"; command: string }
    | { kind: "migrate"; command: string }
    | { kind: "seed"; command: string }
    /**
     * The project's test command, which takes file paths after it; a guess: whether it does, the script cannot say. `report` —
     * the JUnit XML it writes, relative to the root (`tasks/test-command.ts`); absent — its runner is not known to write one.
     */
    | { kind: "test"; command: string; report?: string }
    /** Files that are e2e specs, not unit tests: `test.exclude`, from an e2e runner's config (`e2e.ts`). */
    | { kind: "test-exclude"; patterns: string[] }
    /** A long-running process worth serving. `name` is derived from its folder or target. */
    | {
        kind: "service";
        name: string;
        command: string;
        cwd: string;
        /**
         * The script itself fixes the port by a flag (`next dev -p 3001`): the flag and the port;
         * `dashes` — the package manager needs `--` before a flag for the script (npm, pnpm < 7).
         * `implied` — the script has no flag: the tool reads no PORT (bare `vite`), the port is its default.
         * `flag` is `PORT=` when the script sets the variable itself (`cross-env PORT=8001 vite dev`).
         * `past` — the script's own command run past the script (`pnpm exec vitepress dev --port "$PORT"`): a second
         * flag appended after the script's would reach a tool that takes both (cac makes them an array, vitepress
         * falls), and an assignment in the script would win over ours. Only for a script of one command.
         */
        flagPort?: {
          flag: string;
          port: number;
          dashes: boolean;
          implied?: boolean;
          past?: string;
        };
        /**
         * The script asks the tool to open a browser (`--open`): `flag` is what it says, `removed` — `command` runs the
         * script's line past the script, without it (a compound line cannot be cut: the flag stays and init says so).
         */
        opensBrowser?: { flag: string; removed: boolean };
        /** The script runs a tool known to take its port from PORT (`next dev`): the port needs no word of doubt. */
        readsPort?: boolean;
      }
    /** An env var a process reads its port from, e.g. PORT=3000 in apps/web/.env.example. */
    | {
        kind: "port-env";
        name: string;
        defaultPort?: number;
        /** The variable holds an address (ADDR=:8080), not a bare port: this is its host part. */
        listenHost?: string;
        cwd: string;
      }
    /** A process that serves no HTTP by its name (`worker` of a Procfile): a review does not start it, `init` says so. */
    | { kind: "background" }
    /** The env var carrying the Postgres URL, with a sample value when one is known. */
    | { kind: "database-env"; name: string; url?: string }
    /** A sample Postgres URL without a known var name, e.g. built from docker-compose. */
    | { kind: "database-url"; url: string }
    /**
     * A sign that the project's database is not Postgres: `by` — the driver in the
     * dependencies (`mysql2`) or the variable (`DATABASE_URL`, `DB_CONNECTION`); never its value.
     */
    | { kind: "other-database"; database: OtherDatabase; by: string }
    /**
     * A variable the project reads a helper server's port from (`OPENPENCIL_DEV_MCP_PORT`): every version would take the
     * same port, so the service that runs the helper gets `{{<service>.port+N}}` in it.
     */
    | { kind: "helper-port-env"; name: string; cwd: string }
    /** An env var pointing at another local service, e.g. VITE_API_URL=http://localhost:3001. */
    | {
        kind: "local-url-env";
        name: string;
        port: number;
        /** What follows the port in an env file (`/api/auth`), its query left out. */
        path?: string;
        cwd: string;
      }
    | { kind: "route"; path: string }
    /** A folder of plain files with an index.html (`static-site.ts`); `pages` — its other top-level HTML files. */
    | { kind: "static-site"; dir: string; pages: string[] }
    | { kind: "api"; method: string; path: string }
  );

export type FindingKind = Finding["kind"];

/** Read-only view of the project, so detectors can be tested on in-memory fixtures. */
export interface ProjectFiles {
  /** Relative POSIX path → text, or undefined when missing or not a file. */
  read(rel: string): string | undefined;
  exists(rel: string): boolean;
  /** Direct children of a directory (names only); [] when missing. */
  list(relDir: string): string[];
}

export type Detector = (project: ProjectFiles) => Finding[];

const SKIP = new Set(["node_modules", ".git", ".twinfork"]);

export function fsProject(root: string): ProjectFiles {
  const abs = (rel: string) => join(root, ...rel.split("/"));
  return {
    read(rel) {
      try {
        return statSync(abs(rel)).isFile() ? readFileSync(abs(rel), "utf8") : undefined;
      } catch {
        return undefined;
      }
    },
    exists: (rel) => existsSync(abs(rel)),
    list(relDir) {
      try {
        return readdirSync(abs(relDir)).filter((n) => !SKIP.has(n));
      } catch {
        return [];
      }
    },
  };
}

/** `files` maps relative POSIX paths to contents; directories are implied. */
export function memoryProject(files: Record<string, string>): ProjectFiles {
  const norm = (p: string) => {
    const n = posix.normalize(p).replace(/\/$/, "");
    return n === "." ? "" : n.replace(/^\.\//, "");
  };
  const paths = Object.keys(files).map(norm);
  const content = new Map(Object.entries(files).map(([k, v]) => [norm(k), v]));
  return {
    read: (rel) => content.get(norm(rel)),
    exists: (rel) => {
      const r = norm(rel);
      return r === "" || paths.some((p) => p === r || p.startsWith(`${r}/`));
    },
    list(relDir) {
      const d = norm(relDir);
      const prefix = d === "" ? "" : `${d}/`;
      const names = paths
        .filter((p) => p.startsWith(prefix))
        .map((p) => p.slice(prefix.length).split("/")[0] ?? "")
        .filter((n) => n && !SKIP.has(n));
      return [...new Set(names)];
    },
  };
}
