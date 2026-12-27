// What `twinfork init --check` says: does `.twinfork/config.yml` start the project. An agent reads it, and says «ready» or
// what is missing by its first line — so the first line is the whole answer, and the second one names the key to change.
// Three answers: it works; it does not; not known — the machine, not the config, got in the way (a full disk).
// A leaf: the shapes it reads are restated here.
import { homeShort } from "./disk-words.js";
import { HELPER_PORT_OFFSET } from "./held-port-words.js";
import { clip, plural } from "./labels.js";
import { SIGN_IN_SECTION } from "./sign-in-words.js";

const COMMAND = "npx --no-install twinfork init --check";
const FILE = ".twinfork/config.yml";
/** A line of somebody's log is as long as it likes (a minified bundle in an error): what is shown of one. */
const LINE = 300;

/** `ServiceWhy` of src/pairs/steps.ts. */
type Why =
  | { kind: "ended"; cause: string }
  | { kind: "held"; port: number }
  | { kind: "deaf" | "mute"; cause: string; seconds: number };

interface ConfigLike {
  install: string | null;
  migrate: string | null;
  seed: string | null;
  login: { create?: string } | null;
  services: Record<string, { command?: string; static?: string; portEnv: string; health: string }>;
}

interface FailureLike {
  step: { id: string; error?: string; command?: string };
  service?: { name: string; why: Why };
  /** `AddressProblem` of src/db-address.ts. */
  address?: "foreign" | "reference" | "no-database" | "unsure";
  /** Twinfork itself refused (a database other than Postgres, a server with Google Sheets): the refusal says the way on. */
  refused?: boolean;
  printed: string[];
  log: string;
}

interface ResultLike {
  main: string;
  sha: string;
  ms: number;
  failure?: FailureLike;
  absent: string[];
  failing: Record<string, { status: number; path: string; cause: string; tail?: string[] }>;
  logs: string;
  page: boolean | undefined;
  signIn: Record<string, string>;
  /** Why something of the check is still there. */
  left?: string;
}

export interface Answer {
  verdict: "works" | "fails" | "unknown";
  lines: string[];
}

const no = (reason: string) => `Config does not work: ${reason}`;
const because = (cause: string) => (cause ? ` — ${clip(cause, LINE)}` : "");
const now = (value: string | null | undefined) => (value ? ` (now \`${value}\`)` : "");
const change = (what: string) => `  Change in ${FILE}: ${what}`;
const AGAIN = `  Then check again: ${COMMAND}`;

const printed = (lines: readonly string[]) =>
  lines.length ? ["  What it printed last:", ...lines.map((l) => `    ${clip(l, LINE)}`)] : [];

/** The service did not get ready: the reason, and what of the config it is about. */
function serviceLines(name: string, why: Why, config: ConfigLike): string[] {
  const svc = config.services[name];
  const at = `services.${name}`;
  const command = `${at}.${svc?.static === undefined ? "command" : "static"}${now(svc?.command ?? svc?.static)}`;
  switch (why.kind) {
    case "ended":
      return [no(`“${name}” ended before it answered${because(why.cause)}`), change(command)];
    case "deaf":
      return [
        no(
          `“${name}” runs, but nothing listened in ${why.seconds} s on the port it was given in $${svc?.portEnv}${because(why.cause)}`,
        ),
        change(
          `${command} must take its port from $${svc?.portEnv}, or name in ${at}.portEnv the variable it does read`,
        ),
        `  If it is only slow — a build in its command — move the build to \`install\`. If “${name}” is no web server, take it out of services.`,
      ];
    case "mute":
      return [
        no(
          `“${name}” listens on its port, but GET ${svc?.health} over HTTP got no usable answer in ${why.seconds} s${because(why.cause)}`,
        ),
        change(`${at}.health${now(svc?.health)} — a path the server does answer`),
      ];
    case "held":
      return [
        no(
          `“${name}” wants port ${why.port} whatever it is given in $${svc?.portEnv}, and another process on this machine has it`,
        ),
        change(
          `${command}, if ${why.port} is the port of its pages: it must take it from $${svc?.portEnv}`,
        ),
        `  If ${why.port} is a helper's (an inspector, a debugger), give the variable the helper reads a port of its own: ${at}.env: { <THAT_VARIABLE>: '{{${name}.port+${HELPER_PORT_OFFSET}}}' }.`,
        `  \`lsof -nP -iTCP:${why.port}\` names the process that has it.`,
      ];
  }
}

/** The key a step's command stands under: `seed` also makes the review's own user. */
function keyOf(step: FailureLike["step"], config: ConfigLike): [key: string, value: string | null] {
  if (step.id === "deps") return ["install", config.install];
  if (step.id === "migrate") return ["migrate", config.migrate];
  if (step.id === "seed") {
    const create = config.login?.create;
    return create && step.command === create ? ["login.create", create] : ["seed", config.seed];
  }
  return ["services", null];
}

/** The steps that are Twinfork's own work on this machine: what fails there is no word about the config. */
const OWN_STEPS: Record<string, string> = {
  worktree: "main could not be checked out",
  database: "a Postgres for the check did not start",
};

function failureHead(
  { step, service, address, refused }: FailureLike,
  config: ConfigLike,
): string[] {
  const error = step.error ?? "";
  if (refused) return [no(error)];
  if (service) return serviceLines(service.name, service.why, config);
  if (address)
    return [
      no(error),
      change(
        address === "no-database" || address === "unsure"
          ? "database"
          : "services.<name>.env of the service that needs this address",
      ),
    ];
  const [key, value] = keyOf(step, config);
  return [no(`\`${key}\` failed${because(error)}`), change(`${key}${now(value)}`)];
}

/** What a full disk is called by whatever met it: npm, git, Postgres. */
const DISK_FULL = /\bENOSPC\b|no space left on device/i;

/** Why the machine, and not the config, is what failed; undefined — it is not. */
function machineFailed({ step, printed }: FailureLike): string | undefined {
  if ([step.error ?? "", ...printed].some((l) => DISK_FULL.test(l))) return "the disk is full";
  return OWN_STEPS[step.id];
}

function failed(f: FailureLike, config: ConfigLike, home: string): Answer {
  const end = [...printed(f.printed), `  Log: ${homeShort(f.log, home)}`, AGAIN];
  const own = machineFailed(f);
  if (!own) return { verdict: "fails", lines: [...failureHead(f, config), ...end] };
  return {
    verdict: "unknown",
    lines: [
      `Not known whether the config works: ${own}${because(f.step.error ?? "")}`,
      `  This is about the machine: do not change ${FILE} for it.`,
      ...end,
    ],
  };
}

/** Up, and the page a person would look at first fails. */
function failingLines(r: ResultLike, home: string): string[] {
  const all = Object.entries(r.failing);
  const [name, x] = all[0] as (typeof all)[number];
  const missing =
    x.status === 404
      ? `routes, or services.${name}.health — a path of the app's own page${now(x.path)}`
      : `what the page needs — \`migrate\`, \`seed\` or services.${name}.env; if “${name}” has no pages and always answers so there, services.${name}.health`;
  return [
    ...all.map(([n, y], i) => {
      const line = `“${n}” answers, but its page fails: HTTP ${y.status} on ${y.path}${because(y.cause)}`;
      return i === 0 ? no(line) : `  ${line}`;
    }),
    change(missing),
    ...printed(x.tail ?? []),
    `  Log: ${homeShort(`${r.logs}/service-${name}.log`, home)}`,
    AGAIN,
  ];
}

/** The answer of a finished check. `guide` — the file with the sign-in section. */
export function checkLines(
  r: ResultLike,
  config: ConfigLike & { database: unknown },
  at: { guide: string; home: string },
): Answer {
  const { verdict, lines } = answer(r, config, at);
  if (!r.left) return { verdict, lines };
  return {
    verdict,
    lines: [...lines, `  Not everything of the check could be taken away: ${clip(r.left, LINE)}`],
  };
}

function answer(
  r: ResultLike,
  config: ConfigLike & { database: unknown },
  at: { guide: string; home: string },
): Answer {
  if (r.failure) return failed(r.failure, config, at.home);
  if (r.absent.length) {
    const names = r.absent.map((n) => `“${n}”`).join(", ");
    return {
      verdict: "fails",
      lines: [
        no(`the folder of ${names} is not in ${r.main} (${r.sha.slice(0, 7)})`),
        change(r.absent.map((n) => `services.${n}.cwd`).join(", ")),
        AGAIN,
      ],
    };
  }
  if (Object.keys(r.failing).length) return { verdict: "fails", lines: failingLines(r, at.home) };
  // Every service was heard and none has a page: a review would open on an API's answer, with nothing to compare in it.
  if (r.page === false)
    return {
      verdict: "fails",
      lines: [
        no("the project started, but none of its services answers with a page"),
        change("services — the server of the front end is missing there"),
        "  A project with no pages of its own has nothing for Twinfork to show, and neither has one whose “/” only sends to another address (an outside sign-in: Clerk, Auth0).",
        AGAIN,
      ],
    };
  const seconds = Math.round(r.ms / 1000);
  const copy = `a copy of ${r.main} (${r.sha.slice(0, 7)})`;
  const own = config.database ? " with a database of its own" : "";
  return {
    verdict: "works",
    lines: [
      `Config works: the project started from it and answered${r.page ? " with a page" : ""}, in ${seconds} s.`,
      `  It ran on ${copy}${own}${r.left ? "." : `; ${own ? "both are" : "the copy is"} gone, nothing is left running.`}`,
      ...signInLines(r, config, at.guide),
    ],
  };
}

function signInLines(r: ResultLike, config: ConfigLike, guide: string): string[] {
  if (config.login)
    return ["  Signing in as the user of `login:` was not tried here: the first review does it."];
  const pages = Object.entries(r.signIn).map(([name, path]) => `${name}: ${path}`);
  if (!pages.length) return [];
  return [
    `  It is a sign-in page (${pages.join("; ")}), and \`login:\` in ${FILE} is null: a review would show no page behind it.`,
    `  If you are an agent, do this before you say that Twinfork is ready: follow the section “${SIGN_IN_SECTION}” of ${guide}, then check again. Where it says no user can be made, say why in one line and go on.`,
  ];
}

export const CHECK_WORDS = {
  noConfig: [
    no(`there is no ${FILE} yet`),
    "  Write it: npx --no-install twinfork init --yes",
    AGAIN,
  ],
  /** `message` — the config's own error: the file, how many problems, each on a line of its own (`configErrorText`). */
  refused: (message: string): string[] => {
    const lines = message.split("\n");
    const problems = lines.filter((l) => l.startsWith("  • ")).map((l) => l.slice(4));
    const [first, ...more] = problems.length ? problems : lines;
    return [
      no(first ?? message),
      ...more.map((l) => `  ${problems.length ? "• " : ""}${l}`),
      ...(problems.length
        ? [
            `  ${FILE} has ${problems.length} ${plural(problems.length, "problem", "problems")}; nothing was started.`,
          ]
        : []),
      AGAIN,
    ];
  },
  /** The check itself broke off: a full disk under its own journal, a folder that could not be read. */
  broke: (message: string): string[] => [
    `Not known whether the config works: ${clip(message, LINE)}`,
    `  This is about the machine: do not change ${FILE} for it.`,
    AGAIN,
  ],
  running: (pid: number | undefined): string =>
    `another check of this repository is running${pid === undefined ? "" : ` (pid ${pid})`} — wait for its answer`,
  stopped:
    "The check was stopped; nothing is left running, and whether the config works is not known.",
  alone: "--check takes no other flag: it checks the config that is there",
} as const;
