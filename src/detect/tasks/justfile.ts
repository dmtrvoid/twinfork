// justfile/Justfile recipes, root only. Same name→kind mapping as Makefile targets, but the
// command is `just <recipe>` and recipes may declare parameters before the colon.
import type { Detector, Finding } from "../types.js";

const SERVICE_RECIPES = new Set(["dev", "run", "serve", "start"]);
const MIGRATE_RECIPES = new Set(["migrate", "db-migrate", "db-up"]);
const SEED_RECIPES = new Set(["seed", "db-seed"]);

const RECIPE_LINE = /^([A-Za-z0-9_-]+)(?:\s+[^:=]+)?\s*:(?!=)/;

function parseJustfile(text: string): string[] {
  const names: string[] = [];
  for (const line of text.split("\n")) {
    if (/^\s/.test(line)) continue; // recipe body or indented continuation
    const match = RECIPE_LINE.exec(line);
    if (match?.[1]) names.push(match[1]);
  }
  return names;
}

export const detectJustfileTasks: Detector = (project) => {
  const filename = project.exists("justfile")
    ? "justfile"
    : project.exists("Justfile")
      ? "Justfile"
      : undefined;
  if (!filename) return [];
  const text = project.read(filename);
  if (text === undefined) return [];

  const findings: Finding[] = [];

  for (const name of parseJustfile(text)) {
    const source = `${filename}:${name}`;
    if (SERVICE_RECIPES.has(name)) {
      findings.push({
        kind: "service",
        name: "app",
        cwd: ".",
        command: `just ${name}`,
        source,
        confidence: "guess",
      });
    } else if (MIGRATE_RECIPES.has(name)) {
      findings.push({ kind: "migrate", command: `just ${name}`, source, confidence: "sure" });
    } else if (SEED_RECIPES.has(name)) {
      findings.push({ kind: "seed", command: `just ${name}`, source, confidence: "sure" });
    }
  }

  return findings;
};
