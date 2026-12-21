// The words of a review's counters outside the portal: `twinfork status`, its `--line`, and the Claude Code status line
// (the plugin's, which is the same line). The one place that writes them, so the CLI and an adapter cannot drift apart.
// The two numbers are the decisions' (review/decisions.ts) — the ones the head of the panel says; the last word is what a
// merge would answer: «ready to merge», or the word of its refusal (`ReviewStatus.held`, `MERGE_HOLD`,
// decided by review/reviewed-code.ts — this file only says it).
import { acceptedWords } from "../review/commit-words.js";
import { withoutSeeing } from "../text/hold-words.js";
import { DECISION, RECHECK } from "../text/review-words.js";
import type { ReviewStatus } from "./types.js";

/** What a merge would answer, in words; empty — nothing to add, or the count has said it («1 without seeing it»). */
const mergeWord = (s: ReviewStatus): string => {
  const held = s.unseen && s.held === withoutSeeing(s.unseen) ? "" : (s.held ?? "");
  return s.ready ? DECISION.readyToMerge : held;
};

/** `Twinfork ✓ 3/9 · ✎ 2 · 1 to recheck · ready to merge`: one line for a status line. */
export function statusLineText(s: ReviewStatus): string {
  const parts = [`Twinfork ✓ ${s.accepted}/${s.total}`];
  if (s.unseen) parts.push(withoutSeeing(s.unseen));
  if (s.waiting > 0) parts.push(`✎ ${s.waiting}`);
  if (s.recheck > 0) parts.push(RECHECK.count(s.recheck));
  const merge = mergeWord(s);
  if (merge) parts.push(merge);
  return parts.join(" · ");
}

/** `twinfork status` without `--line`: the branch and every counter in words. */
export function statusFullText(s: ReviewStatus): string {
  const recheck = s.recheck ? `, ${RECHECK.count(s.recheck)}` : "";
  const merge = mergeWord(s);
  return `${s.branch}: ${acceptedWords(s)}, comments waiting for agent: ${s.comments}, objections waiting for agent: ${s.objections}${recheck}${merge && `, ${merge}`}`;
}
