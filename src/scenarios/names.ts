// Scenario names: they double as file names, so the rules live in one place that the file
// layer and the portal share (no zod here — the portal bundle imports this).
import { pathname } from "../text/address.js";

/** Letters, digits, dash, underscore, inner dots. */
export const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u;
export const NAME_MAX = 80;

/** Is `name` fine as a scenario name (and so as a file name)? */
export const validName = (name: string): boolean => name.length <= NAME_MAX && NAME_RE.test(name);

/** `/projects/proj-website-redesign?tab=1` → `projects-proj-website-redesign`; `/` → `home`. */
export function slugOf(start: string): string {
  const path = pathname(start);
  const slug = path
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "home";
}

/** The default name for a recording started at `start`, unique among `existing`: `-2`, `-3`. */
export function defaultName(start: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  const base = slugOf(start);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  }
}
