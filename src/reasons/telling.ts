// What a branch is told as: by its own agent (`.twinfork/reasons.json`, agent-files.ts), else by a model
// (`.twinfork/state/reasons/`); by nobody — null. Read here by the portal, the review's count, the merge and `twinfork status`
// alike: whether the person decides by the changes or by the list is one answer.
import { agentRev } from "../agent-files.js";
import { projectReasonsOn } from "../config/load.js";
import { runGitSync } from "../git/index.js";
import { AGENT_REASONS, CODE_PATHSPEC } from "../twinfork-files.js";
import type { Pair } from "../types.js";
import { readAgentReasons } from "./agent.js";
import { fragmentsOf, piecesDiff } from "./fragments.js";
import { toldApart } from "./key.js";
import { readReasons } from "./store.js";
import type { ReasonsFile } from "./types.js";

type OfPair = Pick<Pair, "hash" | "branch" | "sides" | "snapshot">;

const out = (root: string, args: string[]): string | null => {
  try {
    return runGitSync(root, args).stdout.toString();
  } catch {
    return null;
  }
};

/** A telling as every reader takes it: its changes under keys no two of them share. */
const apart = (file: ReasonsFile): ReasonsFile => ({
  ...file,
  reasons: toldApart(file.reasons, file.fragments),
});

/**
 * The last telling read of each branch, by what it is made of: the review asks on every change of it, and the diff of a big
 * branch with the reading of it is the dear part. The agent's file itself is read each time — its commit does not move the pair.
 */
const READ = new Map<string, { of: string; told: ReasonsFile | { error: string } }>();

/** The agent's telling of the pair's commits, or null when its branch has no file (or no commits to tell). */
export function agentReasons(
  root: string,
  pair: Pick<Pair, "branch" | "sides" | "snapshot">,
): ReasonsFile | { error: string } | null {
  const base = pair.sides.base?.sha;
  const head = pair.sides.branch?.sha;
  if (!base || !head) return null;
  const text = out(root, ["show", `${agentRev(root, pair, AGENT_REASONS)}:${AGENT_REASONS}`]);
  if (text === null) return null;
  // The base has the same text: it told the round merged before this one (a branch that goes on after its merge starts from
  // its own last commit, `reasons.json` in it), and says nothing of what came since.
  const before = out(root, ["show", `${base}:${AGENT_REASONS}`]);
  if (before === text) return null;
  // Nothing of this round in it: nobody has told it yet — or what was told is of a wrong form, and that is said.
  const none = (told: ReasonsFile | { error: string }) => {
    if (!("version" in told) || told.reasons.length) return told;
    return told.errors?.length ? { error: told.errors.join(" ") } : null;
  };
  const at = `${root}\n${pair.branch}`;
  const of = `${base}\n${head}\n${text}`;
  const had = READ.get(at);
  if (had?.of === of) return none(had.told);
  // The project's code only: Twinfork's own files (this one too) are no piece of the branch.
  const diff = out(root, [...piecesDiff(base, head), "--", ...CODE_PATHSPEC]);
  const read = readAgentReasons(
    text,
    fragmentsOf(diff ?? ""),
    { branch: pair.branch, base, head },
    before,
  );
  const told = read.ok ? apart(read.file) : { error: read.error };
  // A diff git did not give is no reading to keep.
  if (diff !== null) READ.set(at, { of, told });
  return none(told);
}

/** `broken` — why the agent's own file is not taken. The project's reasons mode off — nobody tells it, whatever is there. */
export function tellingOf(
  root: string,
  pair: OfPair,
): { told: ReasonsFile | null; broken?: string } {
  if (!projectReasonsOn(root)) return { told: null };
  const agent = agentReasons(root, pair);
  if (agent && "version" in agent) return { told: agent };
  const model = readReasons(root, pair.hash);
  return { told: model && apart(model), ...(agent ? { broken: agent.error } : {}) };
}

export const toldOf = (root: string, pair: OfPair): ReasonsFile | null =>
  tellingOf(root, pair).told;

/** The review shows the branch as reasons: each plays its own way to its place, the branch's scenarios do not play by themselves. */
export const toldAsReasons = (root: string, pair: OfPair): boolean => toldOf(root, pair) !== null;
