// twinfork init: read the project once, ask about gaps, show the config, write .twinfork/.
// After this only the config is read.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Document, isMap, isScalar } from "yaml";
import { AGENTS_BLOCK } from "./adapters/agents-block.js";
import { describeIssues } from "./config/issues.js";
import { type Config, configSchema } from "./config/schema.js";
import {
  type Answers,
  defaultAnswers,
  detectAll,
  draftConfig,
  linkTarget,
  originId,
  type Question,
  type UnlinkedOrigin,
} from "./detect/index.js";
import { otherDatabaseWords } from "./detect/other-db.js";
import { fsProject } from "./detect/types.js";
import { writeAtomic } from "./fs-atomic.js";
import { repoInfo } from "./git/index.js";
import { configPath, ensureTwinforkDir, twinforkDir } from "./state.js";
import { formatPgUrl, parsePgUrl, plainScheme, queryKey } from "./text/pg-url.js";

const HEADER = `Twinfork: how to start this project twice (base and branch) on its own ports.
Every command runs in the version's worktree. Twinfork assigns the ports and DATABASE_URL.
Service env values may use {{<service>.port}}, {{<service>.url}}, {{db.url}}, {{<service>.port+N}}.`;

/**
 * Keys of the query that hold a password: JDBC and libpq URLs spell the user's so, and libpq's
 * `sslpassword` unlocks the key of the client certificate.
 */
const SECRET_KEYS = ["password", "pass", "sslpassword"];

/**
 * The sample address of the database without its password: config.yml is committed, and the
 * password of the person's own database must not go into the repository. The pair's database is a
 * server of its own on localhost with a password of its own (src/db/postgres.ts, `access`), which
 * the app of a pair gets in its address. The password is whatever sits between the user's colon and the last `@`
 * of the authority, and the value of a SECRET_KEYS key of the query. Every shape that
 * src/text/pg-url.ts calls a Postgres URL is read; anything else stays.
 */
export function withoutPassword(url: string): { url: string; had: boolean } {
  const parts = parsePgUrl(url);
  if (!parts) return { url, had: false };
  let had = false;
  const colon = parts.userinfo?.indexOf(":") ?? -1;
  if (parts.userinfo !== undefined && colon >= 0) {
    parts.userinfo = parts.userinfo.slice(0, colon);
    had = true;
  }
  parts.query = parts.query.filter((pair) => {
    const secret = SECRET_KEYS.includes(queryKey(pair));
    had ||= secret;
    return !secret;
  });
  return had ? { url: formatPgUrl(parts), had } : { url, had };
}

/**
 * What `init` writes as `database.url`: the address without its password (withoutPassword), in
 * the one form the config accepts (`postgres://` or `postgresql://`, src/config/schema.ts) and
 * the pair's server understands (src/db/postgres.ts reads user and database from it): plainScheme
 * (src/text/pg-url.ts, beside its way back withSchemeOf, which gives the app its driver's scheme).
 */
export function sampleAddress(url: string): { url: string; had: boolean } {
  const bare = withoutPassword(url);
  return { url: plainScheme(bare.url), had: bare.had };
}

/** Said over the test user's block: the file is committed with the repository. */
const LOGIN_NOTE =
  " test user: the file is committed with the repository — use a test password, not a real one";

/**
 * The file as `init` writes it. `todo`: what the draft still lacks (`describeIssues`); the file then says so at its
 * top, so a person who opens it without the terminal's words in front of them knows what to add.
 */
export function renderConfig(
  config: Config,
  sources: Record<string, string[]>,
  todo: readonly string[] = [],
): string {
  const doc = new Document(config);
  const unfinished = todo.length
    ? `\n\nNOT FINISHED — Twinfork could not work these out from the project, add them:\n${todo.join("\n")}`
    : "";
  doc.commentBefore = ` ${`${HEADER}${unfinished}`.split("\n").join("\n ")}`;
  const root = doc.contents;
  if (isMap(root)) {
    for (const item of root.items) {
      if (!isScalar(item.key)) continue;
      const key = String(item.key.value);
      const from = sources[key];
      if (from?.length) item.key.commentBefore = ` from ${from.join(", ")}`;
      if (key === "login" && isMap(item.value)) item.key.commentBefore = LOGIN_NOTE;
      if (key === "services" && isMap(item.value)) {
        for (const svc of item.value.items) {
          if (!isScalar(svc.key)) continue;
          const s = sources[`services.${String(svc.key.value)}`];
          if (s?.length) svc.key.commentBefore = ` from ${s.join(", ")}`;
        }
      }
    }
  }
  return doc.toString({ lineWidth: 100 });
}

async function ask(rl: ReturnType<typeof createInterface> | undefined, q: string): Promise<string> {
  if (!rl) return "";
  return (await rl.question(`${q}\n> `)).trim();
}

/**
 * Exit code when the config could not be written because nobody was there to answer — or was
 * written with steps only a person can let go (migrate and seed of a database other than Postgres).
 */
export const NEEDS_A_PERSON = 2;

/** The copies of `file`, oldest first: `<file>.bak`, `<file>.bak.2`, `.bak.3`, … — the names of the ones there are. */
function copiesOf(file: string): string[] {
  const names: string[] = [];
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${file}.bak` : `${file}.bak.${n}`;
    if (!existsSync(name)) return names;
    names.push(name);
  }
}

/**
 * The first name for a copy of `file` that no copy has. A copy is never overwritten by a later one (finding
 * A second `init --force` put the config of the first one over the person's hand-made file). `.bak`
 * stays the oldest, so the file the person wrote is the one at the name the README gives.
 */
export function freeCopyName(file: string): string {
  const taken = copiesOf(file).length;
  return taken === 0 ? `${file}.bak` : `${file}.bak.${taken + 1}`;
}

/**
 * Write a file whole or not at all (temp + rename). A file that is there is kept first as a copy next to it
 * (`freeCopyName`): the person's hand-made changes are not lost to a second `init`, nor to a third. Text a
 * copy already holds, or the text about to be written, is not copied again. Returns the copy made, if any.
 */
function replaceKeepingCopy(file: string, text: string): string | undefined {
  let copy: string | undefined;
  if (existsSync(file)) {
    const old = readFileSync(file, "utf8");
    if (old !== text && !copiesOf(file).some((c) => readFileSync(c, "utf8") === old)) {
      copy = freeCopyName(file);
      writeAtomic(copy, old);
    }
  }
  writeAtomic(file, text);
  return copy;
}

/**
 * `yes`: defaults instead of questions. `firstRun` (`npx twinfork` without a config): `yes`, and the
 * one question with no safe default, asked when there is a terminal — the server a front falls back to.
 */
export interface InitFlags {
  yes: boolean;
  force?: boolean;
  firstRun?: boolean;
  /**
   * Answers given on the command line (`--answer=<id>=<value>`): taken before a question is asked and
   * before its default — an agent asks the person in its own chat and passes what they said.
   */
  answers?: Answers;
}

/** What `init --questions` prints: the contract with an agent that asks the person in its own chat. */
export interface AgentQuestions {
  project: string;
  /** A config is there already: writing a new one takes `--yes --force` (the old one is kept as a copy). */
  configExists: boolean;
  /** What was found, one short line each, for the agent to tell the person. */
  found: string[];
  /** Every question with its default; `--yes` takes the defaults of the ones not answered. */
  questions: Question[];
  /**
   * A front falls back to a local port no service listens on: no default exists, the start command of
   * that server is answered as `origin:<name>`. Empty answer — nothing is written.
   */
  unlinkedOrigins: (UnlinkedOrigin & { id: string })[];
  /** What a written config would still lack, or ask the person to let go — the words `init` prints. */
  needsPerson: string[];
}

/** The draft's findings as lines a person reads: install, each service and the services it points at, database. */
function foundLines(config: Config): string[] {
  const lines: string[] = [];
  if (config.install) lines.push(`install: ${config.install}`);
  for (const [name, svc] of Object.entries(config.services)) {
    lines.push(`service ${name}: ${svc.command}${svc.cwd === "." ? "" : ` (in ${svc.cwd})`}`);
    for (const [key, value] of Object.entries(svc.env)) {
      // Its own address (`BASE_URL` of the app) is no link to tell about.
      const to = linkTarget(value);
      if (to && to !== name) lines.push(`${name} → ${to} (${key})`);
    }
  }
  if (config.database) lines.push("database: Postgres — each version gets a server of its own");
  if (config.migrate) lines.push(`migrate: ${config.migrate}`);
  if (config.seed) lines.push(`seed: ${config.seed}`);
  return lines;
}

/** What the config still lacks by the schema, in the words written at its top. */
function lacksOf(config: Config): string[] {
  const parsed = configSchema.safeParse(config);
  return parsed.success ? [] : describeIssues(config, parsed.error.issues);
}

/**
 * The detector's findings in the project at `mainRoot`; undefined, said out loud, on an empty working tree —
 * every guess of a config would be made of nothing (a checkout that stopped half way, say).
 */
function findingsOf(mainRoot: string): ReturnType<typeof detectAll> | undefined {
  const project = fsProject(mainRoot);
  if (project.list(".").length > 0) return detectAll(project);
  console.error(
    `twinfork init: no project files in ${mainRoot} — the working tree is empty (a checkout that failed, or a bare clone?). Nothing was written; restore the files (git status, git checkout .) and run init again.`,
  );
  return undefined;
}

/**
 * `twinfork init --questions`: what `init` found and would ask, as one JSON on stdout — nothing is written.
 * The agent shows the person `found`, asks in its own chat, and passes the answers back with `--answer`.
 */
export async function initQuestions(cwd: string): Promise<number> {
  const { mainRoot, name } = await repoInfo(cwd);
  const findings = findingsOf(mainRoot);
  if (!findings) return 1;
  const { questions } = draftConfig(findings, {}, name);
  const drafted = draftConfig(findings, defaultAnswers(questions), name);
  const needsPerson = lacksOf(drafted.config);
  if (drafted.otherDatabases.length) {
    needsPerson.push(otherDatabaseWords(drafted.otherDatabases, drafted.config));
  }
  const out: AgentQuestions = {
    project: name,
    configExists: existsSync(configPath(mainRoot)),
    found: foundLines(drafted.config),
    questions,
    unlinkedOrigins: drafted.unlinkedOrigins.map((o) => ({ id: originId(o.name), ...o })),
    needsPerson,
  };
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

export async function init(cwd: string, flags: InitFlags): Promise<number> {
  const { mainRoot, name } = await repoInfo(cwd);
  const interactive = process.stdin.isTTY && !flags.yes;
  const rl = interactive
    ? createInterface({ input: process.stdin, output: process.stdout })
    : undefined;
  try {
    if (existsSync(configPath(mainRoot)) && !flags.force) {
      if (!rl) {
        console.log(
          `${configPath(mainRoot)} exists — leaving it. Overwrite (the old one is kept as config.yml.bak; a copy there already is never replaced): npx twinfork init --yes --force`,
        );
        return flags.yes ? 1 : 0;
      }
      const a = await ask(rl, `${configPath(mainRoot)} exists. Overwrite? (y/N)`);
      if (!/^y/i.test(a)) {
        console.log("Left as is.");
        return 0;
      }
    }

    const findings = findingsOf(mainRoot);
    if (!findings) return 1;
    const given = flags.answers ?? {};
    const answers: Answers = { ...given };
    const first = draftConfig(findings, {}, name);
    const questions = first.questions;
    const known = [
      ...questions.map((q) => q.id),
      ...first.unlinkedOrigins.map((o) => originId(o.name)),
    ];
    const strange = Object.keys(given).filter((id) => !known.includes(id));
    if (strange.length) {
      console.error(
        `twinfork init: no question ${strange.map((id) => `“${id}”`).join(", ")} in this project — it asks: ${known.join(", ") || "nothing"} (twinfork init --questions shows them)`,
      );
      return 1;
    }
    const unanswered: Question[] = [];
    const defaults: string[] = [];
    for (const q of questions) {
      if (q.id in given) continue;
      if (rl) answers[q.id] = await ask(rl, q.prompt);
      else if (flags.yes && q.default) {
        answers[q.id] = q.default.answer;
        defaults.push(`  ${q.id}: ${q.default.meaning}`);
      } else unanswered.push(q);
    }
    if (defaults.length) {
      console.log(`Unanswered with --yes, defaults taken:\n${defaults.join("\n")}\n`);
    }
    if (unanswered.length) {
      // Nobody to ask, and no sensible default: a config with this hole would start the pair
      // against something we cannot name. Say what is missing and write nothing.
      console.log(
        `Config not written: needs a person's answers${flags.yes ? " (these questions have no default)" : ", and there is no terminal"}:\n${unanswered.map((q) => `  • ${q.id} — ${q.prompt}`).join("\n")}\nRun in a terminal: npx twinfork init — or answer each with --answer=<id>=<value>`,
      );
      return NEEDS_A_PERSON;
    }
    let drafted = draftConfig(findings, answers, name);
    if (flags.firstRun && process.stdin.isTTY && drafted.unlinkedOrigins.length) {
      const one = createInterface({ input: process.stdin, output: process.stdout });
      try {
        for (const o of drafted.unlinkedOrigins) {
          if (originId(o.name) in given) continue;
          answers[originId(o.name)] = await ask(
            one,
            `${o.name} → localhost:${o.port} (${o.source}, read by ${o.services.join(", ")}): no service of the config listens there, so the review would talk to your own instance. Start command of that server, run from the repository root; Twinfork gives it its port in PORT (Enter — stop)`,
          );
        }
      } finally {
        one.close();
      }
      drafted = draftConfig(findings, answers, name);
    }
    const { config, sources } = drafted;
    // Nobody to ask: a front that falls back to the person's own API would be reviewed against it.
    if (flags.yes && drafted.unlinkedOrigins.length) {
      console.log(
        `Config not written: the code falls back to a local address that no service of the config listens on, so the review would talk to your own instance:\n${drafted.unlinkedOrigins.map((o) => `  • ${o.name} → localhost:${o.port} (${o.source}, read by ${o.services.join(", ")})`).join("\n")}\n${flags.firstRun ? "Run `npx twinfork` again in a terminal and give that server's start command, or write the config with `npx twinfork init` and add that service to .twinfork/config.yml." : "Define the API service explicitly or run `npx twinfork init` without --yes."}\nWithout a terminal (an agent asks the person): ${drafted.unlinkedOrigins.map((o) => `--answer='${originId(o.name)}=<start command, run from the repository root; its port comes in PORT>'`).join(" ")}`,
      );
      return NEEDS_A_PERSON;
    }
    // The sample address came from the real .env or from what the person typed: no password in it.
    let droppedPassword = false;
    if (config.database) {
      const { url, had } = sampleAddress(config.database.url);
      config.database.url = url;
      droppedPassword = had;
    }

    // What the draft still lacks (no service found, say): the file is written with it said at its top and
    // the person is told what to add — «fill it in» with no file to fill in was a bug.
    const lacks = lacksOf(config);
    const text = renderConfig(config, sources, lacks);
    console.log(`\n${text}`);
    if (droppedPassword) {
      console.log(
        "The password from the DB URL was not written to config.yml: the file is committed with the repository, and the review database is its own server on localhost with a password of its own.",
      );
    }
    if (config.login) {
      console.log(
        `Test user (${config.login.user}) is written to config.yml with its password and the file is committed: use a test password, not a real one.`,
      );
    }

    if (!flags.yes) {
      if (!rl) {
        console.log("Not a terminal: config shown, not written. Write with --yes.");
        return 1;
      }
      const unfinished = lacks.length ? " (not finished: the file says what to add)" : "";
      const ok = await ask(rl, `Write to ${configPath(mainRoot)}${unfinished}? (Y/n)`);
      if (/^n/i.test(ok)) return 1;
    }
    ensureTwinforkDir(mainRoot);
    mkdirSync(twinforkDir(mainRoot), { recursive: true });
    const copy = replaceKeepingCopy(configPath(mainRoot), text);
    const block = join(twinforkDir(mainRoot), "agents-block.md");
    writeFileSync(block, AGENTS_BLOCK);
    console.log(`Wrote ${configPath(mainRoot)}.`);
    if (copy) console.log(`The config that was there is kept as ${copy}.`);
    console.log(
      `Block for the agent is in ${block}: the Claude Code plugin gives it to its sessions; for another agent paste it into AGENTS.md yourself, Twinfork does not touch these files.`,
    );
    // A database other than Postgres: the steps stay in the file, and
    // taking them out is the person's consent to review without them — until then nothing starts.
    let needsPerson = false;
    if (drafted.otherDatabases.length) {
      console.log(`\n${otherDatabaseWords(drafted.otherDatabases, config)}`);
      needsPerson = !!(config.migrate || config.seed);
    }
    if (lacks.length) {
      console.log(
        `\nThe config is written but not finished — add to ${configPath(mainRoot)} (the same words are at its top):\n${lacks.join("\n")}\nThen run \`npx twinfork\` again.`,
      );
      needsPerson = true;
    }
    return needsPerson ? NEEDS_A_PERSON : 0;
  } finally {
    rl?.close();
  }
}
