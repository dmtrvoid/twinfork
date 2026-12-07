// A port the project holds for every version: a helper server the dev
// command starts on a fixed port — e.g. a workerd inspector on 9229, an MCP server on 7600. Two versions
// cannot both bind it; the one that comes second dies on «address already in use». What a service's log says
// about it, and what the `health` step says. A leaf: plain strings and functions over them.

/** A line that says a bind failed because the address is taken: node's EADDRINUSE, Rust/Python/Go's words, a tool's own. */
const TAKEN = /EADDRINUSE|address already in use|bind failed|port \d{2,5} is (?:already )?in use/i;
/** A port of such a line: `127.0.0.1:9229`, `ws://127.0.0.1:7600`, `[::]:9229`, `port 9229`. */
const PORT_IN_LINE = /(?:[\w\]:]:(\d{4,5})\b(?!\.\d)|\bport (\d{4,5})\b)/gi;

/**
 * The port a service's log says it found taken — one that is not `ours` (the ports Twinfork handed this pair: those are
 * freed or replaced before a start, `PairManager.freePorts`). Undefined — no such line, or it names no port, or only ours.
 */
export function heldPortOf(
  lines: readonly string[],
  ours: ReadonlySet<number>,
): number | undefined {
  for (const line of lines) {
    if (!TAKEN.test(line)) continue;
    // the address is the last port of the line (a clock in front of it, `17:08:11`, is no port: below 1024)
    const port = Number([...line.matchAll(PORT_IN_LINE)].map((m) => m[1] ?? m[2]).at(-1));
    if (port >= 1024 && port <= 65535 && !ours.has(port)) return port;
  }
  return undefined;
}

/** The offset `init` and the words suggest for a helper's port: it lands past the range Twinfork hands out (src/ports.ts). */
export const HELPER_PORT_OFFSET = 10_000;

/** How the config gives each version its own helper port, when the project reads that port from a variable. */
const configWay = (service: string) =>
  `If the project reads this port from a variable, give each version its own in .twinfork/config.yml: services.${service}.env: { <THAT_VARIABLE>: '{{${service}.port+${HELPER_PORT_OFFSET}}}' }. If the port is fixed in the code, the project has to read it from a variable first.`;

export const HELD_PORT_WORDS = {
  /** The head of every line: what the project does, not «the branch failed». */
  holds: (port: number): string => `The project holds port ${port} for every version`,
  /** The `health` step's note while the version waits for the other one to come up before it starts again. */
  waiting: (port: number, service: string, side: string, other: string): string =>
    `${HELD_PORT_WORDS.holds(port)}: ${service} of ${side} found it taken while ${other} was starting. ${side} starts again once ${other} is up.`,
  /** The journal line when the version starts again. */
  again: (service: string, other: string): string => `${service} starts again, after ${other}`,
  /** The step's error when the version started again after the other and still found the port taken by it. */
  sideBySide: (port: number, service: string, other: string): string =>
    `${HELD_PORT_WORDS.holds(port)}, and ${other} keeps it while it runs: base and branch of this project cannot run side by side. ${configWay(service)}`,
  /** The step's error when the port is taken by a process outside this review. */
  stranger: (port: number, service: string): string =>
    `${HELD_PORT_WORDS.holds(port)}, and another process on this machine has it (\`lsof -nP -iTCP:${port}\` names it): stop it and restart this step. ${configWay(service)}`,
} as const;
