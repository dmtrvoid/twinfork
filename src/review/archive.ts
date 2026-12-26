// `clean` takes the review of a branch out of the way: everything a
// new review of the branch would read back — the draft (items, decisions, remarks, rounds, earlier states), the branch
// map's «pages seen» and the branch's recorded scenarios — moves under `<area>/archive/`. Nothing is deleted;
// `review --restore` brings the newest archive of the branch back. The move itself is `archiveBranchState`
// (branch-state.ts), the same one `discard` uses; this file says what was moved and puts it back.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type ArchivedState,
  archiveBranchState,
  branchFolder,
  branchStatePath,
  draftPath,
} from "../branch-state.js";
import { shellQuote } from "../shell.js";
import { stateDir } from "../state.js";
import { restoreCommand } from "../text/shell-words.js";
import type { Told } from "./changes.js";
import { readiness } from "./readiness.js";
import type { ReviewFile } from "./types.js";

/** What an archive holds, in the words `clean` says it. */
export interface ArchivedReview {
  items: number;
  /** Items the person accepted. */
  decisions: number;
  /** Remarks and objections the person wrote. */
  comments: number;
  /** Items last seen in a round before the last one (or gone): «Earlier states». */
  earlier: number;
  /** Recorded scenarios of the branch. */
  scenarios: number;
  /** The branch map's «pages seen» was kept. */
  pagesSeen: boolean;
  /** Where each area went. */
  paths: ArchivedState;
}

function readDraft(path: string): ReviewFile | undefined {
  try {
    const r = JSON.parse(readFileSync(path, "utf8")) as ReviewFile;
    return Array.isArray(r.items) ? r : undefined;
  } catch {
    return undefined;
  }
}

const filesIn = (dir: string): number => {
  try {
    return readdirSync(dir).length;
  } catch {
    return 0;
  }
};

/**
 * Move the review of `branch` into the archive under `tip`'s label; null — there was nothing of it. The counts are read
 * from the draft before it moves.
 */
export function archiveReview(
  root: string,
  branch: string,
  tip: string,
  /** What the branch was told as: its decisions are the changes then. */
  told: Told | null = null,
): ArchivedReview | null {
  const draft = readDraft(draftPath(root, branch));
  const scenarios = filesIn(branchStatePath(root, "scenarios", branch));
  const paths = archiveBranchState(root, branch, tip);
  if (!paths.draft && !paths.scenarios && !paths.branchmap) return null;
  const items = draft?.items ?? [];
  const last = draft?.rounds.at(-1)?.n ?? 0;
  return {
    items: items.length,
    // Decisions as every «accepted» counts them (`readiness`, a group is one) — what the portal said of this review.
    decisions: draft ? readiness(draft, told).decisions.accepted : 0,
    comments: items.reduce(
      (n, i) => n + i.thread.filter((m) => m.type === "remark" || m.type === "objection").length,
      0,
    ),
    earlier: items.filter((i) => i.gone !== undefined || i.seenIn < last).length,
    scenarios: paths.scenarios ? scenarios : 0,
    pagesSeen: Boolean(paths.branchmap),
    paths,
  };
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The lines `clean` prints under «Removed the review of …». */
export function archivedLines(branch: string, a: ArchivedReview): string[] {
  const parts = [
    plural(a.items, "item"),
    plural(a.decisions, "decision"),
    plural(a.comments, "comment"),
    `${a.earlier} earlier ${a.earlier === 1 ? "state" : "states"}`,
    ...(a.scenarios ? [plural(a.scenarios, "scenario")] : []),
    ...(a.pagesSeen ? ["pages seen"] : []),
  ];
  const where = a.paths.draft ?? a.paths.scenarios ?? a.paths.branchmap;
  return [
    "Archived — the review itself, so the next one starts clean:",
    `  ${parts.join(" · ")}`,
    ...(where ? [`  → ${where}`] : []),
    `  Bring it back: ${restoreCommand(shellQuote(branch))}`,
  ];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The newest archive's label of `branch` in `<area>/archive/`: `<folder>-<sha7>[-N]`, by the time it was written. */
function newestStem(root: string, branch: string): string | undefined {
  const own = new RegExp(`^${escapeRe(branchFolder(branch))}-[0-9a-f]{7}(-\\d+)?(\\.json)?$`);
  let best: { stem: string; at: number } | undefined;
  for (const area of ["reviews", "scenarios", "branchmap"] as const) {
    const dir = join(stateDir(root, area), "archive");
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!own.test(name)) continue;
      const at = statSync(join(dir, name)).mtimeMs;
      if (!best || at > best.at) best = { stem: name.replace(/\.json$/, ""), at };
    }
  }
  return best?.stem;
}

/** What `restoreReview` put back. */
export interface RestoredReview {
  stem: string;
  items: number;
  scenarios: boolean;
  pagesSeen: boolean;
}

/**
 * Put the newest archive of `branch` back: the draft, the branch map and the scenarios, each where a review reads it.
 * Refuses, with a sentence, when the branch has a live review (a draft, a map or recordings are there) or no archive.
 */
export function restoreReview(root: string, branch: string): RestoredReview {
  const stem = newestStem(root, branch);
  if (!stem) throw new Error(`nothing to restore: no archived review of "${branch}"`);
  const places = [
    { key: "draft", live: draftPath(root, branch), ext: ".json" },
    { key: "scenarios", live: branchStatePath(root, "scenarios", branch), ext: "" },
    { key: "branchmap", live: branchStatePath(root, "branchmap", branch, ".json"), ext: ".json" },
  ] as const;
  const found = places
    .map((p) => ({ ...p, from: join(dirname(p.live), "archive", `${stem}${p.ext}`) }))
    .filter((p) => existsSync(p.from));
  const busy = found.find((p) => existsSync(p.live));
  if (busy) {
    throw new Error(
      `cannot restore: "${branch}" already has a review (${busy.live}) — \`npx twinfork clean ${branch}\` archives it first`,
    );
  }
  for (const p of found) {
    mkdirSync(dirname(p.live), { recursive: true });
    renameSync(p.from, p.live);
  }
  const draft = found.find((p) => p.key === "draft");
  return {
    stem,
    items: draft ? (readDraft(draft.live)?.items.length ?? 0) : 0,
    scenarios: found.some((p) => p.key === "scenarios"),
    pagesSeen: found.some((p) => p.key === "branchmap"),
  };
}
