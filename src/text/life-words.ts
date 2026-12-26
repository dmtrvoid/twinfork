// What the keeper says when a process of a review lives or dies on its own —
// a version's Postgres that died (the failed step names the database, as a dead service's
// «web exited» names the service), a stopped review's step (the way is «Start»), a step's command a dead keeper
// left. A leaf: plain strings and functions over them.

/** The clock time of `ms`, as a journal line says it. */
const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 8);

/** A line of a service's log that is about a table that is not there (SQLite, Postgres, MySQL, Prisma), not a guess from the status. */
const MISSING_TABLE =
  /no such table|relation .* does not exist|table .* (?:doesn't|does not) exist|unknown table|\bP2021\b/i;

export const LIFE_WORDS = {
  /** The error of the `database` step the keeper found down under a running review: what the plaque shows. */
  dbExited: (port: number): string => `Postgres exited (:${port})`,
  /**
   * The `health` step's note when a service still answers HTTP 5xx after `seconds` seconds of waiting (counted from the start of the wait): it runs, its page fails.
   * `cause` is the line of the service's own log that names what went wrong ("" — none), `log` — the file, `more` — seconds
   * until it counts as up with its page as it is.
   */
  healthFails: (
    name: string,
    status: number,
    seconds: number,
    cause: string,
    log: string,
    more: number,
  ): string =>
    `${name} still answers HTTP ${status} after ${seconds} s of waiting: it runs, but its page fails.${cause ? ` Its log says: ${cause}.` : ""} Look in ${log}.${MISSING_TABLE.test(cause) ? " A missing table usually means `migrate` or `seed` is not in .twinfork/config.yml." : ""} If it still answers HTTP ${status} in ${more} s, the review opens with this page as it is.`,
  /**
   * What the `health` step's error says after «not ready after N s»: what the step knows of the service (is its process
   * there, is its port taken, the line of its log that names a cause) and the next step.
   */
  healthTimedOut: (at: {
    name: string;
    port: number;
    portEnv: string;
    path: string;
    alive: boolean;
    listening: boolean;
    cause: string;
    command: string;
    cwd: string;
    log: string;
  }): string => {
    const config = ".twinfork/config.yml";
    const [state, next] = !at.alive
      ? [
          `The process of ${at.name} is gone.`,
          `Run \`${at.command}\` by hand in ${at.cwd} and read what it prints.`,
        ]
      : at.listening
        ? [
            `${at.name} is still running and something listens on :${at.port}, but GET ${at.path} got no usable answer.`,
            `If the app answers on another path, set services.${at.name}.health in ${config} to it, then restart from the start step.`,
          ]
        : [
            `${at.name} is still running, but nothing listens on :${at.port}.`,
            `Check that its command takes its port from $${at.portEnv}; if ${at.name} is not a web server, take it out of services in ${config}; then restart from the start step. If it is only slow to start, restart this step to wait again.`,
          ];
    const cause = at.cause.replace(/\.+$/, "");
    const said = cause ? `Its log says: ${cause}.` : "Its log is empty.";
    return `${state} ${said} ${next} The log: ${at.log}.`;
  },
  /** How a service's leader ended, for «<name> exited… before answering»: «» when nothing is known (the keeper did not start it). */
  exitedHow: (code: number | null, signal: string | null): string =>
    signal ? ` (ended by ${signal})` : code === null ? "" : ` with code ${code}`,
  /** The `health` step's note when a service that was told about (`healthFails`) answers below 500 at last: autonomous, to be reviewed. */
  healthRecovered: (name: string, status: number, seconds: number): string =>
    `${name} answers HTTP ${status} now, after ${seconds} s: it did not stay failing.`,
  /** The `health` step's journal when a service still answered 5xx at the end of the wait: up, its page fails. */
  healthUpFailing: (name: string, status: number, path: string, cause: string): string =>
    `${name} answers, but HTTP ${status} on ${path}: its page fails${cause ? ` (${cause})` : ""}. The review opens with this page as it is.`,
  /** The journal of that step. */
  dbExitedJournal: (since: number): string =>
    `Postgres of this version is not running any more (it was up at ${clock(since)}). Restart from this step, or Stop and Start the review: the database comes back with its data, and what the screen found since ${clock(since)} leaves the review.`,
  /** The journal of the `database` step that brought it up again. */
  dbUpAgain: (since: number): string =>
    `Postgres is up again: what the screen found while it was down (since ${clock(since)}) leaves the review`,
  /** A restart of a step asked of a stopped review: refused, the way named. */
  retryStopped: "the review is stopped — Start it: a step is restarted only while the review runs",
  /** The journal of a step a dead keeper cut short whose command was still running and is ended now. */
  orphanEnded: (pid: number): string =>
    `the command of this step outlived the Twinfork that ran it (process group ${pid}): ended now`,
} as const;

/** Where a failed step's command ran: what a person's next step can name. */
export interface FailedAt {
  /** The command that failed (a service's start command). */
  command?: string;
  /** The folder it ran in. */
  cwd?: string;
  /** The service's log file. */
  log?: string;
  /** The signal that ended the process, when the log names it. */
  signal?: string;
}

/** A package manager's refusal names the engines the project wants: `wanted: {"pnpm":"12.3.4"}`. */
const WANTED_ENGINE = /\bwanted:\s*(\{[^}]*\})/;
/** A built file of a dependency that is not there: `Cannot find module '…/node_modules/<pkg>/dist/…'`. */
const BUILT_FILE_MISSING =
  /Cannot find module '[^']*\/node_modules\/((?:@[\w.-]+\/)?[\w.-]+)\/(?:dist|build|lib)\//;
/** A project script that printed its child's missing exit status. */
const NULL_EXIT = /\bexit(?:ed with)? (?:status |code )?null\b/i;

/** The signal that ended a process, when the tail of its log names it («signal SIGKILL»); undefined — none. */
export function signalOf(tail: readonly string[]): string | undefined {
  return /\bsignal (SIG[A-Z0-9]+)/.exec(tail.join("\n"))?.[1];
}

/** What a failed step's error says after its head: «: cause» and «. next step», each only when there is one. */
export function causeAndNext(cause: string, next: string): string {
  return `${cause ? `: ${cause}` : ""}${next ? `. ${next}` : ""}`;
}

const engineCommand = (name: string, version: string): string | undefined =>
  name === "pnpm" || name === "yarn"
    ? `corepack use ${name}@${version}`
    : name === "npm"
      ? `npm install -g npm@${version}`
      : undefined;

/**
 * The next step for a cause that has one — the sentence a failed
 * step's error ends with, after the cause. «» — no known next step: the cause stands alone.
 */
export function causeNext(cause: string, at: FailedAt = {}): string {
  const wanted = WANTED_ENGINE.exec(cause);
  if (wanted && /UNSUPPORTED_ENGINE|Unsupported engine/i.test(cause)) {
    let engines: Record<string, string> = {};
    try {
      engines = JSON.parse(wanted[1] as string);
    } catch {
      // not JSON: the cause line stands alone
    }
    const steps = Object.entries(engines).map(([name, version]) => {
      const command = engineCommand(name, version);
      return command
        ? `The project wants ${name} ${version}: run \`${command}\` in the project (or install that ${name} and put it first on PATH), then restart this step.`
        : `The project wants ${name} ${version}: install it, then restart this step.`;
    });
    if (steps.length) return steps.join(" ");
  }
  const missing = BUILT_FILE_MISSING.exec(cause);
  if (missing) {
    return `${missing[1]} looks like a package of this repository that is not built, so the file the service needs is missing. Build it before the services start: add its build (for example \`pnpm -r build\`, or the package's own build script) to \`install:\` in .twinfork/config.yml, then restart from deps.`;
  }
  if (NULL_EXIT.test(cause)) {
    const by = at.signal
      ? `the process was ended by ${at.signal}`
      : "the process was ended by a signal (killed, or out of memory) or never started";
    const run =
      at.command && at.cwd
        ? ` Run \`${at.command}\` by hand in ${at.cwd} and read what it prints.`
        : "";
    return `\`exit code null\` is no exit code: ${by}.${run}${at.log ? ` The service log is ${at.log}.` : ""}`;
  }
  return "";
}
