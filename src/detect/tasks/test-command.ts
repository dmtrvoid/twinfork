// The project's test command, from the script a person wrote: where the runner behind it writes a JUnit report itself
// (Vitest; node's own, bare or through tsx), the command asks for one — a report names the test that failed, an exit code
// only says that one did. Twinfork gives the command one file, so what the script itself names — `src/**/*.test.ts` — is left
// out: the run would be the whole suite's, told as this file's. Nobody may have read the command before it runs (a config with
// no `test` line, src/pairs/basetests.ts): a script that watches and never ends is run once, or is no command at all. Pure.
import { shellQuote } from "../../shell.js";

/** Of Twinfork's own name: no file of the project is it. */
export const REPORT = "twinfork-junit.xml";

export interface TestCommand {
  command: string;
  /** The JUnit report it writes, relative to the folder it runs in; none — the runner is not one that writes it. */
  report?: string;
}

/** How a script is run. */
export interface ScriptRun {
  /** By its name, ready for more arguments: `npm run test --`. */
  byName: string;
  /** What runs a binary of the project (`npm exec --no --`); absent — the script is only run by its name. */
  exec?: string;
  /** Past the script wherever it can be: the script may not be there (a branch that brings the first tests, on base's code). */
  past?: boolean;
}

/** A chain or a pipe outside quotes: more than one command. */
const CHAIN = /&&|\|\||[;|&]/;
const QUOTED = /"[^"]*"|'[^']*'/g;
const WORD = /(?:[^\s"']|"[^"]*"|'[^']*')+/g;
const ASSIGN = /^[A-Za-z_]\w*=/;

interface Runner {
  /** Where its own words begin: options, files. */
  matches: (words: string[]) => boolean;
  /** Its flags that take the next word (written without `=`). */
  values: ReadonlySet<string>;
  /** Bare words that are not files. */
  modes: ReadonlySet<string>;
  /** Its words that keep it running after the tests — without a terminal too (checked by running, 2026-12-28). */
  watch: ReadonlySet<string>;
  /** Its own reporter: two of them do not go together with ours. */
  reporter: RegExp;
  /** The person still reads the run in the log and on the item: the runner's usual words go on beside the report. */
  ask: string;
}

const VITEST: Runner = {
  matches: ([name, mode]) =>
    name === "vitest" && !/^(bench|list|init|related|typecheck)$/.test(mode ?? ""),
  values: new Set(
    "-c --config -r --root --dir --project --environment --pool --mode -t --testNamePattern --reporter --outputFile --maxWorkers --testTimeout --shard".split(
      " ",
    ),
  ),
  modes: new Set(["run"]),
  watch: new Set(["watch", "dev", "--watch", "-w"]),
  reporter: /^--(reporters?|outputFile)(=|\.|$)/,
  ask: `--reporter=default --reporter=junit --outputFile.junit=${REPORT}`,
};
const NODE: Runner = {
  matches: ([name, ...rest]) => (name === "node" || name === "tsx") && rest.includes("--test"),
  values: new Set(
    "-r --require --import --loader --experimental-loader -C --conditions --env-file --test-name-pattern --test-concurrency --test-timeout --test-reporter --test-reporter-destination --tsconfig".split(
      " ",
    ),
  ),
  modes: new Set(),
  watch: new Set(["--watch"]),
  reporter: /^--test-reporter(-destination)?(=|$)/,
  ask: `--test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination=${REPORT}`,
};

/** They drive a browser: Twinfork runs unit tests only (src/detect/e2e.ts). */
const E2E = /^(playwright|cypress)$/;
/** Jest behind them watches unless it is told not to, by this flag. */
const WATCHING_JEST = /^(react-scripts|craco|react-app-rewired)$/;
const WATCH_OFF = "--watchAll=false";
/** The words of a runner nobody here reads say it does not end. */
const neverEnds = (name: string, rest: string[]) =>
  name === "nodemon" || rest.some((w) => /^--watch(All)?(=true)?$/.test(w));

/** A bare word that can only be a file, a folder or a pattern of them. */
const isPath = (word: string) => /[/*]|\.[cm]?[jt]sx?["']?$/.test(word);

/** The runner's words without the files, the reporters and the watching the script names; null — a word nobody here can tell. */
function ownWords(words: string[], runner: Runner): { kept: string[]; cut: boolean } | null {
  const kept: string[] = [];
  let cut = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i] as string;
    const value = runner.values.has(word) ? words[++i] : undefined;
    const both = value === undefined ? [word] : [word, value];
    if (runner.reporter.test(word) || runner.watch.has(word)) cut = true;
    else if (word.startsWith("-") || runner.modes.has(word)) kept.push(...both);
    // After a flag this reader does not know, a path may be the flag's own.
    else if (isPath(word) && !mayTake(words[i - 1])) cut = true;
    else return null;
  }
  return { kept, cut };
}
/** The word before is a flag nobody here knows to stand alone: the next word may be its own. */
const mayTake = (before: string | undefined): boolean =>
  !!before?.startsWith("-") && !before.includes("=") && !ALONE.has(before);
const ALONE: ReadonlySet<string> = new Set(
  "--test --run --watch --coverage --silent --globals --passWithNoTests --no-warnings --experimental-strip-types".split(
    " ",
  ),
);

/** null — the script is no command of the unit tests: it never ends, or runs the browser. */
export function testCommand(script: string, { byName, exec, past }: ScriptRun): TestCommand | null {
  const chained = CHAIN.test(script.replace(QUOTED, "_"));
  // The arguments of a chain land on its last command.
  const last = chained ? (script.split(/&&|;/).pop() ?? "") : script;
  const words = last.match(WORD) ?? [];
  let at = 0;
  while (ASSIGN.test(words[at] ?? "")) at++;
  if (words[at] === "cross-env") for (at++; ASSIGN.test(words[at] ?? ""); ) at++;
  const env = words.slice(0, at);
  if (words[at] === "npx") at++;
  const [name = "", ...rest] = words.slice(at);
  if (E2E.test(name)) return null;
  const runner = [VITEST, NODE].find((r) => r.matches([name, ...rest]));
  const own = runner && !/[|&]/.test(last.replace(QUOTED, "_")) ? ownWords(rest, runner) : null;
  const ends = !neverEnds(name, rest) && !(runner && rest.some((w) => runner.watch.has(w)));
  const asIs: TestCommand | null = ends ? { command: byName } : null;
  if (WATCHING_JEST.test(name) && rest[0] === "test" && ends && !rest.includes(WATCH_OFF))
    return { command: `${byName} ${WATCH_OFF}` };
  if (!runner || !own) return asIs;
  const direct = exec && !chained ? pastScript(env, name, own.kept, exec, runner.ask) : undefined;
  if (direct && (own.cut || past)) return { command: direct, report: REPORT };
  // What the script names itself is only left out past the script.
  if (own.cut) return asIs;
  return { command: `${byName} ${runner.ask}`, report: REPORT };
}

function pastScript(
  env: string[],
  name: string,
  words: string[],
  exec: string,
  ask: string,
): string {
  const wrapped = env.includes("cross-env");
  const run = [name, ...words, ask].join(" ");
  // `cross-env` is a binary of the project too; a plain `A=1` stands before the package manager.
  if (wrapped) return `${exec} ${env.join(" ")} ${run}`;
  return [...env, name === "node" ? run : `${exec} ${run}`].join(" ");
}

/** Where the report of a command that runs in `cwd` is, from the repository's root. */
export const reportAt = (cwd: string, report: string) =>
  cwd === "." ? report : `${cwd}/${report}`;

/** `cd <folder> && …`, for a package that is not the root. */
export const inFolder = (cwd: string, command: string) =>
  cwd === "." ? command : `cd ${shellQuote(cwd)} && ${command}`;
