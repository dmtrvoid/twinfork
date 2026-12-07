// Pure helpers of the branch list: counts, dates, a path relative to the repository.

import { plural } from "../../../text/labels.js";
import type { BranchInfo } from "../../../types.js";

export const commitsLabel = (n: number) => `${n} ${plural(n, "commit", "commits")}`;

export const dirtyLabel = (n: number) =>
  `${n} ${plural(n, "uncommitted file", "uncommitted files")}`;

/** Today — «today 18:40»; this year — «12 Oct»; older — «1 Jan 2024». */
export function dateLabel(ms: number, now = new Date()): string {
  const d = new Date(ms);
  if (d.toDateString() === now.toDateString()) {
    return `today ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  }
  const sameYear = d.getFullYear() === now.getFullYear();
  return d
    .toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      ...(sameYear ? {} : { year: "numeric" }),
    })
    .replace(/\./g, "");
}

/** «N commits · date» under a branch's subject. */
export const branchLine = (b: BranchInfo) =>
  `${commitsLabel(b.ahead)} · ${dateLabel(b.committedAt)}`;

/** A folder as the list shows it: `../x` beside the repository, relative inside it, else absolute. */
export function pathLabel(path: string, root: string): string {
  if (!root) return path; // the repository is not known yet
  const parent = root.slice(0, root.lastIndexOf("/"));
  if (path.startsWith(`${root}/`)) return path.slice(root.length + 1);
  if (path.startsWith(`${parent}/`)) return `../${path.slice(parent.length + 1)}`;
  return path;
}
