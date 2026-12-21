// The ladder of a change nobody has seen yet — one order for every item whose difference was not on screen: which rung its card
// stands on, and so what its main button is. 0 — Twinfork looks itself: a way to it
// is known, the search found a record, or the search goes on — or its code was looked through and nothing uses it («changes nothing»); 1 — the agent gave its proof: the tests of both versions confirm a
// refactoring; 2 — no proof, the agent can take a remark: ask it for a scenario (or to fix one that did not reach the change);
// 3 — no agent: how to connect one, and the person's own recording; 4 — none of it: «nothing visible», the quiet accept. The
// quiet «Accept without seeing» and «Code» stand on every rung: the ladder orders the main button, it locks nothing. Pure.

import type { EditSubject, Nowhere } from "../../../review/types.js";
import type { AgentHere } from "../../keeper";
import type { Way } from "./edit-way";

export type Rung =
  /**
   * Twinfork looked through the app's code and nothing uses it (`how`: nothing calls it, no element is given the style): there is
   * nothing to see. `ask` — the agent can take a remark: «use it or remove it» is the main button; `asked` — done.
   */
  | { n: 0; kind: "nowhere"; nowhere?: Nowhere; ask: boolean; asked: boolean }
  /** A way to it is known — its page, a record the search found, the agent's way: going there is the main button. */
  | { n: 0; kind: "open" }
  /** The search of its records goes on: nothing to press yet but «Stop». */
  | { n: 0; kind: "looking" }
  /** The tests of both versions confirm it changes nothing: the plain «Accept» (the keeper's `lookedAt` says so too). */
  | { n: 1; kind: "tested"; tests: string[] }
  /** The agent can take a remark: ask it for a scenario; `missed` — its scenario did not reach the change; `asked` — done. */
  | { n: 2; kind: "ask"; missed?: string; asked: boolean }
  /** No agent: how to connect one; `record` — the person can show the way themself. */
  | { n: 3; kind: "connect"; record: boolean; missed?: string }
  /** Whether an agent is here is not known yet: nothing is asked of anyone; the person's own recording, as before the agent is known. */
  | { n: 4; kind: "quiet"; record: boolean };

export interface LadderIn {
  edit: Pick<
    EditSubject,
    | "tier"
    | "nowhere"
    | "shown"
    | "been"
    | "alone"
    | "checks"
    | "drawn"
    | "notReached"
    | "tested"
    | "unread"
  >;
  /** A difference of it is on the page on screen now. */
  here: boolean;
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
 * components did not draw the same, its check (if any) did not reach it. The tests may still confirm it (rung 1). One rule for the
 * card and for the search that starts by itself (place-search.ts).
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

/** null — not on the ladder: something of it was seen, or it was shown to stay the same. */
export function ladderOf(i: LadderIn): Rung | null {
  const { edit } = i;
  // It runs nowhere: Twinfork's own look ends the ladder at its first rung — nobody is asked to show what cannot show.
  if (edit.tier === "nothing")
    return {
      n: 0,
      kind: "nowhere",
      ...(edit.nowhere ? { nowhere: edit.nowhere } : {}),
      ask: !!i.agent?.on,
      asked: i.asked,
    };
  if (i.here || !nothingSeen(edit)) return null;
  // A page of it open that the comparison does not read whole: the person looks there themself.
  if (edit.unread?.length) return null;
  if (edit.tested?.length) return { n: 1, kind: "tested", tests: edit.tested };
  // A record found: going there is the way (wayOf takes it first).
  if (i.search.found) return { n: 0, kind: "open" };
  if (i.way?.kind === "pressed") return { n: 0, kind: "open" };
  if (i.search.looking || i.pressing) return { n: 0, kind: "looking" };
  // Its records were looked through and it was on none: the page its code is on is still a way, but no longer the next rung.
  if (i.way && i.way.kind !== "action" && !i.search.missed) return { n: 0, kind: "open" };
  const missed = edit.notReached ? edit.checks?.[0] : undefined;
  const of = missed ? { missed } : {};
  if (!i.agent) return { n: 4, kind: "quiet", record: i.canRecord };
  if (i.agent.on) return { n: 2, kind: "ask", asked: i.asked, ...of };
  return { n: 3, kind: "connect", record: i.canRecord, ...of };
}
