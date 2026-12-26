// Words of a project Twinfork could not start: the cause is how it is started — `.twinfork/config.yml`, a file of
// Twinfork's own that an agent may fix and prove by starting again — not the branch. The portal's plaque, the message to
// the agent and the command line say it from here. A leaf: it knows no step but by its id.

/** What did not happen, by the step that failed; a service names itself in its error. */
const WHAT: Record<string, string> = {
  worktree: "its code could not be checked out",
  deps: "its dependencies did not install",
  database: "its database did not start",
  migrate: "its migrations failed",
  seed: "its seed failed",
  start: "a server could not be started",
  health: "a server did not answer",
};
/** The health step's error starts with the service: «web exited with code 1 before answering: …». */
const SERVICE_ENDED = /^([\w.-]+) exited\b.*? before answering(.*)$/s;
/** The file a runtime was told to run (or a file of the project it needs), not a package's name. */
const FILE_GONE = /Cannot find module '\/(?!.*\/node_modules\/)[^']*'/;

/** The service a health step's error is about: its own log says more than the step's. */
export const endedService = (error = ""): string | undefined => SERVICE_ENDED.exec(error)?.[1];

export const START_WORDS = {
  notStarted: "Not started yet",
  title: (step: string, error = ""): string => {
    const ended = SERVICE_ENDED.exec(error);
    const what = ended
      ? `“${ended[1]}” ${FILE_GONE.test(ended[2] ?? "") ? "cannot find the file it runs" : "ended before it answered"}`
      : (WHAT[step] ?? "a step failed");
    return `The project did not start: ${what}`;
  },
  /** `both` — the branch failed the same step; else only the base is known to fail, and its code is not the branch's. */
  why: (both: boolean): string =>
    both
      ? "Both versions fail the same way, so it is how Twinfork starts the project, not the branch. An agent can fix that and try again."
      : "The base version fails, so the branch is not the cause. An agent can fix how the project is started and try again.",
  stepsAndLogs: "Steps and logs",
  linked: "An agent is linked to this branch",
  notLinked: "No agent is linked",
  send: "Send to the agent",
  copy: "Copy this prompt",
  /** The end of a message about a failed start or page of the project: what may change, how to check, when to stop. */
  task: (command: string): string[] => [
    "Fix how Twinfork starts the project: .twinfork/config.yml in the main checkout.",
    "Do not change the project's own files, and do not leave out migrations, a seed or a server without asking me.",
    `Check it: ${command}`,
    "Repeat until both versions open on the app's own page, not only an API, three tries at most. Then tell me in one line what was wrong.",
    "If only I can give what is missing (a password, a key, a program to install), ask me.",
    "If you are in the middle of other work, start a separate agent for this.",
  ],
  /** The branch failed first and the base is still on its way to that step: whose failure it is, is not known yet. */
  waiting: "The branch version failed; waiting for the base version to show whose failure it is.",
  /** Ends a message sent before the base got there. */
  unknown: [
    "The base version has not reached this step yet. If it fails there too, the cause is how Twinfork starts the project:",
    "fix .twinfork/config.yml in the main checkout. If it passes, find the cause, fix it on this branch and commit.",
  ],
  /** Both versions are up, and no service of either answers with a page: true of an API, half a review of an app. */
  noPage:
    "  No service answers with a page, so the review opens on an API's answer. If the project has a front end, its server is missing from services in .twinfork/config.yml.",
  /** Under the failure in a terminal, where an agent reads it as often as a person. */
  terminal: (both: boolean): string =>
    `  ${both ? "Both versions fail the same way" : "The base version itself fails"}: the branch is not the cause, how Twinfork starts the project is. An agent may fix .twinfork/config.yml and run it again, three tries at most; the project's own files stay as they are.`,
} as const;
