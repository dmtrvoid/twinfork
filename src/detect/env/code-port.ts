// The default port a server spells in code: `process.env.PORT ?? 3001`, `PORT || "3000"`. The
// person's own instance listens there when PORT is not set, so init must know it (userPort).
// Both fallbacks are read: `??` (the nullish form) and `||`.
import type { Detector, Finding } from "../types.js";
import { packageDir, walkSources } from "./walk.js";

const PORT_FALLBACK =
  /\b(?:process\.env|Bun\.env|Deno\.env)\s*(?:\.\s*(PORT)|\[\s*["'](PORT)["']\s*\])\s*(?:\?\?|\|\|)\s*["']?(\d{2,5})\b/;

export const detectCodePort: Detector = (project) => {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  walkSources(project, (rel, content) => {
    const m = PORT_FALLBACK.exec(content);
    const port = Number(m?.[3]);
    if (!m || !(port >= 1 && port <= 65535)) return;
    const cwd = packageDir(project, rel);
    if (seen.has(cwd)) return;
    seen.add(cwd);
    findings.push({
      kind: "port-env",
      name: "PORT",
      defaultPort: port,
      cwd,
      source: rel,
      confidence: "guess",
    });
  });
  return findings;
};
