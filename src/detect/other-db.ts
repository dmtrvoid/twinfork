// A project whose database is not Postgres. Twinfork
// gives each version a Postgres of its own and nothing else, so a migrate or a seed would run in the
// person's own MySQL or MongoDB: `init` and the start of a pair refuse them, and the person takes
// them out of the config to review without them. The signs: a driver in the dependencies, the scheme
// of a URL, a driver setting (DB_CONNECTION=mysql) — the same detectors `init` reads the project by.
import type { Config } from "../config/schema.js";
import { otherDatabaseOf } from "../envvars.js";
import { detectDotenv } from "./env/dotenv.js";
import { detectPackageJsonTasks } from "./tasks/package-json.js";
import type { Finding, ProjectFiles } from "./types.js";

export type OtherDatabaseSign = Extract<Finding, { kind: "other-database" }>;

const isSign = (f: Finding): f is OtherDatabaseSign => f.kind === "other-database";

/**
 * The signs of a database other than Postgres in `projects` (the main checkout, whose .env files the
 * commands get, and the version's worktree, whose dependencies they run) and in the services' env of
 * the config. Each once.
 */
export function otherDatabases(projects: ProjectFiles[], config?: Config): OtherDatabaseSign[] {
  const found = projects.flatMap((p) =>
    [...detectDotenv(p), ...detectPackageJsonTasks(p)].filter(isSign),
  );
  for (const [service, s] of Object.entries(config?.services ?? {})) {
    for (const [name, value] of Object.entries(s.env)) {
      const database = otherDatabaseOf(name, value);
      const source = `.twinfork/config.yml#services.${service}.env`;
      if (database)
        found.push({ kind: "other-database", database, by: name, source, confidence: "sure" });
    }
  }
  const seen = new Set<string>();
  return found.filter((f) => {
    const key = `${f.database}|${f.by}|${f.source}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type DatabaseStep = "migrate" | "seed";

/** The start of a pair refused a step before its command ran: the message is `otherDatabaseWords`, the way on with it. */
export class OtherDatabaseError extends Error {}

/** `MySQL: DATABASE_URL (.env:1), mysql2 (package.json#dependencies)` — the variables first; names, never values. */
function signsInWords(found: OtherDatabaseSign[]): string {
  const byDatabase = new Map<string, string[]>();
  const ordered = [...found].sort(
    (a, b) =>
      Number(a.source.includes("#dependencies")) - Number(b.source.includes("#dependencies")),
  );
  for (const f of ordered) {
    const list = byDatabase.get(f.database) ?? [];
    list.push(`${f.by} (${f.source})`);
    byDatabase.set(f.database, list);
  }
  return [...byDatabase]
    .map(([database, list]) => {
      const shown = list.slice(0, 3).join(", ");
      return `${database}: ${shown}${list.length > 3 ? ` and ${list.length - 3} more` : ""}`;
    })
    .join("; ");
}

const and = (words: string[]) => words.join(" and ");

/**
 * What `init` and the start of a pair say. `refused`: the step the start refuses; without it, what
 * `init` says — the steps that will not run, or, when the config has neither, whose database the
 * services get. The next step names the lines of the config to take out: that is the consent.
 * `tests`: the line of the log of the tests of base, which run none of the copy's commands.
 */
export function otherDatabaseWords(
  found: OtherDatabaseSign[],
  config: Pick<Config, "migrate" | "seed">,
  refused?: DatabaseStep | "tests",
): string {
  const head = `the project uses a database other than Postgres — ${signsInWords(found)}`;
  const services = "the services of both versions get that database's address as it is";
  if (refused === "tests") {
    return `tests of base not run: ${head}. Twinfork gives each version its own Postgres and nothing else, so the install, migrate, seed and test commands of the copy would run in that database itself. Every changed test file is not judged.`;
  }
  const steps = (["migrate", "seed"] as const).filter((s) => config[s]);
  if (!steps.length) {
    return `The project uses a database other than Postgres — ${signsInWords(found)}. Twinfork gives each version its own Postgres and nothing else: ${services}.`;
  }
  const commands = and((refused ? [refused] : steps).map((s) => `\`${config[s]}\``));
  const lines = and(steps.map((s) => `\`${s}: null\``));
  const why = `Twinfork gives each version its own Postgres and nothing else, so ${commands} would run in that database itself.`;
  const next = `To review without ${steps.length > 1 ? "them" : "it"}, set ${lines} in .twinfork/config.yml`;
  return refused
    ? `${refused} not run: ${head}. ${why} ${next}.`
    : `${and(steps)} will not run: ${head}. ${why} ${next} — ${services}.`;
}
