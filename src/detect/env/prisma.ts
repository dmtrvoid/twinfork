// A Prisma schema says itself that the project's database is Postgres, and which variable carries its address: a fresh
// clone has no .env to say so, and its migrations would run with no database at all.
import { candidateDirs } from "../dirs.js";
import type { Detector, Finding, ProjectFiles } from "../types.js";

const DATASOURCE = /^\s*datasource\s+\w+\s*\{([^}]*)\}/m;
const POSTGRES = /^\s*provider\s*=\s*"postgres(?:ql)?"/m;
/** `url = env("POSTGRES_URL")` of the schema; Prisma 7 keeps it in `prisma.config.ts` instead. */
const SCHEMA_URL = /^\s*url\s*=\s*env\(\s*"([A-Za-z_]\w*)"\s*\)/m;
const CONFIG_URL = /\burl\s*:\s*(?:env\(\s*["'`]([A-Za-z_]\w*)["'`]|process\.env\.([A-Za-z_]\w*))/;
const CONFIGS = ["prisma.config.ts", "prisma.config.mts", "prisma.config.js", "prisma.config.mjs"];

/** The schema files of a package: one file, or a folder of them. */
function schemas(project: ProjectFiles, at: (file: string) => string): string[] {
  const folder = project
    .list(at("prisma/schema"))
    .filter((f) => f.endsWith(".prisma"))
    .map((f) => at(`prisma/schema/${f}`));
  return [at("prisma/schema.prisma"), at("schema.prisma"), ...folder];
}

export const detectPrisma: Detector = (project) => {
  const findings: Finding[] = [];
  for (const dir of candidateDirs(project)) {
    const at = (file: string) => (dir === "." ? file : `${dir}/${file}`);
    for (const path of schemas(project, at)) {
      const datasource = DATASOURCE.exec(project.read(path) ?? "")?.[1];
      if (!datasource || !POSTGRES.test(datasource)) continue;
      const config = CONFIGS.map((f) => CONFIG_URL.exec(project.read(at(f)) ?? "")).find(Boolean);
      const name = SCHEMA_URL.exec(datasource)?.[1] ?? config?.[1] ?? config?.[2] ?? "DATABASE_URL";
      findings.push({
        kind: "database-env",
        name,
        source: `${path}#datasource`,
        confidence: "sure",
      });
      break;
    }
  }
  return findings;
};
