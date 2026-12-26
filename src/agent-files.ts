// Where the agent's own files of a branch (`reasons.json`, its scenarios, `intent.md`) are read: at the branch's tip — a commit
// of only `.twinfork/` moves no pair, yet what it says is the branch's now. A review of work not committed reads them as the
// folder had them with that work (`Pair.snapshot.agent`): the agent told its work before it committed it.
import { runGitSync } from "./git/index.js";
import type { Pair } from "./types.js";

export type AgentFilesOf = Pick<Pair, "branch" | "snapshot">;

const objectAt = (root: string, rev: string, path: string): string => {
  try {
    return runGitSync(root, ["rev-parse", "--verify", "-q", `${rev}:${path}`])
      .stdout.toString()
      .trim();
  } catch {
    return "";
  }
};

/** The revision `path` (a file or a folder of the agent's) is read at. */
export function agentRev(root: string, pair: AgentFilesOf, path: string): string {
  const tip = `refs/heads/${pair.branch}`;
  const { snapshot } = pair;
  if (!snapshot?.agent) return tip;
  // Committed since the snapshot was taken: the commit says the later word.
  const since = objectAt(root, tip, path) !== objectAt(root, snapshot.tip, path);
  return since ? tip : snapshot.agent;
}
