// `twinfork replay --reasons`: the agent checks its `.twinfork/reasons.json` the way the review will read it — before it
// commits. Pure: the file's text and the diff in, what to print and what the open review should play out. The playing
// itself is the screen's (the same engine as «▶ Show in both versions»), so «it worked for me» means «it works there».
import type { PlayItem } from "../compare/replay.js";
import { readAgentReasons } from "./agent.js";
import { fragmentsOf, untold } from "./fragments.js";
import { type Span, spanOf } from "./span.js";
import { waysOf, withWays } from "./way.js";

export interface ReasonsCheck {
  /** Lines for the terminal, before the playing. */
  lines: string[];
  /** The reasons' scenarios, beyond the change in the branch alone, as the card's button plays them. */
  items: PlayItem[];
  /** Nothing to fix before the playing: every piece in a reason, the file read whole. */
  clean: boolean;
}

/** Looked for by their words alone: the lines are of another state of the code than the one the review has up. */
export const byWordsAlone = (items: readonly PlayItem[]): PlayItem[] =>
  items.map(({ looks, ...i }) =>
    looks ? { ...i, looks: looks.map(({ code: _, ...x }) => x) } : i,
  );

const spanWords = (s: Span) =>
  s.is === "lines"
    ? `${s.start}-${s.end}`
    : s.is === "removed"
      ? `removed before ${s.start}`
      : "new file";

/** What to do with a change no steps lead to, once under all of them. */
const NO_STEPS =
  "A change with no steps: give it its `scenario`; `cannot` only when no step can show it; a refactoring needs neither — a test that gives the same on the base version.";

export function checkReasons(
  text: string | null,
  diff: string,
  at: { branch: string; base: string; head: string },
  /** The file as the base has it: what it told already is no part of this round (`readAgentReasons`). */
  before: string | null = null,
): ReasonsCheck {
  if (text === null)
    return { lines: ["No .twinfork/reasons.json here: write it first."], items: [], clean: false };
  const pieces = fragmentsOf(diff);
  const read = readAgentReasons(text, pieces, at, before);
  if (!read.ok) return { lines: [read.error], items: [], clean: false };
  const lines: string[] = [];
  const left = untold(
    pieces,
    read.file.reasons.flatMap((r) => r.fragments.map((f) => f.id)),
  );
  if (left.length) {
    lines.push(`${left.length} of ${pieces.length} changed pieces are in no reason — add them:`);
    for (const f of left) {
      const [line] = f.lines;
      const s = spanOf(f);
      // No changed line — the file alone says it.
      const where = s.is === "file" && !s.added ? "" : ` ${spanWords(s)}`;
      const quote = line === undefined ? "" : `: ${line.slice(0, 80)}`;
      lines.push(`  ${f.file}${where}${quote}`);
    }
  } else lines.push(`All ${pieces.length} changed pieces are in a reason.`);
  lines.push(...read.errors);
  const { reasons } = read.file;
  const ways = waysOf(read.file);
  // One that says why it cannot be shown owes no steps.
  const faults = ways.flatMap((w, i) => (reasons[i]?.cannot ? [] : w.faults));
  if (withWays(reasons).some((r) => !r.scenario && !r.cannot)) faults.push(NO_STEPS);
  lines.push(...faults);
  return {
    lines,
    items: ways.flatMap((w) => w.items),
    clean: !left.length && !read.errors.length && !faults.length,
  };
}
