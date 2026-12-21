// «Summary»: what the branch did, in a few English sentences, from what the review saw —
// the intent, the list items, the API and schema differences and the metric changes. Never code.
// The only place that knows the Anthropic API (in the core, not an agent).
// What leaves the machine is bounded here: at most MAX_ITEMS items, short lines, no query strings of
// page addresses, the intent cut at MAX_INTENT; and the call has a time limit (README, SECURITY.md).
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import {
  type Entry,
  isActionItem,
  isBackendEntry,
  isOffPage,
  withoutQuery,
} from "../compare/list.js";
import { countsItem, rootsOf } from "../review/counting.js";
import { CHANGED_WORD } from "../review/signature.js";
import { fileWaits, isEntry } from "../review/subject.js";
import { roundOf, verdictOf } from "../review/thread.js";
import type { ReviewFile } from "../review/types.js";
import { MARK_WORD } from "../text/review-words.js";

const MODEL = "claude-opus-5-5";

/** Items sent at most; the rest is counted in one line. What the person has not accepted goes first. */
export const MAX_ITEMS = 60;
/** The intent is cut here: a branch's `intent.md` is a note, not a design document. */
export const MAX_INTENT = 4000;
/** One item's line is cut here (labels and «before → after» are page text). */
export const MAX_LINE = 300;
/** The API gets this long to answer; the SDK's default is ten minutes. */
export const TIMEOUT_MS = 30_000;

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const SYSTEM = `You help a developer decide whether to merge an AI agent's branch into main.
You get the branch's intent and the list of differences between its version of the site and the
point it branched from: page elements, API responses, the database schema, query counts. You do
not see the code.
Write 3–5 sentences in English: what the branch actually changes, whether it matches the intent,
what looks unnecessary or risky (API or schema changes, more database queries), what the person
has not accepted yet. No lists or headings, no retelling of every item.`;

/** What the sheet tells before anything leaves: the exact text, how many items it was made of, the limits. */
export interface SummaryPreview {
  /** Exactly what `summarize` sends as the user message. */
  text: string;
  /** Items found in the review (before the cut to `max`). */
  /** First 16 hex digits of the sha256 of `text`: «Send» names the text it was shown by it. */
  hash: string;
  items: number;
  max: number;
  timeoutSec: number;
}

export function summaryPreview(intent: string | null, review: ReviewFile): SummaryPreview {
  const { text, items } = build(intent, review);
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
  return { text, hash, items, max: MAX_ITEMS, timeoutSec: TIMEOUT_MS / 1000 };
}

/** The review as plain lines for the model: no code, only what was seen. */
export function summaryInput(intent: string | null, review: ReviewFile): string {
  return build(intent, review).text;
}

function build(intent: string | null, review: ReviewFile): { text: string; items: number } {
  const written = intent?.trim();
  const head = `Intent: ${written ? cut(written, MAX_INTENT) : "not described"}`;
  const items: Array<{ line: string; accepted: boolean }> = [];
  const roots = rootsOf(review.items, roundOf(review));
  for (const i of review.items) {
    const s = i.subject;
    // In a review made of the branch's edits a difference is told by its edit; the files are nothing apart.
    if (roots.byEdit && s.kind !== "edit" && !countsItem(i, roots)) continue;
    const state = verdictOf(i);
    const verdict = {
      unseen: MARK_WORD.unseen,
      accepted: MARK_WORD.accepted,
      remark: MARK_WORD.remark,
      changed: CHANGED_WORD,
      fixed: MARK_WORD.fixed,
    }[state];
    const add = (line: string) =>
      items.push({ line: cut(line, MAX_LINE), accepted: state === "accepted" });
    // A task is what the person asked for, not a difference: the summary sums up differences.
    if (!isEntry(s)) {
      if (s.kind === "edit" && countsItem(i, roots))
        add(`- change: ${s.label}${s.detail ? ` (${s.detail})` : ""} — ${verdict}`);
      if (s.kind === "file" && fileWaits(s)) {
        add(`- file ${s.path} (${s.detail}) changed, not visible on pages — ${verdict}`);
      }
      continue;
    }
    const e: Entry = s;
    // The page's address, without the query: it may carry ids, tokens, search text. API and schema items have no page.
    const where = isOffPage(e) ? "" : ` on ${withoutQuery(e.page)}`;
    // A request's item is named by its request; an action's by its label, which says where.
    const what = isBackendEntry(e)
      ? `${isActionItem(e) ? "" : `${e.method} ${e.path}: `}${e.before} → ${e.after}`
      : e.detail;
    add(`- ${e.kind}: ${e.label}${what ? ` (${what})` : ""}${where} — ${verdict}`);
  }
  // The accepted ones are the least interesting to the model: when there are too many, they go.
  const sent = [...items.filter((x) => !x.accepted), ...items.filter((x) => x.accepted)]
    .slice(0, MAX_ITEMS)
    .map((x) => x.line);
  const rest = items.length - sent.length;
  const text = [
    head,
    "",
    "Differences:",
    ...sent,
    ...(rest > 0 ? [`- … and ${rest} more items not shown`] : []),
  ].join("\n");
  return { text, items: items.length };
}

/** Asks the model about `text` — what `summaryPreview` built and the person was shown, not built again. */
export async function summarize(text: string): Promise<string> {
  const client = new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: "low" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: [{ role: "user", content: text }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model refused to write a summary");
  return response.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("")
    .trim();
}
