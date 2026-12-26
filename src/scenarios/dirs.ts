// Where a pair's scenarios live, worked out at the server's edge so the store itself needs only
// two sources:
// - the agent's files are read from the BRANCH, `.twinfork/scenarios/` at its tip — not from the
//   pair's worktree: a commit of only `.twinfork/` starts no round and does not move the pair, yet
//   a scenario the agent added there is the branch's now;
// - the person's recordings are `.twinfork/state/scenarios/<branch>/` in the main checkout
// git-ignored, they survive `clean`; they are carried into the branch.
import { type AgentFilesOf, agentRev } from "../agent-files.js";
import { branchStatePath } from "../branch-state.js";
import { runGitSync } from "../git/index.js";
import { AGENT_SCENARIOS } from "../twinfork-files.js";

/** The agent's scenarios: names and texts of the `.json` files the branch has. */
export interface BranchScenarios {
  names(): string[];
  /** The file's text; null — the branch has no such file. */
  text(name: string): string | null;
}

export interface ScenarioDirs {
  /** The person's folder. */
  person: string;
  agent: BranchScenarios;
}

/**
 * `.twinfork/scenarios/*.json` of the branch (`agentRev`; git only: no checkout is read), all read at
 * the first ask with two git calls — one listing, one batch of blobs — and kept for the object's life
 * (one request of the portal, one return to the agent).
 */
export function branchScenarios(root: string, pair: AgentFilesOf): BranchScenarios {
  let files: Map<string, string> | undefined;
  const read = (): Map<string, string> => {
    if (files) return files;
    files = new Map();
    const git = (args: string[], input?: string): Buffer | null => {
      try {
        return runGitSync(root, args, { input, binary: true }).stdout;
      } catch {
        return null;
      }
    };
    // «<mode> blob <sha>\t<path>» per file, NUL-separated.
    const listed = (
      git(["ls-tree", "-z", agentRev(root, pair, AGENT_SCENARIOS), `${AGENT_SCENARIOS}/`]) ?? ""
    )
      .toString()
      .split("\0")
      .flatMap((line) => {
        const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
        const name = m?.[2]?.slice(AGENT_SCENARIOS.length + 1);
        return m?.[1] && name?.endsWith(".json") && !name.includes("/")
          ? [{ sha: m[1], name: name.slice(0, -".json".length) }]
          : [];
      });
    if (!listed.length) return files;
    // `cat-file --batch`: «<sha> blob <size>\n<bytes>\n» per blob, in the order asked.
    const out = git(["cat-file", "--batch"], `${listed.map((f) => f.sha).join("\n")}\n`);
    if (!out) return files;
    let at = 0;
    for (const { name } of listed) {
      const nl = out.indexOf(10, at);
      const size = Number(out.subarray(at, nl).toString().split(" ")[2]);
      files.set(name, out.subarray(nl + 1, nl + 1 + size).toString("utf8"));
      at = nl + 1 + size + 1;
    }
    return files;
  };
  return {
    names: () => [...read().keys()].sort(),
    text: (name) => read().get(name) ?? null,
  };
}

/** The two sources of a pair's scenarios; `root` is the main checkout of the reviewed repo. */
export const scenarioDirs = (pair: AgentFilesOf, root: string): ScenarioDirs => ({
  person: branchStatePath(root, "scenarios", pair.branch),
  agent: branchScenarios(root, pair),
});
