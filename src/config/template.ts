// The templates of `services.<name>.env`, one reading for the schema (what it refuses when the file is read) and the
// environment (what it puts, src/env.ts): `{{<service>.port}}`, `{{<service>.url}}`, `{{db.url}}`, and
// `{{<service>.port+N}}` — the service's port shifted, for a port of the project's own that every version would hold
// otherwise (a helper server: a dev MCP or inspector).
import { PORT_RANGE } from "../port-range.js";

/** `{{ name.port }}`, `{{name.url}}`, `{{name.port+N}}`; the groups: name, what, N. */
export const TEMPLATE = /\{\{\s*([a-z][a-z0-9-]*)\.(port|url)\s*(?:\+\s*(\d+)\s*)?\}\}/g;

/**
 * The shifts that put every port Twinfork hands out (PORT_RANGE) outside that range and below 65536: past every
 * port of another version, and still a port.
 */
export const SHIFT = {
  min: PORT_RANGE.to - PORT_RANGE.from + 1,
  max: 65535 - PORT_RANGE.to,
} as const;

/** What is wrong with one template, or undefined: `services` — the config's service names. */
export function templateProblem(
  whole: string,
  name: string,
  what: string,
  shift: string | undefined,
  services: readonly string[],
): string | undefined {
  if (name === "db" && what === "url" && shift === undefined) return undefined;
  if (!services.includes(name)) return `${whole}: unknown service "${name}"`;
  if (shift === undefined) return undefined;
  if (what !== "port") {
    return `${whole}: only a port shifts — {{${name}.port+N}}; an address takes {{${name}.url}}`;
  }
  const n = Number(shift);
  if (n < SHIFT.min || n > SHIFT.max) {
    return `${whole}: the shift is +${SHIFT.min} to +${SHIFT.max} — the ports Twinfork hands out are ${PORT_RANGE.from}–${PORT_RANGE.to}, and the shifted one must land past them (another version's port) and below 65536`;
  }
  return undefined;
}

/** The problems of every template in `value`, each once. */
export function templateProblems(value: string, services: readonly string[]): string[] {
  const out = new Set<string>();
  for (const m of value.matchAll(TEMPLATE)) {
    const problem = templateProblem(m[0], m[1] as string, m[2] as string, m[3], services);
    if (problem) out.add(problem);
  }
  return [...out];
}
