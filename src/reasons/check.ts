// `twinfork replay --reasons`: the agent checks its `.twinfork/reasons.json` the way the review will read it — before it
// commits. Pure: the file's text and the diff in, what to print and what the open review should play out. The playing
// itself is the screen's (the same engine as «▶ Show in both versions»), so «it worked for me» means «it works there».
import type { Anchor } from "../compare/anchor.js";
import type { CodeOf } from "../compare/change-numbers.js";
import type { PlayItem } from "../compare/replay.js";
import { parseAnchor } from "../scenarios/format.js";
import { readAgentReasons } from "./agent.js";
import { codeOf } from "./code-of.js";
import { fragmentsOf, untold } from "./fragments.js";
import { type Span, spanOf } from "./span.js";
import type { ReasonScenario } from "./types.js";

export interface ReasonsCheck {
  /** Lines for the terminal, before the playing. */
  lines: string[];
  /** The reasons' scenarios, beyond the change in the branch alone, as the card's button plays them. */
  items: PlayItem[];
  /** Nothing to fix before the playing: every piece in a reason, the file read whole. */
  clean: boolean;
}

type Looks = NonNullable<PlayItem["looks"]>;

/** Looked for by their words alone: the lines are of another state of the code than the one the review has up. */
export const byWordsAlone = (items: readonly PlayItem[]): PlayItem[] =>
  items.map(({ looks, ...i }) =>
    looks ? { ...i, looks: looks.map(({ code: _, ...x }) => x) } : i,
  );

/** How the output names the place a reason itself ends on. */
const OWN_LOOK = "its `look`";

const spanWords = (s: Span) =>
  s.is === "lines"
    ? `${s.start}-${s.end}`
    : s.is === "removed"
      ? `removed before ${s.start}`
      : "new file";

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
  const items: PlayItem[] = [];
  let missing = 0;
  const fault = (line: string) => {
    lines.push(line);
    missing++;
  };
  /** An element to look for where the steps end; one its anchor cannot name is said here, not looked for. */
  const lookAt = (of: string, name: string, look: Anchor | undefined, code: CodeOf): Looks => {
    if (!look) return [];
    const read = parseAnchor(look);
    if (read.ok) return [{ name, look: read.anchor, code }];
    fault(`${of}: \`look\` — ${read.error}`);
    return [];
  };
  const play = (name: string, s: ReasonScenario, looks: Looks = []) =>
    items.push({
      name,
      start: s.start,
      steps: s.steps,
      source: "agent",
      beyond: true,
      ...(looks.length ? { looks } : {}),
    });
  read.file.reasons.forEach((r, i) => {
    const name = `${i + 1}. ${r.name}`;
    const parts = (r.parts ?? []).map((p, j) => ({
      p,
      part: `${i + 1}.${j + 1}. ${p.name}`,
      code: codeOf(read.file, i, j),
    }));
    // A part on a screen of its own is played as its own way; one on the reason's screen is looked for there, at its `look`.
    const here = parts.flatMap(({ p, part, code }) =>
      p.scenario ? [] : lookAt(part, part, p.look, code),
    );
    if (r.scenario)
      play(name, r.scenario, [
        ...lookAt(name, OWN_LOOK, r.scenario.look, codeOf(read.file, i)),
        ...here,
      ]);
    else fault(`${name}: no steps to reach it`);
    for (const { p, part, code } of parts) {
      if (p.scenario) play(part, p.scenario, lookAt(part, OWN_LOOK, p.scenario.look, code));
      else if (!p.look)
        fault(`${part}: neither \`look\` on the reason's screen nor steps of its own`);
    }
  });
  return { lines, items, clean: !left.length && !read.errors.length && !missing };
}
