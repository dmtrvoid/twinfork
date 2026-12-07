// Combines all task-launcher detectors: package.json (install + scripts across workspaces),
// Makefile, justfile/Justfile, Procfile. See each module for its own rules.
import type { Detector } from "../types.js";
import { detectJustfileTasks } from "./justfile.js";
import { detectMakefileTasks } from "./makefile.js";
import { detectPackageJsonTasks } from "./package-json.js";
import { detectProcfileTasks } from "./procfile.js";

export const detectTasks: Detector = (project) => [
  ...detectPackageJsonTasks(project),
  ...detectMakefileTasks(project),
  ...detectJustfileTasks(project),
  ...detectProcfileTasks(project),
];

export { detectJustfileTasks, detectMakefileTasks, detectPackageJsonTasks, detectProcfileTasks };
