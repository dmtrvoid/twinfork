// A variable the project reads the port of a helper server from — one its dev command starts beside the app on a fixed
// port (a dev MCP server's `DEV_MCP_PORT`, an inspector): every version would take the same port and the
// second one dies on it. Read where the project reads it: the code (`process.env.X`)
// and a script that passes it on (`$X`, `${X:-7600}`). The .env files are read by `dotenv.ts`.
import { isHelperPortName } from "../../envvars.js";
import type { Detector, Finding } from "../types.js";
import { packageDir, walkSources } from "./walk.js";

/** `process.env.X`, `process.env["X"]`, `import.meta.env.X`, `Bun.env.X`, `Deno.env.get("X")`, `os.environ["X"]`, `os.Getenv("X")`. */
const CODE_READ =
  /\b(?:process\.env|import\.meta\.env|Bun\.env)\s*(?:\.\s*([A-Z][A-Z0-9_]*)|\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\])|\b(?:Deno\.env\.get|os\.environ\.get|os\.getenv|os\.Getenv|ENV\.fetch)\s*\(\s*["']([A-Z][A-Z0-9_]*)["']|\bos\.environ\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\]/g;
/** A script that reads it: `$X`, `${X}`, `${X:-7600}` — not one that sets it (`X=7600 vite`: the script's word wins over ours). */
const SCRIPT_READ = /\$\{?([A-Z][A-Z0-9_]*)/g;

export const detectHelperPorts: Detector = (project) => {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const add = (name: string, cwd: string, source: string) => {
    if (!isHelperPortName(name) || seen.has(name)) return;
    seen.add(name);
    findings.push({ kind: "helper-port-env", name, cwd, source, confidence: "sure" });
  };

  for (const rel of ["package.json", ...project.list(".").map((d) => `${d}/package.json`)]) {
    const text = project.read(rel);
    if (!text) continue;
    let scripts: unknown;
    try {
      scripts = (JSON.parse(text) as { scripts?: unknown }).scripts;
    } catch {
      continue;
    }
    if (!scripts || typeof scripts !== "object") continue;
    const cwd = rel === "package.json" ? "." : rel.slice(0, -"/package.json".length);
    for (const [key, line] of Object.entries(scripts)) {
      if (typeof line !== "string") continue;
      for (const m of line.matchAll(SCRIPT_READ)) add(m[1] as string, cwd, `${rel}#scripts.${key}`);
    }
  }

  walkSources(project, (rel, content) => {
    for (const m of content.matchAll(CODE_READ)) {
      add((m[1] ?? m[2] ?? m[3] ?? m[4]) as string, packageDir(project, rel), rel);
    }
  });
  return findings;
};
