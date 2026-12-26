// Procfile / Procfile.dev, root only: `name: command` lines. By Heroku convention `web` is the process that
// answers HTTP; `release:` is a migrate hook, not literally named "migrate", so it's reported as a guess;
// `worker`, `clock` and `scheduler` answer no HTTP and are no servers. A line that only runs a script of a package
// (`npm run dev -w apps/web`) is that script's service: its folder and its port are known from there.
import type { Detector, Finding } from "../types.js";
import { serviceOfScriptRun } from "./package-json.js";

const PROCFILE_LINE = /^([A-Za-z0-9_-]+):\s*(.+)$/;
const BACKGROUND = new Set(["worker", "clock", "scheduler"]);

export const detectProcfileTasks: Detector = (project) => {
  const findings: Finding[] = [];

  for (const filename of ["Procfile", "Procfile.dev"]) {
    const text = project.read(filename);
    if (text === undefined) continue;

    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = PROCFILE_LINE.exec(line);
      const name = match?.[1];
      const command = match?.[2]?.trim();
      if (!name || !command) continue;

      const source = `${filename}:${name}`;
      if (name === "release") {
        findings.push({ kind: "migrate", command, source, confidence: "guess" });
      } else if (BACKGROUND.has(name)) {
        findings.push({ kind: "background", source, confidence: "guess" });
      } else {
        const script = serviceOfScriptRun(project, command);
        findings.push(
          script
            ? { ...script, name, source: `${source} → ${script.source}` }
            : { kind: "service", name, cwd: ".", command, source, confidence: "sure" },
        );
      }
    }
  }

  return findings;
};
