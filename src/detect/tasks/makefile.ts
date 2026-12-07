// Makefile targets, root only. A target line is `name:` (not `.PHONY`, not a `%` pattern rule,
// not a `name := value` variable assignment). A `## comment` after the colon documents intent.
import type { Detector, Finding } from "../types.js";

const SERVICE_TARGETS = new Set(["dev", "run", "serve", "start"]);
const MIGRATE_TARGETS = new Set(["migrate", "db-migrate", "db-up"]);
const SEED_TARGETS = new Set(["seed", "db-seed"]);

/** A `dev` target that just brings up docker compose isn't a service to run directly. */
const COMPOSE_UP = /docker[\s-]compose\s+up/;

interface ParsedTarget {
  name: string;
  comment?: string;
  body: string;
}

const TARGET_LINE = /^([A-Za-z0-9_.-]+)\s*::?(?!=)(.*)$/;
const COMMENT = /##\s*(.+)$/;

function parseMakefile(text: string): ParsedTarget[] {
  const lines = text.split("\n");
  const targets: ParsedTarget[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const match = TARGET_LINE.exec(line);
    if (!match) continue;
    const name = match[1] ?? "";
    if (!name || name.startsWith(".")) continue;

    const comment = COMMENT.exec(match[2] ?? "")?.[1]?.trim();

    const bodyLines: string[] = [];
    let j = i + 1;
    while (j < lines.length) {
      const bodyLine = lines[j] ?? "";
      if (!bodyLine.startsWith("\t")) break;
      bodyLines.push(bodyLine);
      j++;
    }

    targets.push({ name, comment, body: bodyLines.join("\n") });
  }

  return targets;
}

function sourceFor(target: string, comment: string | undefined): string {
  return comment ? `Makefile:${target} — ${comment}` : `Makefile:${target}`;
}

export const detectMakefileTasks: Detector = (project) => {
  const text = project.read("Makefile");
  if (text === undefined) return [];

  const findings: Finding[] = [];

  for (const t of parseMakefile(text)) {
    if (SERVICE_TARGETS.has(t.name)) {
      if (COMPOSE_UP.test(t.body)) continue; // orchestrates docker compose, not a plain service
      findings.push({
        kind: "service",
        name: "app",
        cwd: ".",
        command: `make ${t.name}`,
        source: sourceFor(t.name, t.comment),
        confidence: "guess",
      });
      continue;
    }
    if (MIGRATE_TARGETS.has(t.name)) {
      findings.push({
        kind: "migrate",
        command: `make ${t.name}`,
        source: sourceFor(t.name, t.comment),
        confidence: "sure",
      });
      continue;
    }
    if (SEED_TARGETS.has(t.name)) {
      findings.push({
        kind: "seed",
        command: `make ${t.name}`,
        source: sourceFor(t.name, t.comment),
        confidence: "sure",
      });
    }
  }

  return findings;
};
