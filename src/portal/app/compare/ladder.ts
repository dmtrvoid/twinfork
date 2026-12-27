// The ladder of a change that can be shown and nobody has seen yet — which rung its card stands on, and so what its main button is.
// 0 — Twinfork looks itself: a way to it is known, the search found a record, or the search goes on; 2 — nothing found, the agent
// can take a remark: ask it to show the change or to say why it cannot be shown; 3 — no agent: how to connect one, and the person's
// own recording; 4 — whether an agent is here is not known yet. No rung accepts: only what was shown is accepted by itself. Rung 1,
// the tests of both versions, and what cannot be shown are no cards: they stand in the blocks under them (review/pile-rule.ts). Pure.

import type { EditSubject } from "../../../review/types.js";
import type { AgentHere } from "../../keeper";
import type { Way } from "./edit-way";

export type Rung =
  /** A way to it is known — its page, a record the search found, the agent's way: going there is the main button. */
  | { n: 0; kind: "open"; way: Going }
  /** The search of its records goes on: nothing to press yet but «Stop». */
  | { n: 0; kind: "looking" }
  /** The agent can take a remark: ask it to show the change; `asked` — done. */
  | { n: 2; kind: "ask"; asked: boolean }
  /** No agent: how to connect one; `record` — the person can show the way themself. */
  | { n: 3; kind: "connect"; record: boolean }
  /** Whether an agent is here is not known yet: nothing is asked of anyone; the person's own recording, as before the agent is known. */
  | { n: 4; kind: "quiet"; record: boolean };

/** A way there is somewhere to go by. */
export type Going = Exclude<Way, { kind: "action" }>;

export interface LadderIn {
  way: Way | null;
  /** Of its places' searches (places-view.ts `searchesOf`): one found a record; one goes on; every one ended with nothing. */
  search: { found: boolean; looking: boolean; missed: boolean };
  /** The walk by the app's buttons goes on. */
  pressing?: boolean;
  agent: AgentHere | null;
  /** The person wrote on it already: what they asked goes back with «Send back». */
  asked: boolean;
  /** The way can be recorded now: nobody records it already. */
  canRecord: boolean;
}

/**
 * Nothing of the edit was on screen and nothing stands in for a look: it runs somewhere, no difference of it was seen, its
 * components did not draw the same, its check (if any) did not reach it. Twinfork looks for such a one (place-search.ts).
 */
export const nothingSeen = (
  edit: Pick<
    EditSubject,
    "tier" | "shown" | "been" | "alone" | "led" | "checks" | "drawn" | "notReached"
  >,
): boolean =>
  edit.tier === "item" &&
  !edit.shown.length &&
  !edit.been &&
  !edit.alone &&
  !edit.led &&
  !edit.drawn &&
  !(edit.checks?.length && !edit.notReached);

/** Of an edit that can be shown and was not (the pile `to-show`): any other stands on no rung. */
export function ladderOf(i: LadderIn): Rung {
  const way = i.way?.kind === "action" ? null : i.way;
  // A record found: going there is the way (wayOf takes it first).
  if (way && (i.search.found || way.kind === "pressed")) return { n: 0, kind: "open", way };
  if (i.search.looking || i.pressing) return { n: 0, kind: "looking" };
  // Its records were looked through and it was on none: the page its code is on is still a way, but no longer the next rung.
  if (way && !i.search.missed) return { n: 0, kind: "open", way };
  if (!i.agent) return { n: 4, kind: "quiet", record: i.canRecord };
  if (i.agent.on) return { n: 2, kind: "ask", asked: i.asked };
  return { n: 3, kind: "connect", record: i.canRecord };
}
