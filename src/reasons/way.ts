// The ways a change of the telling is opened by: which steps lead to it and to its parts, what to look for where they end, and what
// came of them. One reading for the agent's own check (check.ts), the panel that gets the review ready and the card.
import type { Anchor } from "../compare/anchor.js";
import type { CodeOf } from "../compare/change-numbers.js";
import type { PlayItem } from "../compare/replay.js";
import { parseAnchor } from "../scenarios/format.js";
import type { ResultLine } from "../scenarios/replay-types.js";
import { codeOf } from "./code-of.js";
import type { Reason, ReasonScenario, ReasonsFile } from "./types.js";

type Looks = NonNullable<PlayItem["looks"]>;

/** How the output names the place a reason itself ends on. */
const OWN_LOOK = "its `look`";

/**
 * The reasons with the way each is opened by: its own, else its first part's. An agent may write the steps with the parts alone, each
 * with its own — the reason then opens on its first part's screen, as its place is the first part's when it names none, and that
 * part shows there: it has no way of its own any more. A part with no steps is on the reason's own screen, and which one that is
 * nobody told: the reason stays without a way, the first part's could end elsewhere.
 */
export function withWays(reasons: readonly Reason[]): Reason[] {
  return reasons.map((r) => {
    const [first, ...rest] = r.parts ?? [];
    if (r.scenario || !first?.scenario || rest.some((p) => !p.scenario)) return r;
    const { scenario, ...part } = first;
    const look = scenario.look ?? part.look;
    const place = part.look ?? scenario.look;
    return {
      ...r,
      scenario: { ...scenario, ...(look ? { look } : {}) },
      parts: [{ ...part, ...(place ? { look: place } : {}) }, ...rest],
    };
  });
}

/** How a change opens: the ways to play for it, its own first, and what in it leads nowhere. */
export interface ChangeWays {
  items: PlayItem[];
  /** In words for the agent: no steps to it, a place its anchor cannot name. */
  faults: string[];
  /** The change's own way, by the name of its item. */
  own: string;
  /** The places the person is led to: its parts by the names they are played and looked for under; none — the change itself. */
  parts: string[];
}

/** What came of leading to a place: `unwayed` — no steps lead to it; `unchecked` — not known. */
export const LED = ["reached", "missed", "unwayed", "unchecked"] as const;
export type Led = (typeof LED)[number];

/**
 * Where the ways of a change led, place by place: to each of its parts, or to the change itself. A part is reached when the change
 * opened too: the person comes to it through its card. `lines` — what came of the change's items.
 */
export function ledTo(ways: ChangeWays, lines: readonly ResultLine[]): Led[] {
  const lineOf = (name: string) => lines.find((l) => l.name === name);
  /** Where the item `name` led, by its look `look` alone; `none` — what is said when it names no such look. */
  const led = (name: string, look: string, none: Led): Led => {
    if (!ways.items.some((i) => i.name === name)) return "unwayed";
    const l = lineOf(name);
    if (!l || l.unchecked) return "unchecked";
    if (!l.ok) return "missed";
    const seen = l.looks?.find((x) => x.name === look);
    return !seen ? none : seen.found ? "reached" : "missed";
  };
  // The steps were done and no place is named where they end: whether the change, or its part, is seen there nobody looked.
  if (!ways.parts.length) return [led(ways.own, OWN_LOOK, "unchecked")];
  const opened = led(ways.own, OWN_LOOK, "reached");
  return ways.parts.map((part) => {
    const mine = ways.items.some((i) => i.name === part);
    const to = mine ? led(part, OWN_LOOK, "unchecked") : led(ways.own, part, "unchecked");
    return (
      (["unwayed", "missed", "unchecked"] as const).find((x) => x === opened || x === to) ??
      "reached"
    );
  });
}

/** Every change of a telling, with the ways it is opened by — what the agent's check plays, and the panel that gets the review ready. */
export const waysOf = (file: Pick<ReasonsFile, "reasons" | "fragments">): ChangeWays[] =>
  file.reasons.map((r, i) => waysOfChange(file, r, i));

function waysOfChange(
  file: Pick<ReasonsFile, "reasons" | "fragments">,
  r: Reason,
  i: number,
): ChangeWays {
  const items: PlayItem[] = [];
  const faults: string[] = [];
  /** An element to look for where the steps end; one its anchor cannot name is said here, not looked for. */
  const lookAt = (of: string, name: string, look: Anchor | undefined, code: CodeOf): Looks => {
    if (!look) return [];
    const read = parseAnchor(look);
    if (read.ok) return [{ name, look: read.anchor, code }];
    faults.push(`${of}: \`look\` — ${read.error}`);
    return [];
  };
  const play = (name: string, s: ReasonScenario, looks: Looks = []) =>
    items.push({
      name,
      start: s.start,
      steps: s.steps,
      source: "agent",
      beyond: true,
      ...(s.screen ? { screen: s.screen } : {}),
      ...(s.log === undefined ? {} : { log: s.log }),
      ...(s.signedOut ? { signedOut: s.signedOut } : {}),
      ...(looks.length ? { looks } : {}),
    });
  const name = `${i + 1}. ${r.name}`;
  const parts = (r.parts ?? []).map((p, j) => ({
    p,
    part: `${i + 1}.${j + 1}. ${p.name}`,
    code: codeOf(file, i, j),
  }));
  // A part on a screen of its own is played as its own way; one on the reason's screen is looked for there, at its `look`.
  const here = parts.flatMap(({ p, part, code }) =>
    p.scenario ? [] : lookAt(part, part, p.look, code),
  );
  if (r.scenario)
    play(name, r.scenario, [...lookAt(name, OWN_LOOK, r.scenario.look, codeOf(file, i)), ...here]);
  else faults.push(`${name}: no steps to reach it`);
  for (const { p, part, code } of parts) {
    if (p.scenario) play(part, p.scenario, lookAt(part, OWN_LOOK, p.scenario.look, code));
    else if (!p.look)
      faults.push(`${part}: neither \`look\` on the reason's screen nor steps of its own`);
  }
  return { items, faults, own: name, parts: parts.map(({ part }) => part) };
}
