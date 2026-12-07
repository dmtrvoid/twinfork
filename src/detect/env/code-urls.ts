// Env variables whose fallback in code points at a local service, e.g.
//   process.env.API_ORIGIN ?? "http://localhost:8080"     os.Getenv("API_URL") … "localhost:8080"
// Without an explicit value such a variable silently targets the user's own instance, so init
// must set it. Language-neutral: an UPPER_SNAKE name and a localhost address on one line.
import { isInfraName } from "../../envvars.js";
import { LOOPBACK_SOURCE } from "../../text/loopback.js";
import type { Detector, Finding } from "../types.js";
import { packageDir, walkSources } from "./walk.js";

const LINE = new RegExp(
  `\\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\\b[^\\n]{0,80}?${LOOPBACK_SOURCE}:(\\d{2,5})`,
  "g",
);
const CONFIG_FILES = /(^|\/)(next|vite|nuxt|astro|svelte)\.config\.[cm]?[jt]s$/;

export const detectCodeUrls: Detector = (project) => {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  walkSources(project, (rel, content) => {
    const cwd = packageDir(project, rel);
    for (const m of content.matchAll(LINE)) {
      const [, name, port] = m;
      if (!name || !port || /PORT$/.test(name) || isInfraName(name)) continue;
      const key = `${cwd}|${name}|${port}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        kind: "local-url-env",
        name,
        port: Number(port),
        cwd,
        source: rel,
        confidence: CONFIG_FILES.test(rel) ? "sure" : "guess",
      });
    }
  });
  return findings;
};
