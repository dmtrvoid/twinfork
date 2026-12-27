// The last merge of a branch, left on disk for the agents' adapters: who works on the branch is told of it, whoever pressed
// Merge and whether or not a session was there to hear (src/adapters). One small file per branch beside the adapters' own
// state, so a waiting session looks at a file and asks neither git nor the keeper.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { branchFolder } from "../branch-state.js";
import { writeAtomic } from "../fs-atomic.js";
import { stateDir } from "../state.js";
import type { Left } from "./commit-words.js";
import type { DecisionCount } from "./types.js";

export interface MergeNews extends Pick<DecisionCount, "accepted" | "total">, Left {
  branch: string;
  /** The main branch, by its local name. */
  main: string;
  /** The merge commit in main. */
  sha: string;
  at: number;
}

const newsFile = (root: string, branch: string): string =>
  join(stateDir(root, "adapters"), "merged", `${branchFolder(branch)}.json`);

/** `branch` was merged: the news of an earlier merge of it gives way. */
export function writeMergeNews(root: string, news: MergeNews): void {
  writeAtomic(newsFile(root, news.branch), `${JSON.stringify(news)}\n`);
}

/** The last merge of `branch` Twinfork made; null — none, or its file does not read. */
export async function readMergeNews(root: string, branch: string): Promise<MergeNews | null> {
  try {
    const n = JSON.parse(await readFile(newsFile(root, branch), "utf8")) as MergeNews;
    return typeof n?.sha === "string" && typeof n.at === "number" ? n : null;
  } catch {
    return null;
  }
}
