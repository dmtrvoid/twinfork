// A merge of the session's branch, told to the session once: by its watcher (claude-code-watch.ts), or as the session starts
// again when no watcher was there. A merge starts no agent by itself: there is nothing for it to do, and a turn costs.
import { readFile } from "node:fs/promises";
import { writeAtomic } from "../fs-atomic.js";
import { acceptedWords } from "../review/commit-words.js";
import type { MergeNews } from "../review/merge-news.js";
import { noteOf } from "./claude-code-resume.js";
import { sessionFile } from "./claude-code-watch.js";
import type { Merges } from "./types.js";

/** What the session knows of merges: those before `since` are not news to it, nor those of `told` (merge commits). */
interface Known {
  since: number;
  told: string[];
}

const knownFile = (dir: string, sessionId: string): string => sessionFile(dir, sessionId, "merged");

/** A session heard of for the first time knows whatever was merged before. */
export async function knownOf(dir: string, sessionId: string): Promise<Known> {
  try {
    return JSON.parse(await readFile(knownFile(dir, sessionId), "utf8")) as Known;
  } catch {
    const known = { since: Date.now(), told: [] };
    writeAtomic(knownFile(dir, sessionId), JSON.stringify(known));
    return known;
  }
}

/**
 * How the news reaches the session: its watcher was waiting (`waiting`), its watcher started after the merge (`late`), or
 * the session itself starts again after it (`started`).
 */
export type Heard = "waiting" | "late" | "started";

/**
 * The words on a merge of the session's branch it has not been told of, from now on told; null — no such merge. The branch
 * is the one the Stop hook last noted, the same the portal knows the session by. Two small files are read, git is not asked.
 */
export async function mergeToTell(
  merges: Merges,
  dir: string,
  sessionId: string,
  heard: Heard,
): Promise<string | null> {
  const known = await knownOf(dir, sessionId);
  const branch = noteOf(sessionFile(dir, sessionId, "json"))?.branch;
  const news = branch === undefined ? null : await merges.last(branch);
  if (!news || news.at < known.since || known.told.includes(news.sha)) return null;
  const words = mergedWords(news, await merges.folderBranch(), heard);
  writeAtomic(
    knownFile(dir, sessionId),
    JSON.stringify({ ...known, told: [...known.told, news.sha] }),
  );
  return words;
}

const WHO: Record<Heard, string> = {
  waiting: "The person",
  late: "While nothing was waiting for it, the person",
  started: "While this session was away, the person",
};

/** `folder` — the branch the session's folder is on now; null — on none, or not known: not said. */
export function mergedWords(news: MergeNews, folder: string | null, heard: Heard): string {
  const { branch, main, total } = news;
  const did = total > 0 && news.accepted === total ? "accepted the changes and merged" : "merged";
  // A review forced with nothing in it has no count to say.
  const count = total > 0 ? `, ${acceptedWords(news)}` : "";
  const tell = heard === "started" ? "In your next answer tell" : "Tell";
  const where = folder === null ? "" : " and which branch this folder is on";
  const unless = heard === "waiting" ? "" : ", unless you have told them already";
  return [
    `${WHO[heard]} ${did} ${branch} into ${main} in Twinfork: merge commit ${news.sha.slice(0, 7)}${count}.`,
    ...(folder === null ? [] : [`This folder is on ${folder} now.`]),
    `${tell} the person in one line that the change is in ${main}${where}${unless}. Change no code for this.`,
    `If they ask for more, do it on ${branch}, not on ${main}: new work there is compared with the merged commit. No review of it starts by itself: Twinfork says, as your turn ends, when to ask the person for one.`,
    ...AFTER[heard],
  ].join("\n");
}

/**
 * The Stop hook asks for a watcher with each new code of the branch. A watcher that came after the merge may be the one it
 * asked for over newer work, and that review is waiting.
 */
const AFTER: Record<Heard, string[]> = {
  waiting: ["Do not start this watcher again: Twinfork asks for a new one when there is new work."],
  late: ["Then run this command again as a background task, so the next comments wake you."],
  started: [],
};
