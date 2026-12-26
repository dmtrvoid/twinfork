// After `twinfork reply`: the keeper of the repository, if one runs, is asked to read the agent's answer now rather than with
// the agent's next commit. The answer itself is in the checkout's file, and only there: nothing of it goes with the word.
import { keeperToTell } from "./daemon.js";
import { repoInfo } from "./git/index.js";
import { branchHash, readDaemon } from "./state.js";

/** Never fails and says nothing: a keeper that did not hear reads the answer with the agent's commit, as before. */
export async function tellAnswered(cwd: string): Promise<void> {
  try {
    const { mainRoot, currentBranch } = await repoInfo(cwd);
    const daemon = readDaemon(mainRoot);
    if (daemon && currentBranch)
      await keeperToTell(daemon).review.answered(branchHash(currentBranch));
  } catch {
    // no keeper there, or no review of the branch
  }
}
