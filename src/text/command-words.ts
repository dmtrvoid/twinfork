// The words of a scenario's command step: the question in the card of its change, and what came of the run. A leaf.
import { clip } from "./labels.js";

export const COMMAND_WORDS = {
  /** When the app itself runs it: the agent's words after ours. */
  when: (when: string) => `In the app it runs ${when}`,
  ask: (n: number) =>
    `To show it, Twinfork runs ${n === 1 ? "this command" : "these commands"} now, in both versions:`,
  /** What it can reach; with no database of Twinfork's nothing is said of one. */
  reach: (databases: boolean) =>
    `${databases ? "The databases are the review's own copies. " : ""}What it sends outside, a mail or a payment, goes out for real.`,
  once: (n: number) => `Asked once for ${n === 1 ? "this command" : "these commands"}.`,
  run: "Run and show",
  /** Allowed before: nothing is asked, and it still runs only as the person presses. */
  show: "Show the change",
  notAllowed: "nobody allowed it yet: its change in the panel asks",
  otherDatabase: (database: string) =>
    `the project keeps its data in ${database}, which Twinfork makes no copy of: the command would change yours`,
  noCopy:
    "the project's Postgres is not in `database` of .twinfork/config.yml, so the review has no copy of it: the command would change the real one",
  cut: "the review was stopped meanwhile",
  late: (s: number) => `it had not ended after ${s} s`,
  failed: (code: number, cause: string) =>
    `it ended with code ${code}${cause ? `: ${clip(cause, 200)}` : ""}`,
} as const;
