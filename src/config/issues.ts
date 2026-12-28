// What `.twinfork/config.yml` problems are called to the person who wrote the file: the path of the key,
// what was expected, what was found, an example — never zod's own sentence («Invalid input: expected
// string, received undefined»). One table says what each key is; the unknown-key suggestion, the
// «expected» and the example all come from it, and `issues.test.ts` checks that it names every key of the
// schema, so a new field cannot be left without words.
import type { ZodError } from "zod";
import { kindWords } from "../text/form-words.js";

type Issue = ZodError["issues"][number];

interface Field {
  /** What the key holds, said after «expected». */
  what: string;
  /** A line the person can paste. */
  example: string;
}

/** Keys by their path; `*` stands for a name the person chooses (a service, an env variable). */
export const FIELDS: Record<string, Field> = {
  version: { what: "the number 1 (the format of the file)", example: "version: 1" },
  install: {
    what: "the command that installs the dependencies, or null for none",
    example: "install: npm ci",
  },
  database: {
    what: "the Postgres of the project (the variable that holds its URL, and a sample URL), or null for none",
    example: "database: { env: DATABASE_URL, url: postgres://app@localhost:5432/app }",
  },
  "database.env": {
    what: "the name of the environment variable that holds the database URL",
    example: "env: DATABASE_URL",
  },
  "database.url": {
    what: "a postgres:// URL of the project's database (its name and user are reused)",
    example: "url: postgres://app@localhost:5432/app",
  },
  migrate: {
    what: "the command that migrates the database, or null for none",
    example: "migrate: npx prisma migrate deploy",
  },
  seed: {
    what: "the command that seeds the database, or null for none",
    example: "seed: npm run seed",
  },
  test: {
    what: "how base's tests run on the branch's code (a mapping with `command`), or null for off",
    example: "test: { command: npm test -- }",
  },
  "test.command": {
    what: "the test command; the paths of the test files are appended to it",
    example: "command: npm test --",
  },
  "test.report": {
    what: "the path of the JUnit XML the test command writes, relative to the project",
    example: "report: junit.xml",
  },
  "test.exclude": {
    what: "patterns of files that look like tests but are not unit tests (e2e specs): not run",
    example: 'exclude: ["e2e/**"]',
  },
  random: {
    what: "`same` (both versions draw one randomness: ids a page makes match) or `native` (each its browser's own)",
    example: "random: same",
  },
  reasons: {
    what: "`on` (the branch's agent tells the branch as reasons, the review shows them; the default) or `off` (the list as before)",
    example: "reasons: off",
  },
  serverSheets: {
    what: "`allow` — the app's server may work with the Google Sheets it names, in both versions; write it only when the table is a test one or the server only reads it",
    example: "serverSheets: allow",
  },
  commands: {
    what: "a list of commands scenarios may run in both versions; Twinfork adds one when you allow it in the card of its change",
    example: "commands: [{ run: npm run pay:approved, cwd: apps/api }]",
  },
  "commands.*": {
    what: "a mapping with `run` and, when it is not the root of the repository, `cwd`",
    example: "{ run: npm run pay:approved, cwd: apps/api }",
  },
  "commands.*.run": { what: "a shell command", example: "run: npm run pay:approved" },
  "commands.*.cwd": {
    what: "the folder it runs in, from the root of the repository",
    example: "cwd: apps/api",
  },
  services: {
    what: "a mapping of at least one service, each with a name and how it starts",
    example: "services: { web: { command: npm run dev, portEnv: PORT } }",
  },
  "services.*": {
    what: "a mapping with `portEnv` and either `command` (how it starts) or `static` (a folder of files Twinfork serves itself)",
    example:
      "web: { command: npm run dev, portEnv: PORT } — or, for plain files: site: { static: ., portEnv: PORT }",
  },
  "services.*.command": {
    what: "the shell command that starts the service in the version's folder",
    example: "command: npm run dev",
  },
  "services.*.static": {
    what: "a folder of plain files, relative to `cwd`, that Twinfork serves itself — instead of `command`",
    example: "static: .",
  },
  "services.*.cwd": {
    what: "the folder the command runs in, relative to the project root",
    example: "cwd: apps/web",
  },
  "services.*.portEnv": {
    what: "the name of the environment variable the service reads its port from",
    example: "portEnv: PORT",
  },
  "services.*.userPort": {
    what: "a whole number from 1 to 65535: the port the service holds on your machine when no .env names it",
    example: "userPort: 3001",
  },
  "services.*.health": {
    what: "a path starting with /: the page whose answer below 500 means the service is up",
    example: "health: /api/health",
  },
  "services.*.env": {
    what: "a mapping of environment variable names to text values",
    example: "env: { API_URL: '{{api.url}}' }",
  },
  "services.*.env.*": {
    what: "text (put numbers and true/false in quotes); {{<service>.port}}, {{<service>.url}}, {{db.url}} and {{<service>.port+N}} are filled in",
    example: "API_URL: '{{api.url}}'",
  },
  routes: {
    what: "a list of page paths, each starting with /",
    example: 'routes: ["/", "/settings"]',
  },
  "routes.*": { what: "a page path starting with /", example: '"/settings"' },
  login: {
    what: "the test user's sign-in (path, user, password), or null when the app has no login; the key itself is required",
    example: "login: null",
  },
  "login.path": { what: "the sign-in page path", example: "path: /login" },
  "login.user": { what: "the test user's name", example: "user: tester" },
  "login.password": {
    what: "the test user's password (a test one, the file is plain text); without it `create` writes the user's session",
    example: "password: test",
  },
  "login.create": {
    what: "the command that makes this user in both versions' databases, after the seed (its script in `.twinfork/` is brought to each version)",
    example: "create: npx --no-install tsx .twinfork/test-user.ts",
  },
};

/** Where the person goes when the file is too far off to repair by hand. */
const REWRITE =
  "To write a fresh one: `npx twinfork init --yes --force` (the old file is kept as a .bak).";

/** No service at all: `init` found none in the project and would write the same file again. */
const NAME_A_SERVICE =
  "`init` found no server in the project, so it cannot fill this in: add the command that starts it. An agent can find it: only this file changes, the project stays as it is.";

/** The path as written in the table: names the person chose become `*`. */
function pattern(path: readonly PropertyKey[]): string {
  const out: string[] = [];
  for (const key of path.map(String)) {
    const parent = out.length ? `${out.join(".")}.` : "";
    const named = Object.keys(FIELDS).some(
      (f) => f === parent + key || f.startsWith(`${parent}${key}.`),
    );
    out.push(named ? key : "*");
  }
  return out.join(".");
}

/** The keys a mapping at `path` has, from the table. */
function knownKeys(path: readonly PropertyKey[]): string[] {
  const at = path.length ? `${pattern(path)}.` : "";
  const keys = new Set<string>();
  for (const f of Object.keys(FIELDS)) {
    if (!f.startsWith(at)) continue;
    const next = f.slice(at.length).split(".")[0];
    if (next && next !== "*") keys.add(next);
  }
  return [...keys];
}

/** Edit distance, for «did you mean». */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j] ?? 0;
      row[j] = Math.min(
        above + 1,
        (row[j - 1] ?? 0) + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return row[b.length] ?? 0;
}

/** The known key a misspelt one is closest to, when it is close enough to be a typo. */
export function closestKey(key: string, known: readonly string[]): string | undefined {
  const lower = key.toLowerCase();
  let best: { key: string; d: number } | undefined;
  for (const k of known) {
    const d = distance(lower, k.toLowerCase());
    if (!best || d < best.d) best = { key: k, d };
  }
  return best && best.d <= Math.max(2, Math.floor(key.length / 3)) ? best.key : undefined;
}

const dotted = (path: readonly PropertyKey[]) => path.map(String).join(".");

/** What the file has at `path`, in words. */
function found(raw: unknown, path: readonly PropertyKey[]): string | undefined {
  let at: unknown = raw;
  for (const key of path) {
    if (typeof at !== "object" || at === null || !(String(key) in at)) return undefined;
    at = (at as Record<string, unknown>)[String(key)];
  }
  if (at === null) return "null";
  if (typeof at === "string") {
    if (at.trim() === "") return "an empty text";
    return `“${at.length > 40 ? `${at.slice(0, 40)}…` : at}”`;
  }
  if (typeof at === "number" || typeof at === "boolean") return String(at);
  if (Array.isArray(at)) return at.length ? "a list" : "an empty list";
  if (typeof at === "object") return Object.keys(at).length ? "a mapping" : "an empty mapping";
  return undefined;
}

function problem(raw: unknown, issue: Issue): string[] {
  const path = issue.path;
  const where = dotted(path) || "(the file)";
  const field = FIELDS[pattern(path)];
  const expectation = field ? `expected ${field.what}` : "";
  const example = field ? `. Example: \`${field.example}\`` : "";

  if (issue.code === "unrecognized_keys") {
    const known = knownKeys(path);
    return issue.keys.map((key) => {
      const near = closestKey(key, known);
      const hint = near
        ? `did you mean \`${near}\`?`
        : known.length
          ? `the keys here are ${known.map((k) => `\`${k}\``).join(", ")}`
          : "no key is expected here";
      return `${path.length ? `${where}: ` : ""}unknown key \`${key}\` — ${hint}`;
    });
  }

  if (issue.code === "invalid_key") {
    const name = String(path.at(-1));
    return [
      `${where}: “${name}” is not a usable name — lowercase letters, digits and dashes, starting with a letter (for example \`web\`)`,
    ];
  }

  const got = found(raw, path);
  if (path.length === 0) {
    return [
      `the file is ${got === "null" ? "empty" : `not a mapping of keys (it holds ${got ?? "something else"})`} — it starts with \`version: 1\`; the keys are ${knownKeys(
        [],
      )
        .map((k) => `\`${k}\``)
        .join(", ")}`,
    ];
  }
  if (got === undefined) {
    return [`${where}: missing${expectation ? ` — ${expectation}` : ""}${example}`];
  }
  const was = `got ${got}`;
  // the schema's own check (a template of services.<name>.env, a user with no database) knows better than the table
  if (issue.code === "custom" && ["services.*.env.*", "login.create"].includes(pattern(path))) {
    return [`${where}: ${was} — ${issue.message}`];
  }
  // a key the table has no words for: its kind alone — the message here is the library's
  return [
    `${where}: ${was}${expectation ? `, ${expectation}` : ` — it ${kindWords(issue)}`}${example}`,
  ];
}

/** The problems of `issues`, one per line (a key with two problems has two lines), indented. */
export function describeIssues(raw: unknown, issues: readonly Issue[]): string[] {
  return issues.flatMap((issue) => problem(raw, issue)).map((line) => `  • ${line}`);
}

/** The whole sentence of a config that does not pass: which file, how many problems, each of them, the way out. */
export function configErrorText(where: string, raw: unknown, issues: readonly Issue[]): string {
  const lines = describeIssues(raw, issues);
  const count = lines.length === 1 ? "1 problem" : `${lines.length} problems`;
  const noService = issues.every((i) => i.path.length === 1 && i.path[0] === "services");
  return `${where}: ${count}\n${lines.join("\n")}\n${noService ? NAME_A_SERVICE : REWRITE}`;
}
