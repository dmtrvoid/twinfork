// OpenAPI/Swagger specs: one `api` finding per method+path.
import { parse as parseYaml } from "yaml";
import type { Detector, Finding, ProjectFiles } from "../types.js";

const MAX_DEPTH = 3;
const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "vendor", ".next", "coverage"]);

function isOpenapiFile(name: string): boolean {
  return /^openapi\.(ya?ml|json)$/i.test(name) || /^swagger\./i.test(name);
}

function join(dir: string, name: string): string {
  return dir === "." ? name : `${dir}/${name}`;
}

function findSpecFiles(project: ProjectFiles): string[] {
  const found: string[] = [];

  function walk(dir: string, depth: number): void {
    for (const name of project.list(dir)) {
      // Dot-dirs cover .git and, critically, Claude Code's own .claude/worktrees/**, which
      // otherwise nests a full duplicate source tree and multiplies every finding.
      if (name.startsWith(".") || SKIP_DIRS.has(name)) continue;
      const rel = join(dir, name);
      if (isOpenapiFile(name) && project.read(rel) !== undefined) {
        found.push(rel);
        continue;
      }
      if (depth < MAX_DEPTH) walk(rel, depth + 1);
    }
  }

  walk(".", 1);
  return found;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export const detectOpenapi: Detector = (project) => {
  const findings: Finding[] = [];

  for (const file of findSpecFiles(project)) {
    const content = project.read(file);
    if (content === undefined) continue;

    let doc: unknown;
    try {
      doc = parseYaml(content);
    } catch {
      continue;
    }
    if (!isRecord(doc) || !isRecord(doc.paths)) continue;

    for (const [path, rawItem] of Object.entries(doc.paths)) {
      if (!isRecord(rawItem)) continue;

      for (const method of HTTP_METHODS) {
        if (!isRecord(rawItem[method])) continue;
        const source = `${file}#paths.${path}.${method}`;
        findings.push({
          kind: "api",
          method: method.toUpperCase(),
          path,
          source,
          confidence: "sure",
        });
      }
    }
  }

  return findings;
};
