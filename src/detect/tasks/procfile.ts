// Procfile / Procfile.dev, root only: `name: command` lines. `release:` is a migrate hook by
// Heroku convention, not literally named "migrate", so it's reported as a guess.
import type { Detector, Finding } from "../types.js";

const PROCFILE_LINE = /^([A-Za-z0-9_-]+):\s*(.+)$/;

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
      } else {
        findings.push({ kind: "service", name, cwd: ".", command, source, confidence: "sure" });
      }
    }
  }

  return findings;
};
