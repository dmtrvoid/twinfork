// What main changed in the files a merge conflicts in, since the review's base — the commits «Conflict with
// main» in `feedback.md` names under each file, so the agent knows what it merges with.
import { git } from "../git/index.js";
import type { FeedbackContext } from "./feedback.js";

/** The most commits told per file: the newest ones; the agent has `git log` for the rest. */
const MAX_MAIN_COMMITS = 5;

/**
 * For each file, the newest commits of `main` (a sha) after `base` that touched it: `git log <base>..<main> -- <file>`.
 * A file git cannot read the history of is left out; the whole result is empty when nothing could be read.
 */
export async function mainChangesOf(
  root: string,
  base: string,
  main: string,
  files: readonly string[],
): Promise<NonNullable<FeedbackContext["mainChanges"]>> {
  const out: NonNullable<FeedbackContext["mainChanges"]> = {};
  for (const file of files) {
    try {
      const log = await git(root, [
        "log",
        `--max-count=${MAX_MAIN_COMMITS}`,
        "--format=%H%x09%s",
        `${base}..${main}`,
        "--",
        file,
      ]);
      const commits = log
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [sha = "", ...subject] = line.split("\t");
          return { sha, subject: subject.join("\t") };
        });
      if (commits.length) out[file] = commits;
    } catch {
      // an unreadable history is no reason to refuse to send the work back
    }
  }
  return out;
}
